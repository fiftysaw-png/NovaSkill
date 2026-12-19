// Keep SVG units equal to CSS pixels rather than shrinking a desktop chart.
function initFlowChart(months, setMonth, getSelectedMonth, updateMonthUnderlines) {
  const chart = document.querySelector('.chart');
  let previousLayout = '';

  function render() {
    const width = Math.round(chart.clientWidth);
    if (!width) return;
    const compact = matchMedia('(max-width: 760px)').matches;
    const height = compact ? 208 : 260;
    const layout = `${width}:${height}`;
    if (layout === previousLayout) return;
    previousLayout = layout;
    const focusedMonth = document.activeElement?.dataset.month;
    const top = 30;
    const bottom = height - 52;
    const plotLeft = 36;
    const plotRight = width - 12;
    const columnWidth = (plotRight - plotLeft) / months.length;
    const x = index => plotLeft + columnWidth * (index + 0.5);
    const y = value => bottom - value / 200 * (bottom - top);
    const lastIndex = months.length - 1;
    const tail = Math.min(20, columnWidth / 3);
    const lineStart = x(0) - tail;
    const lineEnd = x(lastIndex) + tail;
    // Short, level caps give endpoint markers breathing room without suggesting
    // observations or trends outside the three supplied months.
    const points = key => [
      `${lineStart},${y(months[0][key])}`,
      ...months.map((month, index) => `${x(index)},${y(month[key])}`),
      `${lineEnd},${y(months[lastIndex][key])}`,
    ].join(' ');
    const ticks = compact ? [0, 100, 200] : [0, 50, 100, 150, 200];

    chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
    chart.innerHTML = `
      <title id="chart-title">Средний дневной поток: июнь — 92 тёплых и 9 горячих, июль — 127 и 14, август — 176 и 18.</title>
      <defs>
        <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#9bc7b0" stop-opacity=".22"/>
          <stop offset="100%" stop-color="#9bc7b0" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${ticks.map(value => `
        <path class="grid" d="M36 ${y(value)}H${width - 12}"/>
        <text class="axis-label" x="26" y="${y(value) + 4}" text-anchor="end">${value}</text>
      `).join('')}
      <polygon points="${points('warm')} ${lineEnd},${bottom} ${lineStart},${bottom}" fill="url(#area)"/>
      <polyline class="warm-line" points="${points('warm')}"/>
      <polyline class="hot-line" points="${points('hot')}"/>
      ${months.map((month, index) => {
        const left = plotLeft + index * columnWidth;
        const right = left + columnWidth;
        return `
          <circle class="warm-dot" cx="${x(index)}" cy="${y(month.warm)}" r="4"/>
          <circle class="hot-dot" cx="${x(index)}" cy="${y(month.hot)}" r="3"/>
          <text class="pt-label" x="${x(index)}" y="${y(month.warm) - 13}" text-anchor="middle">${month.warm}</text>
          <text class="hot-label" x="${x(index)}" y="${y(month.hot) - 13}" text-anchor="middle">${month.hot}</text>
          <text class="chart-month" data-month-label="${index}" x="${x(index)}" y="${height - 18}" text-anchor="middle">${month.name}</text>
          <line class="month-underline" data-month-underline="${index}" x1="${x(index)}" x2="${x(index)}" y1="${height - 9}" y2="${height - 9}" aria-hidden="true"/>
          <g class="chart-option" data-month="${index}" role="radio" aria-label="${month.name}: ${month.warm} тёплых контактов, ${month.hot} горячих заявок в день" aria-checked="false" tabindex="-1">
            <rect class="chart-hit" x="${left}" y="12" width="${right - left}" height="${height - 14}" rx="9"/>
          </g>
        `;
      }).join('')}
    `;
    setMonth(getSelectedMonth());
    if (focusedMonth !== undefined) {
      chart.querySelector(`[data-month="${focusedMonth}"]`).focus({preventScroll: true});
    }
  }

  // Delegation keeps interactions working after a resize replaces the SVG nodes.
  chart.addEventListener('click', event => {
    const option = event.target.closest('[data-month]');
    if (option) setMonth(Number(option.dataset.month));
  });
  chart.addEventListener('keydown', event => {
    const option = event.target.closest('[data-month]');
    if (!option) return;
    let index = Number(option.dataset.month);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setMonth(index);
    } else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      index = event.key === 'Home' ? 0 : event.key === 'End' ? 2
        : (index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 2)) % months.length;
      setMonth(index);
      chart.querySelector(`[data-month="${index}"]`).focus();
    }
  });
  document.fonts.ready.then(updateMonthUnderlines);
  new ResizeObserver(render).observe(chart);
  render();
}
