// Aggregate only. Never include raw contacts, reps, caller IDs or free text.
export function readoutEvidence(report){
 const r=report.reach, c=report.callerProfile, b=report.bookingPerformance?.call;
 return {
  callAllocation:report.cost.callAllocation??null,
  caller:c?.measured>0&&c.coverage>=.8?{dials:c.total,weakDials:c.weakDials,measured:c.measured}:null,
  persistence:r?.available&&r.classifiedShare>=.8?{prospects:r.prospects,reached:r.reached,early:r.early,aged:r.aged,agedDials:r.agedDials,dials:report.call.native?.dials??report.call.total}:null,
  bookings:b?.usable&&b.classifiedShare>=.8&&!b.smallSample?{booked:b.booked,topBooked:b.topBooked,topCount:b.topCount,observed:b.observed,zeroReps:b.zeroReps,zeroAttempts:b.zeroAttempts,attempts:b.attempts}:null
 };
}
const int=(x,max=100000)=>Number.isInteger(x)&&x>=0&&x<=max;
const money=x=>Number.isFinite(x)&&x>=0&&x<=30000000;
export function validateReadout(raw,s){
 if(raw==null)return null;
 const a=raw.callAllocation;if(!(a===null||money(a)&&s.labour!==null&&a<=s.labour+.01))throw Error('Invalid readout allocation');
 const out={callAllocation:a,caller:null,persistence:null,bookings:null};
 const c=raw.caller;
 if(c!=null){if(![c.dials,c.weakDials,c.measured].every(x=>int(x))||c.dials>s.calls||c.weakDials>c.dials||c.measured*30>c.dials)throw Error('Invalid caller evidence');out.caller={dials:c.dials,weakDials:c.weakDials,measured:c.measured};}
 const r=raw.persistence;
 if(r!=null){if(![r.prospects,r.reached,r.early,r.dials].every(x=>int(x))||r.dials>s.calls||r.prospects>r.dials||r.reached>r.prospects||r.early>r.prospects-r.reached||!(r.aged===null&&r.agedDials===null||int(r.aged)&&int(r.agedDials)&&r.aged<=r.early&&r.agedDials>=r.aged&&r.agedDials<=2*r.aged&&r.agedDials<=r.dials))throw Error('Invalid persistence evidence');out.persistence={prospects:r.prospects,reached:r.reached,early:r.early,aged:r.aged,agedDials:r.agedDials,dials:r.dials};}
 const b=raw.bookings;
 if(b!=null){if(![b.booked,b.topBooked,b.topCount,b.observed,b.zeroReps,b.zeroAttempts,b.attempts].every(x=>int(x))||b.booked>s.calls||b.attempts>s.calls||b.topBooked>b.booked||b.topCount!==Math.ceil(b.observed*.2)||b.observed>s.calls||b.zeroReps>=b.observed||b.zeroAttempts>b.attempts)throw Error('Invalid booking evidence');out.bookings={booked:b.booked,topBooked:b.topBooked,topCount:b.topCount,observed:b.observed,zeroReps:b.zeroReps,zeroAttempts:b.zeroAttempts,attempts:b.attempts};}
 return out;
}
const fmt=(n,c)=> (c==='USD'?'$':'£')+Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',');
const pct=(n,d)=>Math.round(n*100/d)+'%';
export function selectReadout(summary){
 const r=summary?.readout;if(!r)return null;
 const candidates=[],a=r.callAllocation,c=r.caller,p=r.persistence,b=r.bookings;
 const add=(kind,amount,description,question)=>{if(Number.isFinite(amount)&&amount>=1)candidates.push({kind,amount,headline:fmt(amount,summary.currency),description,question})};
 if(a!==null&&c?.dials>=100&&c.measured>0&&c.weakDials>0)add('caller',a*c.weakDials/c.dials,'of estimated calling staff cost was allocated to numbers recording below 2% answers or connects during the audit period.','Why keep paying for calls through numbers that rarely connect?');
 if(a!==null&&p?.dials>=100&&p.prospects>=30&&p.agedDials>0)add('persistence',a*p.agedDials/p.dials,'of estimated calling staff cost was allocated to unreached contacts tried once or twice, with no further recorded call for at least 14 days.','Are you paying to start conversations without giving them a fair chance?');
 if(a!==null&&b?.booked>=30&&b.attempts>=100&&b.zeroAttempts>0)add('meetings',a*b.zeroAttempts/b.attempts,'of estimated calling staff cost was allocated to sellers with no recorded meeting bookings in the audit period.','Is the issue seller execution, market access or the way the system allocates work?');
 candidates.sort((x,y)=>y.amount-x.amount||x.kind.localeCompare(y.kind));
 if(candidates.length)return candidates[0];
 if(p?.prospects>=30&&p.reached<p.prospects)return {kind:'reach',amount:null,headline:pct(p.prospects-p.reached,p.prospects),description:'of worked prospects were not recorded as reached during the audit period.',question:'How much of the market has your team actually tested?'};
 if(b?.booked>=30&&b.observed>=2&&b.topBooked/b.booked>b.topCount/b.observed)return {kind:'concentration',amount:null,headline:pct(b.topBooked,b.booked),description:'of recorded meeting bookings came from '+b.topCount+' of '+b.observed+' sellers.',question:'What happens if your strongest producers leave?'};
 return null;
}
