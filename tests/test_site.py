"""Browser checks against the actual build, served over HTTP."""

from functools import partial
from http.server import ThreadingHTTPServer
import os
from pathlib import Path
import sys
from threading import Thread
import unittest

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from manage import SiteHandler, build  # noqa: E402


class SiteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        build()
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), partial(SiteHandler, directory=str(ROOT / "dist"))
        )
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}"
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            channel=os.environ.get("BROWSER_CHANNEL", "chrome"), headless=True
        )
        (ROOT / "artifacts").mkdir(exist_ok=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 1440, "height": 1000})
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("console", lambda message: self.errors.append(message.text) if message.type == "error" else None)
        self.page.on("requestfailed", lambda request: self.errors.append(request.url))
        self.page.on("response", lambda response: self.errors.append(f"HTTP {response.status}: {response.url}") if response.status >= 400 else None)
        self.page.goto(self.url, wait_until="networkidle")
        self.page.evaluate("document.fonts.ready")

    def tearDown(self):
        errors = self.errors.copy()
        self.context.close()
        self.assertEqual(errors, [], "Browser errors")

    def test_assets_and_fonts(self):
        self.assertEqual(self.page.title(), "NovaSkill — отчёт отдела продаж")
        self.assertTrue(self.page.evaluate("document.fonts.check('16px \"Report Sans\"')"))
        self.assertTrue(self.page.evaluate("document.fonts.check('700 16px \"Report Display\"')"))
        fonts = self.page.evaluate("performance.getEntriesByType('resource').filter(r => r.name.endsWith('.woff')).length")
        self.assertEqual(fonts, 3)
        for path in ("/assets/css/styles.css", "/assets/js/app.js", "/assets/favicon.svg", "/FONT-LICENSES.txt"):
            self.assertEqual(self.context.request.get(self.url + path).status, 200)
        self.assertEqual(self.context.request.get(self.url + "/tools/manage.py").status, 404)

    def test_months_and_keyboard(self):
        for index, warm, hot in ((0, 92, 9), (1, 127, 14), (2, 176, 18)):
            option = self.page.locator(f'[data-month="{index}"]')
            option.click()
            expect(option).to_have_attribute("aria-checked", "true")
            expect(self.page.locator("#contacts")).to_have_text(str(warm))
            expect(self.page.locator("#hot")).to_have_text(str(hot))
            self.assertEqual(self.page.locator('[data-month][tabindex="0"]').count(), 1)
        self.page.keyboard.press("ArrowRight")
        expect(self.page.locator('[data-month="0"]')).to_be_focused()
        self.page.keyboard.press("End")
        expect(self.page.locator('[data-month="2"]')).to_be_focused()
        self.page.keyboard.press("Home")
        expect(self.page.locator("#contacts")).to_have_text("92")

    def test_funnels(self):
        for funnel, values in (("warm", [64, 18, 7]), ("hot", [82, 61, 43])):
            self.page.locator(f'[data-funnel="{funnel}"]').click()
            for index, value in enumerate(values):
                expect(self.page.locator(f"#funnel-{index}")).to_have_text(str(value))
                self.assertEqual(self.page.locator(f"#bar-{index}").evaluate("el => el.style.width"), f"{value}%")

    def test_mobile_chart_readability_after_resizing(self):
        # DevTools changes the viewport after the page has loaded. Check that the
        # chart reflows, preserves selection and keeps its labels at readable sizes.
        self.page.locator('[data-month="1"]').click()
        for width in (360, 320, 768, 1440, 390):
            with self.subTest(width=width):
                self.page.set_viewport_size({"width": width, "height": 900})
                self.page.wait_for_function("""() => {
                    const chart = document.querySelector('.chart');
                    return Math.abs(chart.viewBox.baseVal.width - chart.clientWidth) < 1;
                }""")
                expect(self.page.locator('[data-month="1"]')).to_have_attribute("aria-checked", "true")
                sizes = self.page.locator('.chart text').evaluate_all("""labels => labels.map(label => ({
                    kind: label.getAttribute('class'),
                    size: parseFloat(getComputedStyle(label).fontSize) * label.getScreenCTM().a
                }))""")
                for label in sizes:
                    minimum = 10 if label["kind"] == "axis-label" else 13
                    self.assertGreaterEqual(label["size"], minimum)
                chart_box = self.page.locator('.chart').bounding_box()
                for label in self.page.locator('[data-month-label]').all():
                    box = label.bounding_box()
                    self.assertGreaterEqual(box['x'], chart_box['x'])
                    self.assertLessEqual(box['x'] + box['width'], chart_box['x'] + chart_box['width'])
                for index, value in ((0, 92), (1, 127), (2, 176)):
                    option = self.page.locator(f'[data-month="{index}"]')
                    self.assertGreaterEqual(option.bounding_box()['width'], 44)
                    option.click()
                    expect(self.page.locator('#contacts')).to_have_text(str(value))
                self.page.locator('[data-month="1"]').click()
                if width == 360:
                    expect(self.page.locator('.kpis')).not_to_have_attribute('aria-busy', 'true')
                    self.page.locator('.chart-card').screenshot(path=str(ROOT / 'artifacts' / 'chart-mobile.png'), animations='disabled')

    def test_staff_load_and_limits(self):
        for managers in range(3, 15):
            self.page.locator("#managers").fill(str(managers))
            expect(self.page.locator("#manager-count")).to_have_text(str(managers))
            status = "Дефицит" if managers < 7 else "Баланс" if managers <= 8 else "Резерв"
            expect(self.page.locator("#load-status")).to_have_text(status)
            expect(self.page.locator("#utilization")).to_have_text(str(round(48 / (managers * 7) * 100)))
        expect(self.page.locator("#plus")).to_be_disabled()
        self.page.locator("#minus").click()
        expect(self.page.locator("#manager-count")).to_have_text("13")
        self.page.locator("#managers").fill("3")
        expect(self.page.locator("#minus")).to_be_disabled()
        self.page.locator("#plus").click()
        expect(self.page.locator("#manager-count")).to_have_text("4")

    def test_mobile_month_changes_without_scrolling(self):
        self.page.set_viewport_size({"width": 360, "height": 640})
        expect(self.page.locator('.chart-main > .kpis')).to_be_visible()
        self.page.evaluate("""() => {
            const chart = document.querySelector('.chart-main');
            window.scrollTo({top: chart.getBoundingClientRect().top + scrollY
                - document.querySelector('header').offsetHeight - 8, behavior: 'instant'});
        }""")
        before = self.page.evaluate('scrollY')
        intermediate = self.page.locator('[data-month="0"]').evaluate("""async option => {
            option.dispatchEvent(new MouseEvent('click', {bubbles: true}));
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            return Number(document.getElementById('contacts').textContent);
        }""")
        self.assertGreater(intermediate, 92, 'Numbers should interpolate rather than jump')
        expect(self.page.locator('#contacts')).to_have_text('92')
        for index, warm, hot in ((1, 127, 14), (2, 176, 18), (0, 92, 9)):
            self.page.locator(f'[data-month="{index}"]').click()
            expect(self.page.locator('#contacts')).to_have_text(str(warm))
            expect(self.page.locator('#hot')).to_have_text(str(hot))
            expect(self.page.locator('.kpis')).not_to_have_attribute('aria-busy', 'true')
            self.assertAlmostEqual(self.page.evaluate('scrollY'), before, delta=1)
            box = self.page.locator('.kpis').bounding_box()
            self.assertGreaterEqual(box['y'], 76)
            self.assertLessEqual(box['y'] + box['height'], 640)
        self.page.evaluate("""() => {
            [2, 0, 1, 2, 1].forEach(index =>
                document.querySelector(`[data-month="${index}"]`)
                    .dispatchEvent(new MouseEvent('click', {bubbles: true})));
        }""")
        expect(self.page.locator('.kpis')).not_to_have_attribute('aria-busy', 'true')
        expect(self.page.locator('#contacts')).to_have_text('127')
        expect(self.page.locator('#hot')).to_have_text('14')
        self.page.emulate_media(reduced_motion='reduce')
        self.page.locator('[data-month="2"]').click()
        self.assertEqual(self.page.locator('#contacts').inner_text(), '176')
        self.page.screenshot(path=str(ROOT / 'artifacts' / 'mobile-scenario-360.png'))
        self.page.set_viewport_size({"width": 1440, "height": 1000})
        expect(self.page.locator('#dynamics > .kpis')).to_be_visible()
        self.assertEqual(self.page.locator('#contacts').count(), 1)

    def test_schedules(self):
        for days, base, reserve in ((6, 9, 11), (5, 10, 12)):
            button = self.page.locator(f'[data-schedule="{days}"]')
            button.click()
            expect(button).to_have_attribute("aria-pressed", "true")
            expect(self.page.locator("#base-staff")).to_have_text(str(base))
            expect(self.page.locator("#reserve-staff")).to_have_text(str(reserve))

    def test_recommendation_and_method(self):
        panel = self.page.locator("#recommend-reveal")
        toggle = self.page.locator("#recommend-toggle")
        expect(panel).to_be_hidden()
        self.page.locator("#hero-recommend").click()
        expect(toggle).to_have_attribute("aria-expanded", "true")
        expect(panel).to_be_visible()
        toggle.click()
        expect(panel).to_be_hidden()
        # Reverse an unfinished animation and check its final state.
        toggle.evaluate("el => { el.click(); el.click(); el.click(); }")
        expect(toggle).to_have_attribute("aria-expanded", "true")
        expect(panel).to_be_visible()
        toggle.click()
        expect(panel).to_be_hidden()
        self.page.locator("#show-method").click()
        expect(self.page.locator("#method")).to_have_attribute("open", "")

    def test_reduced_motion(self):
        self.page.emulate_media(reduced_motion="reduce")
        for expanded in ("true", "false", "true"):
            self.page.locator("#recommend-toggle").click()
            expect(self.page.locator("#recommend-toggle")).to_have_attribute("aria-expanded", expanded)
            self.assertEqual(self.page.locator("#recommend-reveal").is_visible(), expanded == "true")

    def test_responsive_layout_and_navigation(self):
        self.page.emulate_media(reduced_motion="reduce")
        for width in (320, 360, 390, 768, 1024, 1440):
            with self.subTest(width=width):
                self.page.set_viewport_size({"width": width, "height": 1000})
                self.page.evaluate("window.scrollTo(0, 0)")
                self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"), width)
                self.page.locator("#recommend-toggle").evaluate("el => { if(el.getAttribute('aria-expanded') === 'false') el.click(); }")
                self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"), width)
                if width in (360, 1440):
                    self.page.screenshot(path=str(ROOT / "artifacts" / f"site-{width}.png"), full_page=True, animations="disabled")
        for anchor in self.page.locator(".navlinks a").all():
            anchor.click()
            target = anchor.get_attribute("href")
            self.assertEqual(self.page.evaluate("location.hash"), target)
            top = self.page.locator(target).bounding_box()["y"]
            header_bottom = self.page.locator("header").bounding_box()["height"]
            self.assertGreaterEqual(top, header_bottom - 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)

