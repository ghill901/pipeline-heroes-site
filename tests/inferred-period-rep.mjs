import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCSV,autoColumns,prepare,inspect,suggest,analyse,parseActivityDate} from '../assets/audit/engine.mjs';
import {inferPeriod,verifyCoverage,checkPeriod} from '../assets/audit/horizon.mjs';
import {synthetic} from '../assets/audit/sample.mjs';
import {renderReport} from '../assets/audit/report.mjs';
function source(channel,csv){const parsed=parseCSV(csv),columns=autoColumns(parsed.headers);return {channel,parsed,columns,mapping:Object.fromEntries(inspect(parsed,columns).map(x=>[x,suggest(channel,x)])),exclude:[]};}
function audit(s){const p=inferPeriod(s.map(prepare));verifyCoverage(s.map(prepare),p);return {period:p,result:analyse(s,{weeks:p.weeks,costConfirmed:false,comparable:false})}}
assert.equal(checkPeriod('2025-12-19','2026-06-18').start,'2025-12-19');
assert.throws(()=>checkPeriod('2025-12-19','2026-06-17'),/six calendar months/);
assert(Number.isNaN(parseActivityDate('3/4/2026')));
assert.equal(parseActivityDate('3/4/2026','mdy'),Date.UTC(2026,2,4));
assert.equal(parseActivityDate('3/4/2026','dmy'),Date.UTC(2026,3,3));
assert(Number.isNaN(parseActivityDate('2026-02-31')));
const {period,result}=audit(Object.entries(synthetic()).map(([ch,csv])=>source(ch,csv)));
assert.equal(period.start,'2026-06-01');assert.equal(period.end,'2026-12-01');assert.equal(result.repBehaviour.length,15);assert.equal(result.repCoverage,1);assert.equal(result.repBehaviour.reduce((a,x)=>a+x.calls,0),12000);
assert(renderReport(result,{periodStart:period.start,periodEnd:period.end,weeks:period.weeks},{sample:true,booking:'https://example.invalid'}).includes('Management exposure'));
const file=process.argv[2];if(file){let fixture=source('call',readFileSync(file,'utf8'));const {period:p,result:r}=audit([fixture]);assert.equal(p.start,'2025-12-19');assert.equal(p.end,'2026-06-18');assert.equal(r.call.total,9508);assert.equal(r.call.contacts,3031);assert.equal(r.repBehaviour.length,0);console.log('PASS: private Nooks CSV date inference, 9508 rows, no rep IDs; do not infer seller performance.');}
console.log('PASS: inclusive six-month coverage, date format ambiguity, sample period inference, anonymous rep output and readout decision framing.');
