'use strict';
const $ = s => document.querySelector(s);
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons = {
  search:'M16 16l5 5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  arrow:'M6 18 18 6M6 6h12v12', info:'M12 11v6m0-10v.5M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  bookmark:'M5 4q0-1 1-1h12q1 0 1 1v17l-7-4-7 4Z', close:'M6 6l12 12M18 6 6 18',
  clock:'M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  prev:'m15 5-7 7 7 7', next:'m9 5 7 7-7 7', down:'m6 9 6 6 6-6',
  lab:'M9 3h6M10 3v7l-6 9q-1 2 1 2h14q2 0 1-2l-6-9V3M7 15h10',
  link:'m9 15 6-6m-4-2 2-2a4.3 4.3 0 0 1 6 6l-3 3m-3 3-2 2a4.3 4.3 0 0 1-6-6l3-3',
  cube:'m12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  briefcase:'M9 7V4h6v3m-12 4q9 5 18 0M12 13v2M4 7h16q1 0 1 1v11q0 1-1 1H4q-1 0-1-1V8q0-1 1-1Z',
  radar:'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l8-8M12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
  sort:'M3 6h18M6 12h12M9 18h6', copy:'M9 9h12v12H9zM15 5V3H3v12h2',
  calendar:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4', list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5'
};
const icon = name => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
let store, items, byID, feature = 0, route = 'home', limit = 20, saved = new Set(), toastTimer;
const newFilters = () => ({q:'',category:'',source:'',rank:'',days:'',topic:'',stage:'',sort:'',tag:'',channel:''});
let filters = newFilters();
const search = $('.search input');
const dialog = $('#detail');
const src = x => store.sources[x.source].name;
const today = () => clock().slice(0,10);
const shift = n => clock(Date.now()-n*86400000).slice(0,10);
const timeText = d => d ? d.slice(0,16).replace('T',' ') : '暂无成功记录';
const stamp = x => !x.date ? '日期未标' : x.date===today() ? '今天' : x.date===shift(1) ? '昨天' : x.date.slice(0,4)!==today().slice(0,4) ? x.date : x.date.slice(5).replace('-','月')+'日';
const active = x => ['领标期','报名期','征集中','今日截止','响应期'].includes(statusOf(x));
const opens = x => ['领标期','报名期','征集中'].includes(statusOf(x));
const isCoop = x => !x.tender && (x.category==='医院'||/医院|口腔医学[院系]|院企|院校|校企|我院|医联体/.test(x.title+x.brief+x.tags.join())) &&
  /院企|校企|联合实验室|医联体|共建|联合研发|签约|达成合作|合作协议|战略合作|合作研究|专科联盟|院校合作|与.{2,20}合作|联合.{1,20}(研究|研发|开发|开展|完成|发现)/.test(x.title+x.brief+x.tags.join());
const topics = [
  ['产品与服务','cube',x=>!x.tender&&(x.category==='产品'||x.tags.some(t=>/新品|新服务|注册证/.test(t))||/推出|首发|发布.{0,25}(设备|产品|系统|平台|软件|仪器|方案)|新增.{0,15}(门诊|业务)|上线.{0,15}服务/.test(x.title+x.brief))],
  ['医院合作','link',isCoop],
  ['服务采购','briefcase',x=>x.tender&&/服务|运维|维护|信息化|软件|系统升级|租赁|咨询|开发|托管|调查|维保/.test(x.title+x.tags.join()+x.tender.project)],
  ['科研成果','lab',x=>x.category==='科研']
];
const external = (url,title) => `<a class="external" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)} ${icon('arrow')}</a>`;
const openItem = x => `href="#item/${x.id}"`;
const mark = x => `<button class="icon mark" data-save="${x.id}" aria-pressed="${saved.has(x.id)}" aria-label="${saved.has(x.id)?'移除收藏':'收藏'}" title="${saved.has(x.id)?'移除收藏':'收藏'}">${icon('bookmark')}</button>`;
function notice(text) {
  $('#toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#toast').textContent='',2300);
}
function summary(x) {
  const t = x.tender;
  let name = x.title;
  if (t?.project && /^(委托招标结果公告|武汉大学口腔医院小额|科技成果转化公示)/.test(name) && !name.includes(t.project)) name=t.project+' · '+name;
  if (t?.contract) name+=' · 合同 '+t.contract;
  return esc(name);
}
function header() {
  const issues = Object.values(store.sources).filter(s=>s.status!=='正常').length;
  const gap = today()>store.updated.slice(0,10);
  $('#edition').innerHTML=`<div data-date="${timeText(store.updated).slice(5)} 更新">${icon('calendar')} ${timeText(store.updated)} 更新 <span class="sep"></span> 北京时间</div>
    <a href="#sources" class="${gap?'warn':''}"><b></b>${Object.keys(store.sources).length} 个栏目${issues?` · ${issues} 个受限`:''}${store.pending?' · '+store.pending+' 条待评':''} ${icon('next')}</a>`;
}

