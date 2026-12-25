const assert=require('node:assert/strict');
const {clock,statusOf,level}=require('../docs/status.js');
assert.equal(clock(Date.parse('2026-12-31T16:00:00Z')),'2027-01-01 00:00');
assert.deepEqual([59,60,79,80].map(level),['参考','关注','关注','重点']);
const t={stage:'采购',kind:'领标',start:'2026-12-25',until:'2027-01-04 17:00'};
for(const [date,state] of [['2026-12-24 21:43','未开始'],['2027-01-04 16:59','领标期'],['2027-01-04 17:00','已截止']])
  assert.equal(statusOf({tender:t},date),state);
const at='2026-12-26 11:30';
assert.equal(statusOf({tender:{...t,kind:'响应'}},at),'响应期');
assert.equal(statusOf({tender:{...t,stage:'单一来源'}},at),'单一来源');
assert.equal(statusOf({tender:t,next:'res'},at),'已有后续');
assert.equal(statusOf({tender:{stage:'调研'}},at),'期限待核');
assert.equal(statusOf({tender:{...t,until:'2026-12-26'}},at),'今日截止');
