import assert from 'node:assert/strict';import {checkPeriod,verifyCoverage} from '../assets/audit/horizon.mjs';import {prepare,parseCSV,autoColumns,inspect,suggest} from '../assets/audit/engine.mjs';import {synthetic} from '../assets/audit/sample.mjs';
assert.throws(()=>checkPeriod('2026-09-01','2026-12-01'),/minimum of six/);
const period=checkPeriod('2026-06-01','2026-12-01');
function prep(channel,csv){const parsed=parseCSV(csv),columns=autoColumns(parsed.headers);return prepare({channel,parsed,columns,mapping:Object.fromEntries(inspect(parsed,columns).map(x=>[x,suggest(channel,x)]))})}
verifyCoverage(Object.entries(synthetic()).map(([ch,csv])=>prep(ch,csv)),period);
assert.throws(()=>verifyCoverage([prep('call','contact_id,date,outcome\nP1,2026-11-01,connected\nP2,2026-12-01,no answer')],period),/six months/);
assert.throws(()=>verifyCoverage([prep('email','contact_id,date,outcome\nP1,not-a-date,bounce')],period),/valid, unambiguous date/);
console.log('PASS: minimum calendar period, full sample period, insufficient actual coverage, missing dates');