// Contour scan drawn as three intersecting meshes, on a radar graticule.
function scan() {
  let lines = '';
  for(let i=0;i<28;i++) {
    const a=i/27, w=100-73*a, d=1-a;
    lines+=`<path d="M0 ${-81-a*6} C ${-w*.5} ${-109+a*6} ${-w*1.13} -94 ${-w*.86} -26 C ${-w*.63} 13 ${-w*.66} ${99-5*a} ${-w*.45} ${104-40*a} C ${-w*.25} ${109-22*a} ${-w*.25} ${12+19*d} 0 ${16+20*d} C ${w*.3} ${23+6*d} ${w*.22} ${107-18*a} ${w*.45} ${96-40*a} C ${w*.73} ${89-16*a} ${w*.65} 16 ${w*.82} -16 C ${w*1.18} -83 ${w*.66} ${-119+20*a} 0 ${-81-a*6}Z"/>`;
  }
  for(let i=0;i<27;i++) {
    const y=-80+i*4.1, w= (i<8? 76+i*2.2 : 93-(i-8)*1.63);
    lines+=`<path d="M${-w} ${y} Q 0 ${y+20} ${w} ${y-1}"/>`;
  }
  return `<svg class="scan" viewBox="0 0 350 276" fill="none" aria-hidden="true">
    <defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" stroke="#b9f5ff" opacity=".18" stroke-width=".65"/></pattern>
    <radialGradient id="glow"><stop stop-color="#90fff4" stop-opacity=".32"/><stop offset="1" stop-color="#77ceff" stop-opacity="0"/></radialGradient></defs>
    <circle cx="184" cy="138" r="170" fill="url(#glow)"/><path d="M30 0H350V276H30Z" fill="url(#grid)"/>
    <g transform="translate(185 137)" stroke="#bbfaff">
    <g opacity=".42" stroke-width=".75"><circle r="116"/><circle r="140" stroke-dasharray="1 5" stroke-width="4"/><circle r="156"/><path d="M-180 0H165M0-145V150" stroke-dasharray="4 6"/></g>
    <g transform="rotate(12)" stroke-width=".86" opacity=".84">${lines}</g>
    <path d="M-130-75v-19h19M112-94h19v19M-130 77v19h19M112 96h19V77" stroke-width="1.6"/>
    <path d="M-160-8H151" stroke="#61ffeb" stroke-width="1.6"/><circle cx="82" cy="-8" r="5" fill="#a9fff4" stroke="white"/><circle cx="82" cy="-8" r="12" stroke="#6bfff1"/></g></svg>`;
}
function cover() {
  const leads = items.filter(x=>x.date>=shift(7)).sort((a,b)=>b.score-a.score);
  const focus = [];
  for(const x of [...leads,...items]) {
    if(focus.length===4) break;
    if(!focus.some(y=>y.category===x.category)) focus.push(x);
  }
  const x = focus[feature%focus.length];
  const closing = items.filter(active).sort((a,b)=>a.tender.until.localeCompare(b.tender.until)).slice(0,3);
  $('#cover').innerHTML=`<div class="lead">${scan()}<div class="leadcopy">
    <div class="eyebrow">${icon('radar')} ${x.date>=shift(7)?'本周':'近期'}聚焦 <span>/</span> ${x.category}</div>
    <a ${openItem(x)}><h1>${summary(x)}</h1></a>
    <div class="leadmeta">${esc(src(x))} · ${x.date||'日期未标'} <strong>${x.score} 分</strong></div></div>
    <div class="switch"><button data-turn="-1" aria-label="上一条聚焦">${icon('prev')}</button>
    <span>${feature+1} / ${focus.length}</span><button data-turn="1" aria-label="下一条聚焦">${icon('next')}</button></div></div>
    <section class="panel closing"><div class="paneltitle"><h2>${icon('clock')} 近期截止</h2><button data-stage="临近截止">全部 ${icon('next')}</button></div>
    ${closing.map(r=>`<a class="deadline" ${openItem(r)}><time>${r.tender.until.slice(5,10).replace('-','/')}<small>${esc(r.tender.kind)}</small></time>
    <span><small>${esc(src(r))}</small><b>${esc(r.tender.project||r.title)}</b></span></a>`).join('')||'<p>暂无已核对的近期截止时间，其他公告请查看采购栏。</p>'}</section>`;
  $('#cover').dataset.total=focus.length;
}
function select(key, label, options) {
  return `<label class="select"><select aria-label="${label}" data-field="${key}"><option value="">${label}</option>${options.map(v=>{
    const [value,title]=Array.isArray(v)?v:[v,v];
    return `<option ${filters[key]===value?'selected':''} value="${esc(value)}">${esc(title)}</option>`;
  }).join('')}</select>${icon('down')}</label>`;
}
function unique(xs) {return [...new Set(xs)]}
function renderTools() {
  const bid = route==='bid';
  const tabs = bid ? ['全部采购','可跟进','临近截止','意向调研','单一来源','成交合同','变更终止','期限待核'] :
    ['全部','产品','公司','医院','招标','科研','政策','数据','观点'];
  const tab = bid?'stage':'category';
  const base = route==='saved'?items.filter(x=>saved.has(x.id)):bid?items.filter(x=>x.tender):items;
  const tags=unique([...base.flatMap(x=>x.tags),filters.tag].filter(Boolean)).sort((a,b)=>a.localeCompare(b,'zh'));
  $('#tools').innerHTML=`<div class="stream-bar"><h2>${({home:'全部动态',bid:'医院采购',saved:'我的收藏'})[route]}</h2>
    <div>${icon('sort')}${select('sort','最新发布',[['score','高分优先'],['deadline','截止日优先'],['found','最新收录']])}</div></div>
    <div class="tabs ${bid?'bids':''}">${tabs.map((t,i)=>`<button data-tab="${i?t:''}" aria-pressed="${filters[tab]===(i?t:'')}">${t}</button>`).join('')}</div>
    <div class="filters">${select('source','所有来源',unique([...base.map(src),filters.source].filter(Boolean)).sort((a,b)=>a.localeCompare(b,'zh')))}
    ${filters.channel?`<button class="chip" data-org="${esc(filters.source)}">${esc(store.sources[filters.channel].column)} ${icon('close')}</button>`:''}
    ${select('rank','重要程度',[['重点','重点 ≥ 80'],['关注','关注 60–79'],['参考','参考 < 60'],['60+','60 分以上（含）']])}
    ${select('days','全部时间',[['1','今天'],['7','近 7 天'],['30','近 30 天'],['90','近 90 天'],['unknown','日期未标']])}
    ${select('tag','全部标签',tags)}
    ${route==='home'?`<div class="quick">${topics.map(([name])=>`<button data-focus="${name}">${name}</button>`).join('')}</div>`:''}
    ${filters.topic?`<button data-focus="" class="chip">${esc(filters.topic)} ${icon('close')}</button>`:''}
    ${Object.values(filters).some(Boolean)?'<button data-reset>重置</button>':''}</div>`;
  const selected = $('.tabs [aria-pressed=true]');
  if(selected) $('.tabs').scrollLeft = Math.max(0,selected.offsetLeft-$('.tabs').offsetLeft-150);
}
function matchStage(x) {
  const t = x.tender;
  if (!t) return false;
  switch(filters.stage) {
    case '可跟进':return opens(x);
    case '临近截止':return active(x);
    case '意向调研':return ['意向','调研','征集'].includes(t.stage);
    case '单一来源':return t.stage==='单一来源';
    case '成交合同':return ['成交','合同'].includes(t.stage);
    case '变更终止':return ['变更','终止','候选'].includes(t.stage);
    case '期限待核':return statusOf(x)==='期限待核';
    default:return true;
  }
}
function selected() {
  const f=filters, terms=f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const topic=topics.find(t=>t[0]===f.topic);
  const cutoff=f.days && f.days!=='unknown' ? shift(Number(f.days)-1) : '';
  const rows=items.filter(x=>{
    if(route==='saved'&&!saved.has(x.id) || route==='bid'&&!matchStage(x)) return false;
    if(f.channel&&x.source!==f.channel || f.source&&src(x)!==f.source || f.category&&x.category!==f.category || f.tag&&!x.tags.includes(f.tag)) return false;
    if(f.rank==='60+' ? x.score<60 : f.rank&&level(x.score)!==f.rank) return false;
    if(cutoff&&x.date<cutoff || f.days==='unknown'&&x.date) return false;
    if(topic&&!topic[2](x)) return false;
    if(!terms.length) return true;
    const t = [src(x),x.title,x.brief,...x.tags,x.category,x.date,...Object.values(x.tender||{})].join(' ').toLowerCase();
    return terms.every(v=>t.includes(v));
  });
  if(f.sort==='score') rows.sort((a,b)=>b.score-a.score);
  if(f.sort==='found') rows.sort((a,b)=>b.first.localeCompare(a.first));
  if(f.sort==='deadline'|| !f.sort&&f.stage==='临近截止') {
    const order=x=>active(x)?'0'+x.tender.until:statusOf(x)==='未开始'?'1'+x.tender.until:'2';
    rows.sort((a,b)=>order(a).localeCompare(order(b)));
  }
  return rows;
}
function stageLabel(x) {
  const t=x.tender;
  if (!t) return '';
  const state=statusOf(x);
  return `<span class="stage ${active(x)?'live':''}">${esc(t.stage)}${state===t.stage?'':' · '+esc(state)}</span>`;
}
function card(x) {
  const t=x.tender, rank=level(x.score);
  return `<article><div class="line"><span class="category">${x.category}</span><span>${esc(src(x))}</span><time title="${x.date||'原文未标注准确日期'}">${stamp(x)}</time>
    <span class="rating" data-grade="${rank}">${rank} <b>${x.score}</b></span>${mark(x)}</div>
    <a ${openItem(x)} class="headline">${summary(x)}</a><p>${esc(x.brief)}</p>
    ${t?`<div class="bidrow">${stageLabel(x)}${t.budget?'<span>预算 / 限价 '+esc(t.budget)+'</span>':''}${t.amount?'<span>成交 '+esc(t.amount)+'</span>':''}
    ${t.until?`<span>${esc(t.kind)}截止 ${t.until}</span>`:''}</div>`:''}
    <div class="tags">${x.tags.map(t=>`<button data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}${external(x.url,'原文')}</div></article>`;
}
function renderFeed() {
  const rows=selected();
  const tip = filters.stage==='可跟进'?' · 报名、领标或征集期限内，资格以原文为准':
              filters.stage==='临近截止'?' · 含仅剩响应期的项目，请核实资格':'';
  const recent=shift(6);
  const overview=route==='home'&&!Object.values(filters).some(Boolean)?
      ` · 近 7 天 ${rows.filter(x=>x.date>=recent).length} 条，其中重点 ${rows.filter(x=>x.date>=recent&&x.score>=80).length} 条`:'';
  $('#count').textContent=`共 ${rows.length} 条${tip}${overview}`+(route==='saved'?' · 收藏仅保存在当前浏览器':'');
  $('#feed').innerHTML=rows.slice(0,limit).map(card).join('')||`<div class="empty"><h3>${route==='saved'&&!saved.size?'收藏感兴趣的动态，稍后再看':'没有符合条件的动态'}</h3><button data-reset>${route==='saved'&&!saved.size?'浏览行业动态':'清除筛选'}</button></div>`;
  $('#more').hidden=rows.length<=limit;
  $('#more').textContent=`继续加载 · 还有 ${Math.max(0,rows.length-limit)} 条`;
}
function side() {
  const names = unique(items.map(src));
  const hospitals = names.filter(n=>/北大口腔|武大口腔|同济口腔|华西口腔|上海九院/.test(n));
  $('#side').innerHTML=`<section class="panel"><h2>专题追踪</h2>
    ${topics.map(([t,i,match])=>`<button data-focus="${t}" class="topic">${icon(i)}${t}<small>${items.filter(match).length}</small>${icon('next')}</button>`).join('')}</section>
    <section class="panel"><h2>重点医院</h2>${hospitals.map(n=>`<button class="org" data-org="${esc(n)}">${esc(n)}<small>${items.filter(x=>src(x)===n).length} 条</small></button>`).join('')}</section>
    <section class="panel guide"><h2>分数怎么看？</h2><p>综合事件份量、新增信息、证据强度、影响范围和可行动性评分。点开标题查看分项。</p>
    <a href="#about">了解评分规则 ${icon('next')}</a></section>`;
}
function sources() {
  $('#sources').innerHTML=`<h1>信源与更新</h1><p>每天 05:00（北京时间）启动采集和评分。展示最近一次检查结果，部分栏目仅提供列表摘要或标题。数字为当前收录数。</p>
  <div class="sourcegrid">${Object.entries(store.sources).map(([key,s])=>`<section class="panel"><div class="line"><h2>${esc(s.name)}</h2>
  <span class="${s.status==='正常'?'good':'warn'}">${s.status}</span></div>
  ${external(s.url,s.column)}<p>最近可用：${timeText(s.last)}</p>${s.status==='部分'?`<p>${key==='ccgp'?'关键词检索受限，补查中央与地方公告栏。':'部分详情未取到，参考原文。'}</p>`:''}<button data-channel="${key}">${items.filter(x=>x.source===key).length} 条 · 查看该栏目 ${icon('next')}</button></section>`).join('')}</div>`;
}
function render() {
  const index=route==='sources';
  for (const a of document.querySelectorAll('nav a')) {
    if(a.hash==='#'+route)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  $('#sources').hidden=!index;
  $('#board').hidden=index;
  $('#cover').hidden=route!=='home'||Object.values(filters).some(Boolean);
  if(!$('#cover').hidden)cover();
  if(index)sources();
  else {renderTools(); renderFeed(); side();}
  header();
}
function modal(html) {
  $('#detail-body').innerHTML=`<div class="modalbar"><span>口腔雷达</span><button data-close class="icon" aria-label="关闭">${icon('close')}</button></div>${html}`;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
function about() {
  modal(`<h1 id="detail-title">关于口腔雷达</h1><p>国内口腔行业的每日资讯索引。追踪厂商、医院、学会和公开采购平台，保留低分线索供你自行筛选。</p>
  <h3>如何评分</h3><p>GPT-6.3 Astra Medium 依据公开标题和摘录，对五项各打 0–10 分，按类别加权合计。80 分起为重点，60–79 为关注，其余为参考。分数代表阅读优先级，不代表产品疗效或供应商评级。</p>
  <div class="weights"><table><thead><tr>${['类别','份量','增量','证据','影响','行动'].map(k=>`<th>${k}</th>`).join('')}</tr></thead><tbody>${Object.entries(store.weights).map(([k,v])=>`<tr><td>${k}</td>${v.map(n=>`<td>${n}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <h3>采购时间与来源</h3><p>日期按北京时间判断。响应期不等于还可报名，未明确截止的项目另列“期限待核”。同名项目为关联线索，实际资格、金额、包件和变更以原公告为准。摘要由 AI 整理，请点开原文核实。</p>
  <p>收藏存在当前浏览器，清除网站数据后会丢失。原文权利归发布者。制作：段小段。</p>`);
}
function detail(x) {
  if(!x){modal('<h2 id="detail-title">这条动态已不在当前索引中</h2>');return}
  const t=x.tender;
  const fields=t?[[t.project,'采购内容'],[t.buyer,'采购单位'],[t.code,'项目编号'],[t.budget,'预算 / 限价'],[t.requirement,'资格摘录'],[t.winner,'成交方'],[t.amount,'成交金额'],[t.start,'开放日期'],[t.until,t.kind+'截止']]:[];
  const labels=['事件份量','新增信息','证据强度','影响范围','可行动性'];
  modal(`<div class="line detailmeta">${esc(src(x))} · ${x.category} · ${x.date||'日期未标'} ${mark(x)}</div>
    <h1 id="detail-title">${summary(x)}</h1><p>${esc(x.brief)}</p>
    ${x.titleOnly?'<small>仅依据公开标题整理</small>':''}
    ${t?`<div class="tenderbox">${stageLabel(x)}<dl>${fields.filter(v=>v[0]).map(([v,k])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <small>北京时间 · 资格、分包与最终日期请核对公告及更正。</small></div>`:''}
    <div class="origin">${external(x.url,'打开原文')}${x.related?external(x.related,'采购网详情'):''}${(x.mirrors||[]).map((link,i)=>external(link,'同文公告 '+(i+1))).join('')}<button data-copy>${icon('copy')}复制链接</button></div>
    ${x.chain?`<h3>项目进展 <small>${x.match==='编号'?'同一项目编号':'同院同名线索，请核对原文'}</small></h3><div class="chain">${x.chain.map(id=>{const r=byID.get(id);return `<a ${openItem(r)} ${id===x.id?'aria-current="true"':''}><small>${r.date} · ${r.tender.stage}</small>${summary(r)}</a>`}).join('')}</div>`:''}
    ${x.reports?`<h3>同一联合实验室的报道</h3><div class="chain">${x.reports.map(id=>{const r=byID.get(id);return `<a ${openItem(r)}><small>${esc(src(r))} · ${r.date}</small>${summary(r)}</a>`}).join('')}</div>`:''}
    <h3>AI 评分 · ${level(x.score)} ${x.score} 分</h3>
    ${x.axes.map((n,i)=>`<div class="axis">${labels[i]}<progress max="10" value="${n}"></progress><b>${n}</b><small>× ${store.weights[x.category][i]}</small></div>`).join('')}
    <div class="tags">${x.tags.map(t=>`<button data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>`);
}
function reset(target='home',patch={}) {
  if(dialog.open) dialog.close();
  route=target;limit=20;
  filters={...newFilters(),...patch};
  search.value=filters.q;
  history.replaceState(null,'','#'+route);
  render();window.scrollTo(0,0);
}
function navigate() {
  const [part,id]=location.hash.slice(1).split('/');
  if(part==='item')return detail(byID.get(id));
  if(part==='about')return about();
  reset(['bid','sources','saved'].includes(part)?part:'home');
}
function dismiss() {
  history.replaceState(null,'','#'+route);
  dialog.close();
}
function saveItem(id) {
  const exists=saved.has(id);
  const next=new Set(saved);
  exists?next.delete(id):next.add(id);
  try{localStorage.setItem('dental-radar.saved',JSON.stringify([...next]));}
  catch {notice('浏览器拒绝保存，请检查本地存储设置');return}
  saved=next;
  document.querySelectorAll(`[data-save="${id}"]`).forEach(el=>{el.outerHTML=mark(byID.get(id))});
  if(route==='saved')renderFeed();
  notice(exists?'已取消收藏':'已加入我的收藏');
}
function listen() {
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dismiss()});
  window.addEventListener('hashchange',()=>{
    if(dialog.open && location.hash==='#'+route){dialog.close();return}
    navigate();
  });
  document.addEventListener('click',async e=>{
    const btn=e.target.closest('button,nav a,.brand');
    if(!btn)return;
    const d=btn.dataset;
    if(btn.matches('nav a,.brand')){e.preventDefault();reset(btn.hash.slice(1));}
    else if(btn.id==='about')location.hash='about';
    else if('close' in d)dismiss();
    else if('copy' in d){
      try{await navigator.clipboard.writeText(location.href);btn.textContent='已复制'}
      catch{btn.textContent='请复制地址栏链接'}
    }
    else if('save' in d)saveItem(d.save);
    else if('turn' in d){const len=Number($('#cover').dataset.total);feature=(feature+Number(d.turn)+len)%len;cover();}
    else if('tab' in d){
      filters[route==='bid'?'stage':'category']=d.tab;
      limit=20;render();
    }
    else if('focus' in d)reset('home',{topic:d.focus});
    else if('stage' in d)reset('bid',{stage:d.stage});
    else if('channel' in d)reset('home',{source:store.sources[d.channel].name,channel:d.channel});
    else if('org' in d)reset(route==='bid'?'bid':'home',{source:d.org});
    else if('tag' in d){
      if(dialog.open)dismiss();
      filters.tag=d.tag;limit=20;render();window.scrollTo(0,0);
    }
    else if('reset' in d)reset(route==='saved'&&!saved.size?'home':route);
    else if(btn.id==='more'){limit+=20;renderFeed()}
  });
  document.addEventListener('change',e=>{
    const k=e.target.dataset.field;
    if(k){if(k==='source')filters.channel='';filters[k]=e.target.value;limit=20;render()}
  });
  search.addEventListener('input',()=>{
    if(route==='sources')return reset('home',{q:search.value});
    filters.q=search.value.trim();limit=20;render();window.scrollTo(0,0);
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && !dialog.open)render();
  });
  setInterval(()=>{if(!document.hidden && !dialog.open){if(!$('#cover').hidden)cover();if(route!=='sources')renderFeed()}},60000);
}
async function boot() {
  const res=await fetch('./data.json',{cache:'no-cache'});
  if(!res.ok)throw Error('HTTP '+res.status);
  store=await res.json();items=store.items;
  byID=new Map(items.map(x=>[x.id,x]));
  try{saved=new Set(JSON.parse(localStorage.getItem('dental-radar.saved')||'[]'))}
  catch{notice('本地收藏暂不可读')}
  listen();
  if(/^#(item\/|about)/.test(location.hash))render();
  navigate();
}
boot().catch(e=>{$('#feed').innerHTML='<p class="empty">本期数据读取失败，请刷新重试或查看 RSS。</p>';console.error(e)});
