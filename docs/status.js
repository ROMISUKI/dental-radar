// Use Shanghai civil time even when the reader lives abroad.
function clock(ms = Date.now()) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
}

function statusOf(item, at = clock()) {
  const p = item.tender;
  if (!p) return '';
  if (item.next) return '已有后续';
  if (!['采购','调研','征集'].includes(p.stage)) return p.stage;
  if (!p.until) return '期限待核';
  const today = at.slice(0,10);
  if (p.until.slice(0,10)<today || (p.until.length>10 && p.until<=at)) return '已截止';
  if (p.start && p.start>today) return '未开始';
  if (p.until === today) return '今日截止';
  if (p.kind==='响应') return '响应期';
  if (p.stage!=='采购' || p.kind==='调研反馈') return '征集中';
  return p.kind==='领标' ? '领标期' : '报名期';
}

function level(score) {
  return score>=80 ? '重点' : score>=60 ? '关注' : '参考';
}
if (typeof module!=='undefined') module.exports={clock,statusOf,level};
