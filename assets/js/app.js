const months=[ {
  name:'Июнь',warm:92,hot:9
}, {
  name:'Июль',warm:127,hot:14
}, {
  name:'Август',warm:176,hot:18
}];
const fmt=(n,d=0)=>new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits:d,minimumFractionDigits:d
}).format(n);
const $=id=>document.getElementById(id);
let selectedMonth = 2;
let monthFrame = 0;
let displayedMonth = {warm: 176, hot: 18, ratio: 176 / 18};

function paintMonthNumbers(state, base) {
  displayedMonth = state;
  $('contacts').textContent = fmt(state.warm);
  $('hot').textContent = fmt(state.hot);
  $('ratio').innerHTML = fmt(state.ratio, 1) + ' <small>контакта</small>';
  $('contacts-growth').textContent = base ? 'База сравнения' : '+' + Math.round((state.warm / 92 - 1) * 100) + '% к июню';
  $('hot-growth').textContent = base ? 'База сравнения' : '+' + Math.round((state.hot / 9 - 1) * 100) + '% к июню';
}

function updateMonthNumbers(month, animate) {
  cancelAnimationFrame(monthFrame);
  const panel = document.querySelector('.kpis');
  const target = {warm: month.warm, hot: month.hot, ratio: month.warm / month.hot};
  const base = month === months[0];
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    paintMonthNumbers(target, base);
    panel.removeAttribute('aria-busy');
    return;
  }
  const from = {...displayedMonth};
  const start = performance.now();
  panel.setAttribute('aria-busy', 'true');
  function frame(now) {
    const progress = Math.min((now - start) / 420, 1);
    const eased = 1 - (1 - progress) ** 3;
    paintMonthNumbers({
      warm: from.warm + (target.warm - from.warm) * eased,
      hot: from.hot + (target.hot - from.hot) * eased,
      ratio: from.ratio + (target.ratio - from.ratio) * eased,
    }, base && progress === 1);
    if (progress < 1) monthFrame = requestAnimationFrame(frame);
    else {
      paintMonthNumbers(target, base);
      panel.removeAttribute('aria-busy');
    }
  }
  monthFrame = requestAnimationFrame(frame);
}

function setMonth(index) {
  const changed = index !== selectedMonth;
  selectedMonth = index;
  const m=months[index];
  document.querySelectorAll('[data-month]').forEach(b=> {
    const selected=+b.dataset.month===index;b.setAttribute('aria-checked',String(selected));b.setAttribute('tabindex',selected?'0':'-1');
  });
  $('current-period').textContent=m.name+' 2026';
  document.querySelectorAll('[data-month-label]').forEach(b=>b.classList.toggle('active',+b.dataset.monthLabel===index));
  updateMonthNumbers(m, changed);
  document.querySelectorAll('[data-month-underline]').forEach(line=> {
    line.classList.toggle('active', +line.dataset.monthUnderline === index);
  });
  updateMonthUnderlines();
  if (changed && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const highlight = document.querySelector('[data-month="'+index+'"] .chart-hit');
    highlight.animate([{opacity: 0.3}, {opacity: 1}], {duration: 320, easing: 'ease-out'});
  }
}

// Measure SVG labels after font loading and resizing so the underline fits on mobile too.
function updateMonthUnderlines() {
  document.querySelectorAll('[data-month-label]').forEach(label=> {
    const line = document.querySelector('[data-month-underline="'+label.dataset.monthLabel+'"]');
    const center = Number(label.getAttribute('x'));
    const halfWidth = label.getComputedTextLength() / 2;
    line.setAttribute('x1', center - halfWidth);
    line.setAttribute('x2', center + halfWidth);
  });
}
// Reuse the actual KPI cards beside the chart on mobile, without duplicate data
// or a second set of live announcements. Restore the desktop order on resize.
const mobileReport = matchMedia('(max-width: 760px)');
function placePeriodCards() {
  const cards = document.querySelector('.kpis');
  if (mobileReport.matches) document.querySelector('.chart-main').append(cards);
  else $('dynamics').insertBefore(cards, document.querySelector('.chart-card'));
}
placePeriodCards();
mobileReport.addEventListener('change', placePeriodCards);
initFlowChart(months, setMonth, () => selectedMonth, updateMonthUnderlines);

