'use strict';
const $ = s => document.querySelector(s);
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons = {
  search:'M16 16l5 5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  arrow:'M6 18 18 6M6 6h12v12', info:'M12 11v6m0-10v.5M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  bookmark:'M5 4q0-1 1-1h12q1 0 1 1v17l-7-4-7 4Z', close:'M6 6l12 12M18 6 6 18',
  clock:'M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  up:'m6 15 6-6 6 6', next:'m9 5 7 7-7 7', down:'m6 9 6 6 6-6',
  lab:'M9 3h6M10 3v7l-6 9q-1 2 1 2h14q2 0 1-2l-6-9V3M7 15h10',
  link:'m9 15 6-6m-4-2 2-2a4.3 4.3 0 0 1 6 6l-3 3m-3 3-2 2a4.3 4.3 0 0 1-6-6l3-3',
  cube:'m12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  briefcase:'M9 7V4h6v3m-12 4q9 5 18 0M12 13v2M4 7h16q1 0 1 1v11q0 1-1 1H4q-1 0-1-1V8q0-1 1-1Z',
  tooth:'M12 4C6 0 1 4 3 10c1 3 1.7 4 2.3 7 .6 3 1.5 5 3 5 1.9 0 1.4-7 3.7-7s1.8 7 3.7 7c1.5 0 2.5-2.6 3-5s2-5 2.4-7M12 10l3.6-3.6M18 1.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
  rss:'M4 4a16 16 0 0 1 16 16M4 10a10 10 0 0 1 10 10M5 17a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3',
  bolt:'M13.5 2 4 13.5h7L10.5 22 20 10.5h-7Z',
  sliders:'M3 7h10m5 0h3M3 17h3m5 0h10M18 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  palette:'M12 2a10 10 0 1 0 0 20c2 0 2.5-1.8 1.3-3.2-1.4-1.7-.4-4.3 2-4.3H18a4 4 0 0 0 4-4C22 6 17.5 2 12 2ZM6.6 11h.5M9 7.5h.5M13 6.6h.5M16.5 9h.5',
  check:'m5 12 4 4L19 6', copy:'M9 9h12v12H9zM15 5V3H3v12h2',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5'
};
const icon = name => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
let store, items, byID, route = 'home', limit = 20, saved = new Set(), read = new Set(), toastTimer;
const pages = {home:'全部口腔动态',picks:'精选',bid:'医院采购',saved:'我的收藏',sources:'信源与更新'};
const folded = new Set();
const newFilters = () => ({q:'',category:'',source:'',rank:'',days:'',topic:'',stage:'',sort:'',tag:'',channel:'',unread:false});
let filters = newFilters();
const search = $('.search input');
const dialog = $('#detail');
const src = x => store.sources[x.source].name;
const today = () => clock().slice(0,10);
const shift = n => clock(Date.now()-n*86400000).slice(0,10);
const timeText = d => d ? d.slice(0,16).replace('T',' ') : '暂无成功记录';
const dateLabel = d => !d ? '日期未标' : (d.slice(0,4)===today().slice(0,4)?'':d.slice(0,4)+'年')+Number(d.slice(5,7))+'月'+Number(d.slice(8,10))+'日';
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
  const updated=`${timeText(store.updated)} 更新 · ${Object.keys(store.sources).length} 个栏目${issues?` · ${issues} 个受限`:''}${store.pending?' · '+store.pending+' 条待评':''}`;
  $('#edition').innerHTML=`<a href="#sources" class="${gap?'warn':''}">${icon('clock')}${updated}${icon('next')}</a>`;
  $('#page-title').textContent=filters.topic||pages[route];
  $('#main').dataset.page=route;
  $('#closing-count').textContent=items.filter(active).length;
  $('#saved-count').textContent=items.filter(x=>saved.has(x.id)).length||'';
  const closing=filters.stage==='临近截止';
  for(const a of document.querySelectorAll('nav a')){
    if(!filters.topic&&!closing&&a.hash==='#'+route)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  $('.closing').setAttribute('aria-pressed',closing);
  for(const b of document.querySelectorAll('.mode button'))b.setAttribute('aria-pressed',b.dataset.route===route);
  for(const b of document.querySelectorAll('#topics button'))b.setAttribute('aria-pressed',b.dataset.focus===filters.topic);
}
function select(key, label, options) {
  return `<label class="select"><select aria-label="${label}" data-field="${key}"><option value="">${label}</option>${options.map(v=>{
    const [value,title]=Array.isArray(v)?v:[v,v];
    return `<option ${filters[key]===value?'selected':''} value="${esc(value)}">${esc(title)}</option>`;
  }).join('')}</select>${icon('down')}</label>`;
}
function unique(xs) {return [...new Set(xs)]}
function toggleFilters(open) {
  $('#board').classList.toggle('filter-open',open);
  for(const b of document.querySelectorAll('[data-filters]'))b.setAttribute('aria-expanded',open);
}
function toggleSearch(open) {
  $('#board').classList.toggle('search-open',open);
  $('#find').setAttribute('aria-expanded',open);
  if(open)search.focus();
}
function inPage(x) {
  if(route==='bid')return !!x.tender;
  if(route==='picks')return level(x.score)==='重点';
  if(route==='saved')return saved.has(x.id);
  return true;
}
function renderTools() {
  const bid = route==='bid';
  const tabs = bid ? ['全部采购','可跟进','临近截止','意向调研','单一来源','成交合同','变更终止','期限待核'] :
    ['全部','招标','产品','公司','医院','科研','政策','数据','观点'];
  const tab = bid?'stage':'category';
  const base = items.filter(inPage);
  const tags=unique([...base.flatMap(x=>x.tags),filters.tag].filter(Boolean)).sort((a,b)=>a.localeCompare(b,'zh'));
  $('.tabs').classList.toggle('bids',bid);
  $('.tabs').innerHTML=tabs.map((t,i)=>`<button data-tab="${i?t:''}" aria-pressed="${filters[tab]===(i?t:'')}">${t}</button>`).join('');
  $('#sort').innerHTML=select('sort','最新发布',[['score','高分优先'],['deadline','截止日优先'],['found','最新收录']]);
  $('#unread').setAttribute('aria-pressed',filters.unread);
  $('.actions [data-reset]').hidden=!Object.values(filters).some(Boolean);
  const names=unique([...base.map(src),filters.source].filter(Boolean)).sort((a,b)=>a.localeCompare(b,'zh'));
  const hospitals=names.filter(n=>/北大口腔|武大口腔|同济口腔|华西口腔|上海九院/.test(n));
  $('#filter-panel').innerHTML=`<div class="filters">${select('source','所有来源',names)}
    ${route==='picks'?'':select('rank','重要程度',[['重点','重点 ≥ 80'],['关注','关注 60–79'],['参考','参考 < 60'],['60+','60 分以上（含）']])}
    ${select('days','全部时间',[['1','今天'],['7','近 7 天'],['30','近 30 天'],['90','近 90 天'],['unknown','日期未标']])}
    ${select('tag','全部标签',tags)}</div>
    ${hospitals.length?`<div class="quick"><strong>重点医院</strong>${hospitals.map(n=>`<button data-org="${esc(n)}" aria-pressed="${filters.source===n}">${esc(n)}</button>`).join('')}</div>`:''}
    ${route==='home'?`<div class="quick compact"><strong>专题追踪</strong>${topics.map(([name])=>`<button data-focus="${name}" aria-pressed="${filters.topic===name}">${name}</button>`).join('')}</div>`:''}
    <button class="apply" data-filters>收起筛选 ${icon('up')}</button>`;
  const chips=[];
  for(const key of ['category','stage','source','channel','rank','days','tag','topic','q']){
    if(!filters[key])continue;
    const label=key==='channel'?store.sources[filters.channel].column:$(`[data-field="${key}"]`)?.selectedOptions[0]?.text||filters[key];
    chips.push(`<button class="chip" data-clear="${key}"><span>${esc(label)}</span>${icon('close')}</button>`);
  }
  $('#applied').innerHTML=chips.join('');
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
    if(!inPage(x) || route==='bid'&&!matchStage(x) || f.unread&&read.has(x.id)) return false;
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
  if(f.sort==='deadline') {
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
  const source=store.sources[x.source];
  return `<li class="slot"><span class="category">${x.category}</span>
    <article data-id="${x.id}" class="${read.has(x.id)?'read':''}"><div class="line">
    <span class="publisher">${esc(source.name)}<span class="column"> · ${esc(source.column)}</span><span class="mobile-cat"> · ${x.category}</span></span>
    ${filters.sort?`<time>${dateLabel(x.date)}</time>`:''}
    ${rank==='重点'?'<span class="pick">重点</span>':''}
    <span class="rating" data-grade="${rank}" title="${rank} · AI 评分 ${x.score}/100" aria-label="${rank}，AI 评分 ${x.score} 分"><span>AI 评分</span><b>${x.score}</b></span>${mark(x)}</div>
    <h3><a ${openItem(x)} class="headline">${summary(x)}</a></h3><p>${esc(x.brief)}</p>
    ${t?`<div class="bidrow">${stageLabel(x)}${t.budget?'<span>预算 / 限价 '+esc(t.budget)+'</span>':''}${t.amount?'<span>成交 '+esc(t.amount)+'</span>':''}
    ${t.until?`<span>${esc(t.kind)}截止 ${t.until}</span>`:''}</div>`:''}
    <div class="tags">${x.tags.map(t=>`<button data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}${external(x.url,'原文')}</div></article></li>`;
}
function groupKey(x) {
  if(filters.sort==='score')return level(x.score);
  if(filters.sort==='found')return x.first;
  if(filters.sort==='deadline')return active(x)?'进行中':statusOf(x)==='未开始'?'未开始':'其他动态';
  return x.date||'日期未标';
}
function groupHeader(key,count) {
  const dated=/^\d{4}-\d{2}-\d{2}$/.test(key);
  const weekday=dated?'星期'+'日一二三四五六'[new Date(key).getUTCDay()]:'';
  const name=dated?dateLabel(key)+(filters.sort==='found'?'收录':''):key;
  return `<h2><button data-fold="${esc(key)}" aria-expanded="${!folded.has(key)}"><strong>${esc(name)}</strong>${icon('down')}
    <span>${weekday}${weekday?' · ':''}${count} 条</span></button></h2>`;
}
function renderFeed() {
  const rows=selected();
  const tip = filters.stage==='可跟进'?'报名、领标或征集期限内，资格以原文为准':
              filters.stage==='临近截止'?'含仅剩响应期的项目，请核实资格':
              route==='saved'?'收藏仅保存在当前浏览器':route==='picks'?'AI 评分 ≥ 80 分':'';
  const recent=shift(6);
  const overview=route==='home'&&!Object.values(filters).some(Boolean)?
      `近 7 天 ${rows.filter(x=>x.date>=recent).length} 条，其中重点 ${rows.filter(x=>x.date>=recent&&level(x.score)==='重点').length} 条`:'';
  $('#count').innerHTML=`共 ${rows.length} 条${tip||overview?`<span> · ${tip||overview}</span>`:''}`;
  $('#tip').textContent=tip;
  const groups=new Map();
  for(const row of rows) {
    const key=groupKey(row);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  let html='',shown=0,remaining=0;
  for(const [key,group] of groups) {
    if(shown===limit){remaining+=group.length;continue}
    const closed=folded.has(key);
    const visible=closed?[]:group.slice(0,limit-shown);
    if(!closed)remaining+=group.length-visible.length;
    html+=`<section class="day">${groupHeader(key,group.length)}<ol>${visible.map(card).join('')}</ol></section>`;
    shown+=visible.length;
  }
  const emptySaved=route==='saved'&&!items.some(inPage);
  $('#feed').innerHTML=html||`<div class="empty"><h3>${emptySaved?'收藏感兴趣的动态，稍后再看':'没有符合条件的动态'}</h3><button data-reset>${emptySaved?'浏览行业动态':'清除筛选'}</button></div>`;
  $('#more').hidden=!remaining;
  $('#more').textContent=`继续加载 · 还有 ${remaining} 条`;
}
function sources() {
  $('#sources').innerHTML=`<p>${timeText(store.updated)} 更新，${store.pending} 条待评。每天 05:00（北京时间）启动采集和评分。部分栏目仅提供列表摘要或标题。数字为当前收录数。</p>
  <div class="sourcegrid">${Object.entries(store.sources).map(([key,s])=>`<section class="panel"><div class="line"><h2>${esc(s.name)}</h2>
  <span class="${s.status==='正常'?'good':'warn'}">${s.status}</span></div>
  ${external(s.url,s.column)}<p>最近可用：${timeText(s.last)}</p>${s.status==='部分'?`<p>${key==='ccgp'?'关键词检索受限，补查中央与地方公告栏。':'部分详情未取到，参考原文。'}</p>`:''}<button data-channel="${key}">${items.filter(x=>x.source===key).length} 条 · 查看该栏目 ${icon('next')}</button></section>`).join('')}</div>`;
}
function render() {
  const index=route==='sources';
  $('#sources').hidden=!index;
  $('#board').hidden=index;
  header();
  if(index)sources();
  else {renderTools(); renderFeed();}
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
  <p>主题、收藏与已读记录保存在当前浏览器，清除网站数据后会丢失。原文权利归发布者。制作：段小段。</p>`);
}
function markRead(id) {
  if(read.has(id))return;
  read.add(id);
  document.querySelector(`article[data-id="${id}"]`)?.classList.add('read');
  try {localStorage.setItem('dental-radar.read',JSON.stringify([...read]))}
  catch {notice('浏览器禁止保存，已读记录仅本次有效')}
}
function detail(x) {
  if(!x){modal('<h2 id="detail-title">这条动态已不在当前索引中</h2>');return}
  markRead(x.id);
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
function refresh() {
  limit=20;
  folded.clear();
  render();window.scrollTo(0,0);
}
function reset(target='home',patch={}) {
  if(dialog.open)dialog.close();
  route=target;
  filters={...newFilters(),...patch};
  search.value=filters.q;
  toggleFilters(false);
  toggleSearch(false);
  history.replaceState(null,'','#'+route);
  refresh();
}
function navigate() {
  const [part,id]=location.hash.slice(1).split('/');
  if(part==='item')return detail(byID.get(id));
  if(part==='about')return about();
  reset(Object.hasOwn(pages,part)?part:'home');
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
  if(route==='saved')render();
  else $('#saved-count').textContent=items.filter(x=>saved.has(x.id)).length||'';
  notice(exists?'已取消收藏':'已加入我的收藏');
}
function setFilter(key,value) {
  if(key==='source')filters.channel='';
  if(key==='stage'){
    if(value==='临近截止')filters.sort='deadline';
    else if(filters.stage==='临近截止'&&filters.sort==='deadline')filters.sort='';
  }
  if(key==='q')search.value=value;
  filters[key]=value;
  refresh();
}
function listen() {
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dismiss()});
  dialog.addEventListener('close',()=>{if(filters.unread)renderFeed()});
  window.addEventListener('hashchange',()=>{
    if(dialog.open && location.hash==='#'+route){dialog.close();return}
    navigate();
  });
  window.addEventListener('scroll',()=>{$('#to-top').hidden=window.scrollY<480},{passive:true});
  document.addEventListener('keydown',e=>{
    if($('dialog[open]')||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
    if(e.key==='/'&&!e.target.matches('input,select,textarea')){
      e.preventDefault();
      if(route==='sources')reset();
      window.scrollTo(0,0);toggleSearch(true);
    } else if(e.key==='Escape'&&e.target===search&&!search.value){
      search.blur();toggleSearch(false);
    } else if(e.key==='Escape')toggleFilters(false);
  });
  document.addEventListener('click',async e=>{
    if(e.target.closest('.skip')){
      e.preventDefault();$('#main').focus();window.scrollTo(0,0);return;
    }
    const original=e.target.closest('article .external');
    if(original)markRead(original.closest('article').dataset.id);
    const btn=e.target.closest('button,nav a,.brand,#edition a,a[href="#about"]');
    if(!btn)return;
    if(btn.tagName==='A'&&(e.ctrlKey||e.shiftKey||e.metaKey||e.altKey))return;
    const d=btn.dataset;
    if(btn.matches('nav a,.brand,#edition a')){e.preventDefault();reset(btn.hash.slice(1));}
    else if(btn.id==='about'||btn.hash==='#about'){e.preventDefault();history.pushState(null,'','#about');about()}
    else if(btn.id==='to-top')window.scrollTo(0,0);
    else if(btn.id==='unread')setFilter('unread',!filters.unread);
    else if('route' in d)reset(d.route);
    else if('filters' in d){
      toggleFilters(!$('#board').classList.contains('filter-open'));
      window.scrollTo(0,0);
    }
    else if(btn.id==='find'){
      window.scrollTo(0,0);toggleSearch(!$('#board').classList.contains('search-open'));
    }
    else if('fold' in d){
      const sticky=btn.closest('.day').getBoundingClientRect().top<btn.getBoundingClientRect().top;
      folded.has(d.fold)?folded.delete(d.fold):folded.add(d.fold);
      renderFeed();
      const next=$(`[data-fold="${d.fold}"]`);
      if(sticky)next.closest('.day').scrollIntoView();
      next.focus({preventScroll:true});
    }
    else if('close' in d)dismiss();
    else if('copy' in d){
      try{await navigator.clipboard.writeText(location.href);btn.textContent='已复制'}
      catch{btn.textContent='请复制地址栏链接'}
    }
    else if('save' in d)saveItem(d.save);
    else if('clear' in d)setFilter(d.clear,'');
    else if('tab' in d)setFilter(route==='bid'?'stage':'category',d.tab);
    else if('focus' in d)reset('home',{topic:d.focus===filters.topic?'':d.focus});
    else if('stage' in d)reset('bid',{stage:d.stage,sort:'deadline'});
    else if('channel' in d)reset('home',{source:store.sources[d.channel].name,channel:d.channel});
    else if('org' in d)setFilter('source',filters.source===d.org?'':d.org);
    else if('tag' in d){
      if(dialog.open)dismiss();
      setFilter('tag',d.tag);
    }
    else if('reset' in d)reset(route==='saved'&&!items.some(inPage)?'home':route);
    else if(btn.id==='more'){limit+=20;renderFeed()}
  });
  document.addEventListener('change',e=>{
    const k=e.target.dataset.field;
    if(k)setFilter(k,e.target.value);
  });
  search.addEventListener('input',()=>{
    filters.q=search.value.trim();refresh();
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && !dialog.open)render();
  });
  setInterval(()=>{if(!document.hidden && !$('dialog[open]')){header();if(route!=='sources')renderFeed()}},60000);
}
async function boot() {
  const res=await fetch('./data.json',{cache:'no-cache'});
  if(!res.ok)throw Error('HTTP '+res.status);
  store=await res.json();items=store.items;
  byID=new Map(items.map(x=>[x.id,x]));
  try{saved=new Set(JSON.parse(localStorage.getItem('dental-radar.saved')||'[]'))}
  catch{notice('本地收藏暂不可读')}
  try{read=new Set(JSON.parse(localStorage.getItem('dental-radar.read')||'[]').filter(id=>byID.has(id)))}
  catch{notice('本地已读记录暂不可读')}
  $('#topics').innerHTML=topics.map(([name,i])=>`<button data-focus="${name}">${icon(i)}${name}</button>`).join('');
  listen();
  if(/^#(item\/|about)/.test(location.hash))render();
  navigate();
}
boot().catch(e=>{$('#feed').innerHTML='<p class="empty">本期数据读取失败，请刷新重试或查看 RSS。</p>';console.error(e)});