function setFunnel(type) {
  const hot=type==='hot',values=hot?[82,61,43]:[64,18,7];
  document.querySelectorAll('[data-funnel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.funnel===type)));
  $('funnel-tag').textContent=hot?'Горячие заявки':'Тёплые контакты';
  values.forEach((v,i)=> {
    $('funnel-'+i).textContent=v;$('bar-'+i).style.width=v+'%'
  });
  $('funnel-note').innerHTML='До полной оплаты доходят <strong>'+values[2]+' из 100</strong> '+(hot?'горячих заявок.':'тёплых контактов.');
}
document.querySelectorAll('[data-funnel]').forEach(b=>b.addEventListener('click',()=>setFunnel(b.dataset.funnel)));
function updateLoad() {
  const n=+$('managers').value,load=48/n,ratio=48/(n*7),capacity=n*7,diff=capacity-48;
  $('manager-count').value=n;
  $('person-load').textContent=fmt(load,1);
  $('utilization').textContent=fmt(ratio*100);
  const type=ratio>1?'deficit':ratio>=.85?'balance':'reserve';
  $('load-status').className='status '+type;
  $('load-status').textContent= {
    deficit:'Дефицит',balance:'Баланс',reserve:'Резерв'
  }[type];
  $('load-meter').style.width=Math.min(ratio*100,100)+'%';
  $('load-meter').style.background= {
    deficit:'#c46a53',balance:'#246759',reserve:'#71905c'
  }[type];
  $('capacity-note').textContent=capacity+' ч ёмкости на 48 ч работы. '+(diff<0?'Не хватает '+Math.abs(diff)+' ч в день.':'Свободно '+diff+' ч в день.');
  $('minus').disabled=n===3;
  $('plus').disabled=n===14;
}
$('managers').addEventListener('input',updateLoad);
$('minus').addEventListener('click',()=> {
  $('managers').value=+$('managers').value-1;updateLoad()
});
$('plus').addEventListener('click',()=> {
  $('managers').value=+$('managers').value+1;updateLoad()
});
function setSchedule(days) {
  const base=Math.ceil(7*7/days),reserve=Math.ceil(base*1.2);
  $('base-staff').textContent=base;
  $('reserve-staff').textContent=reserve;
  $('staff-formula').textContent='7 × 7 дней ÷ '+days+' смен = '+fmt(49/days,1)+' → '+base+' человек. С резервом: '+base+' × 1,2 = '+fmt(base*1.2,1)+' → '+reserve+'.';
  document.querySelectorAll('[data-schedule]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.schedule===days)));
}
document.querySelectorAll('[data-schedule]').forEach(b=>b.addEventListener('click',()=>setSchedule(+b.dataset.schedule)));
let recommendationOpen=false;
let recommendationAnimation=null;
function setRecommendation(open,scroll) {
   const panel=$('recommend-reveal');
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   const wasOpen=recommendationOpen;
   if(open===wasOpen&&!recommendationAnimation) {
    if(scroll)$('decision').scrollIntoView( {
      behavior:reduced?'instant':'smooth',block:'start'
    });
    return;
  }
   recommendationOpen=open;
   $('recommend-toggle').setAttribute('aria-expanded',String(open));
   $('recommend-toggle').textContent=open?'Свернуть рекомендацию':'Показать рекомендацию';
   const from=panel.hidden?0:panel.getBoundingClientRect().height;
   if(recommendationAnimation) {
    recommendationAnimation.cancel();
    recommendationAnimation=null;
  }
   if(reduced) {
    panel.hidden=!open;
    panel.style.height='';
    panel.classList.toggle('is-open',open);
  }
   else if(open) {
      panel.hidden=false;
      panel.style.setProperty('--stage-start',scroll?'.8s':'.4s');
      if(!wasOpen) {
      panel.classList.remove('is-open');
      void panel.offsetWidth;
      panel.classList.add('is-open');
    }
      panel.style.height='auto';
      const target=panel.scrollHeight;
      const animation=panel.animate([ {
      height:from+'px',opacity:wasOpen?1:0
    }, {
      height:target+'px',opacity:1
    }], {
      duration:1150,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'
    });
      recommendationAnimation=animation;
      animation.onfinish=()=> {
      if(recommendationAnimation!==animation)return;
      panel.style.height='auto';
      animation.cancel();
      recommendationAnimation=null;
    };
  }else {
      const animation=panel.animate([ {
      height:from+'px',opacity:1
    }, {
      height:'0px',opacity:0
    }], {
      duration:750,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'
    });
      recommendationAnimation=animation;
      animation.onfinish=()=> {
      if(recommendationAnimation!==animation)return;
      panel.hidden=true;
      panel.classList.remove('is-open');
      panel.style.height='';
      animation.cancel();
      recommendationAnimation=null;
    };
  }
   if(scroll)$('decision').scrollIntoView( {
    behavior:reduced?'instant':'smooth',block:'start'
  });
}
$('hero-recommend').addEventListener('click',()=>setRecommendation(true,true));
$('recommend-toggle').addEventListener('click',()=>setRecommendation(!recommendationOpen,false));

const method = $('method');
const methodSummary = method.querySelector('summary');
let methodOpen = method.open;
let methodAnimation = null;
methodSummary.setAttribute('aria-expanded', String(methodOpen));

function setMethod(open) {
  if (open === methodOpen && !methodAnimation) return;
  const from = method.getBoundingClientRect().height;
  methodOpen = open;
  methodSummary.setAttribute('aria-expanded', String(open));
  if (methodAnimation) {
    methodAnimation.cancel();
    methodAnimation = null;
  }
  method.style.height = '';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    method.open = open;
    return;
  }

  // Keep the content rendered until closing finishes; native details otherwise
  // hides it immediately. Retarget from the current height on repeated clicks.
  method.open = true;
  const borderHeight = method.offsetHeight - method.clientHeight;
  const to = open ? method.getBoundingClientRect().height
    : methodSummary.getBoundingClientRect().height + borderHeight;
  const animation = method.animate([
    {height: `${from}px`},
    {height: `${to}px`},
  ], {
    duration: open ? 650 : 450,
    easing: 'cubic-bezier(.22,1,.36,1)',
    fill: 'both',
  });
  methodAnimation = animation;
  animation.onfinish = () => {
    if (methodAnimation !== animation) return;
    method.open = open;
    animation.cancel();
    methodAnimation = null;
  };
}

methodSummary.addEventListener('click', event => {
  event.preventDefault();
  setMethod(!methodOpen);
});
$('show-method').addEventListener('click',()=> {
  setMethod(true);method.scrollIntoView( {
    behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'
  });
});
// Render the initial UI through the same functions used by the controls.
setMonth(2);
setFunnel('hot');
setSchedule(5);
updateLoad();
