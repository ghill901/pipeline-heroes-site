export const VERSION='ph-audit-0.1.0';
export const OUTCOMES={
 call:['no answer','voicemail','invalid number','connected wrong person','connected','meaningful conversation','meeting booked','unknown'],
 email:['delivered no reply','bounce','automatic reply','negative reply','neutral reply','positive reply','opt out','meeting booked','unknown'],
 meeting:['booked','held','no show','cancelled','unknown']
};
const norms=s=>String(s??'').trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
const alias={call:{'no answer':'no answer','no reply':'no answer','no response':'no answer','voicemail':'voicemail','left voicemail':'voicemail','invalid number':'invalid number','wrong number':'invalid number','wrong person':'connected wrong person','connected wrong person':'connected wrong person','connected':'connected','answered':'connected','meaningful conversation':'meaningful conversation','conversation':'meaningful conversation','meeting booked':'meeting booked','booked meeting':'meeting booked','meeting set':'meeting booked'},email:{'delivered no reply':'delivered no reply','sent':'delivered no reply','no reply':'delivered no reply','bounced':'bounce','bounce':'bounce','hard bounce':'bounce','soft bounce':'bounce','automatic reply':'automatic reply','out of office':'automatic reply','ooo':'automatic reply','negative reply':'negative reply','neutral reply':'neutral reply','positive reply':'positive reply','opt out':'opt out','unsubscribe':'opt out','meeting booked':'meeting booked'},meeting:{'booked':'booked','held':'held','done':'held','no show':'no show','cancelled':'cancelled','canceled':'cancelled'}};
export function suggest(channel,status){return alias[channel]?.[norms(status)]||'unknown'}
export function parseCSV(text){
 if(typeof text!=='string'||text.length>12_000_000)throw Error('File exceeds 12 MB. Please export a smaller period.');
 text=text.replace(/^\uFEFF/,'');const delim=(text.split(/\r?\n/)[0].split(';').length>text.split(/\r?\n/)[0].split(',').length)?';':',';
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else if(quoted||field==='')quoted=!quoted;else field+=c;}else if(!quoted&&c===delim){row.push(field);field='';}else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field='';}else field+=c;}
 if(quoted)throw Error('Unclosed quoted field. Export the file again as CSV.');
 row.push(field);if(row.some(x=>x.trim()))rows.push(row);
 if(rows.length<2)throw Error('A header and at least one data row are required.');
 const headers=rows.shift().map(s=>s.trim());if(headers.some(x=>!x)||new Set(headers).size!==headers.length)throw Error('Column headers must be present and unique.');
 if(rows.length>100000)throw Error('Limit: 100,000 activity rows per file.');
 if(rows.some(r=>r.length!==headers.length))throw Error('CSV has inconsistent column counts. Check delimiters or quoted text.');
 return {headers,rows};
}
const keys={outcome:['outcome','disposition','status','reply label','reply classification','call outcome','call disposition','disposition / sentiment','call result','result','mailing status','email status','meeting status'],contact:['contact id','prospect id','prospect identifier','lead id','lead id (18)','person id','contact key','prospect crm id','recipient id','person crm id','contact email','email address','contact'],date:['date','sent date','call date','activity date','date booked','result date','called at utc','called at','call time','call timestamp','sent at','created date','timestamp','created at'],sequence:['sequence','sequence name','list name','campaign','campaign name'],method:['method','dialing method','dialling method','dial mode','call type'],mailbox:['mailbox','sender address','sending domain','sender domain'],rep:['rep','rep id','rep name','owner','seller','user name','user id','caller name','agent','agent id','agent name'],caller:['caller id','caller number','from number','outbound number','rep phone','rep number','from phone','caller id number'],nativeDial:['counted as a dial','counted as dial','is dial'],nativeConnect:['led to a connect','led to connect','native connect','is connected']};
export function autoColumns(headers){return Object.fromEntries(Object.entries(keys).map(([k,ids])=>[k,headers.find(h=>ids.includes(norms(h)))||'']))}
export function inspect(parsed,columns){const ix=parsed.headers.indexOf(columns.outcome);return ix<0?[]:[...new Set(parsed.rows.map(r=>r[ix].trim()||'(blank)'))].sort()}
function val(row,headers,key){const i=headers.indexOf(key);return i<0?'':row[i].trim()}
const bool=s=>/^(true|yes|1)$/i.test(s)?true:/^(false|no|0)$/i.test(s)?false:null;
function fmt(n){return n.toLocaleString('en-GB')}
const rate=(n,d)=>d?n/d:null;
const unique=arr=>new Set(arr.filter(Boolean)).size;
export function parseActivityDate(value,format='auto'){
 const s=String(value??'').trim();let m=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
 if(m){const iso=m.slice(1,4).join('-'),t=Date.parse(iso);return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===iso?t:NaN;}
 m=s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:$|[T\s,])/);if(!m)return NaN;
 let a=+m[1],b=+m[2],year=+m[3];if(format==='auto'){if(a>12&&b<=12)format='dmy';else if(b>12&&a<=12)format='mdy';else if(a===b)format='mdy';else return NaN;}
 const month=format==='mdy'?a:b,day=format==='mdy'?b:a;const t=Date.UTC(year,month-1,day),d=new Date(t);return d.getUTCFullYear()===year&&d.getUTCMonth()===month-1&&d.getUTCDate()===day?t:NaN;
}
export function detectDateFormat(source){
 const i=source.parsed.headers.indexOf(source.columns.date);let mdy=0,dmy=0;if(i<0)return 'auto';
 for(const r of source.parsed.rows){const m=String(r[i]??'').match(/^(\d{1,2})[/-](\d{1,2})[/-]\d{4}(?:$|[T\s,])/);if(m){if(+m[1]>12&&+m[2]<=12)dmy++;if(+m[2]>12&&+m[1]<=12)mdy++;}}
 return mdy&&!dmy?'mdy':dmy&&!mdy?'dmy':'auto';
}
export function prepare(source){
 const {channel,parsed,columns,mapping={},exclude=[]}=source;if(!OUTCOMES[channel])throw Error('Unsupported channel.');
 if(!columns.outcome||!parsed.headers.includes(columns.outcome))throw Error('Choose an outcome column for '+channel+'.');
 const rows=[];let excluded=0,missingContact=0,missingDate=0;const dateFormat=source.dateFormat&&source.dateFormat!=='auto'?source.dateFormat:detectDateFormat(source);
 for(const raw of parsed.rows){const seq=val(raw,parsed.headers,columns.sequence);if(exclude.includes(seq)){excluded++;continue;}
 const result=val(raw,parsed.headers,columns.outcome)||'(blank)';const outcome=mapping[result]||'unknown';if(!OUTCOMES[channel].includes(outcome))throw Error('Invalid outcome mapping.');
 const contact=val(raw,parsed.headers,columns.contact).toLowerCase();const date=val(raw,parsed.headers,columns.date);const time=parseActivityDate(date,dateFormat);
 if(!contact)missingContact++;if(!Number.isFinite(time))missingDate++;
 rows.push({channel,outcome,contact,time,sequence:seq,method:val(raw,parsed.headers,columns.method),mailbox:val(raw,parsed.headers,columns.mailbox),rep:val(raw,parsed.headers,columns.rep),caller:val(raw,parsed.headers,columns.caller),nativeDial:bool(val(raw,parsed.headers,columns.nativeDial)),nativeConnect:bool(val(raw,parsed.headers,columns.nativeConnect))});}
 return {channel,rows,excluded,missingContact,missingDate,rawCount:parsed.rows.length};
}
const callAnswer=new Set(['connected wrong person','connected','meaningful conversation','meeting booked']);
const humanReply=new Set(['negative reply','neutral reply','positive reply','meeting booked']);
function group(rows,field){const g=Object.create(null);for(const x of rows){let k=x[field];if(!k)continue;g[k]??=[];g[k].push(x);}return Object.values(g)}
function summary(rows,ch){
 const counts=Object.fromEntries(OUTCOMES[ch].map(x=>[x,0]));for(const row of rows)counts[row.outcome]++;
 const total=rows.length,known=total-counts.unknown;
 return {total,known,counts,coverage:rate(known,total),contacts:unique(rows.map(r=>r.contact)),contactCoverage:rate(rows.filter(r=>r.contact).length,total)};
}
export function analyse(sources,inputs){
 const s=sources.map(prepare),all=s.flatMap(x=>x.rows);if(!all.length)throw Error('No activity remains after exclusions.');
 const c=all.filter(r=>r.channel==='call'),e=all.filter(r=>r.channel==='email'),m=all.filter(r=>r.channel==='meeting');
 if(!c.length&&!e.length)throw Error('Add at least one call or email export.');
 const call=summary(c,'call'),email=summary(e,'email'),meet=summary(m,'meeting');
 const answered=c.filter(r=>callAnswer.has(r.outcome)),wrong=c.filter(r=>r.outcome==='connected wrong person'),conv=c.filter(r=>r.outcome==='meaningful conversation'||r.outcome==='meeting booked');
 const replies=e.filter(r=>humanReply.has(r.outcome)),positives=e.filter(r=>r.outcome==='positive reply'||r.outcome==='meeting booked'),bounces=email.counts.bounce;
 const reached=unique(answered.map(r=>r.contact)),contactBases=call.contactCoverage===1&&email.contactCoverage===1;
 const cost=inputs.costConfirmed&&[inputs.reps,inputs.annualCost,inputs.outboundHours,inputs.workingHours,inputs.weeks].every(x=>Number.isFinite(x)&&x>0)&&inputs.outboundHours<=inputs.workingHours?inputs.reps*inputs.annualCost*(inputs.outboundHours/inputs.workingHours)*(inputs.weeks/52):null;
 const currency=inputs.currency==='USD'?'USD':'GBP';
 const callShare=c.length&&!e.length?1:c.length&&e.length&&Number.isFinite(inputs.callShare)&&inputs.callShare>=0&&inputs.callShare<=1?inputs.callShare:null;
 const callAllocation=cost!==null&&callShare!==null?cost*callShare:null;
 const findings=[];const caveats=[];
 const nativeStats=rows=>{const complete=rows.length&&rows.every(x=>x.nativeDial!==null&&(x.nativeDial===false||x.nativeConnect!==null));if(!complete)return null;const d=rows.filter(x=>x.nativeDial===true);const connected=d.filter(x=>x.nativeConnect===true);return {dials:d.length,connects:connected.length,rate:rate(connected.length,d.length),contacts:d.every(x=>x.contact)?unique(d.map(x=>x.contact)):null,reached:d.every(x=>x.contact)?unique(connected.map(x=>x.contact)):null}};
 const nativeCall=nativeStats(c);
 const dialRows=nativeCall?c.filter(x=>x.nativeDial===true):c;
 const callerRows=dialRows.filter(x=>x.caller),callerGroups=group(callerRows,'caller');
 const callerStats=callerGroups.map(rows=>{const native=nativeCall?nativeStats(rows):null;const known=rows.filter(x=>x.outcome!=='unknown');return {calls:rows.length,measurement:native?native.dials:known.length,outcomes:native?native.connects:rows.filter(x=>callAnswer.has(x.outcome)).length};});
 const measured=callerStats.filter(x=>x.measurement>=30),weak=measured.filter(x=>x.outcomes/x.measurement<.02);
 const callerProfile=callerGroups.length?{ids:callerGroups.length,coverage:rate(callerRows.length,dialRows.length),measured:measured.length,weak:weak.length,weakDials:weak.reduce((n,x)=>n+x.calls,0),weakShare:rate(weak.reduce((n,x)=>n+x.calls,0),dialRows.length),zero:measured.filter(x=>x.outcomes===0).length,native:!!nativeCall,threshold:.02,min:30,total:dialRows.length}:null;
 const accessRate=nativeCall?nativeCall.rate:rate(answered.length,call.known);
 const target=.04;
 const exposure=callAllocation===null?null:{
  caller:callerProfile&&callerProfile.measured>0?callAllocation*callerProfile.weakShare:null,
  equivalent:accessRate!==null&&(nativeCall?nativeCall.dials>=100:call.known>=100&&call.coverage>=.8)?callAllocation*Math.max(0,1-accessRate/target):null,
  target,accessRate,
  annualCaller:callerProfile&&callerProfile.measured>0?callAllocation*callerProfile.weakShare*52/inputs.weeks:null
 };
 // Booking outcomes remain channel-specific: call/email labels are not verified meetings.
 function bookingProfile(rows,channel,allocation){
  if(!rows.length)return null;
  const known=rows.filter(x=>x.outcome!=='unknown'),bookings=rows.filter(x=>x.outcome==='meeting booked');
  const counted=channel==='call'&&nativeCall?rows.filter(x=>x.nativeDial===true):rows;
  const countedSet=new Set(counted);
  const countedBookings=bookings.filter(x=>countedSet.has(x));
  const keyed=rows.filter(x=>x.rep),byRep=group(rows,'rep'),keyedBookings=bookings.filter(x=>x.rep);
  const counts=byRep.map((rs,j)=>{const b=rs.filter(x=>x.outcome==='meeting booked');return {label:'Rep '+String(j+1).padStart(2,'0'),attempts:rs.filter(x=>countedSet.has(x)).length,booked:b.length,classified:rs.filter(x=>x.outcome!=='unknown').length,events:rs.length};}).sort((a,b)=>b.booked-a.booked||b.attempts-a.attempts);
  const observed=counts.length,topCount=Math.ceil(observed*.2),top=counts.slice(0,topCount),rest=counts.filter(x=>x.booked===0);
  // No assertion of zero output where booking attribution, roster or classification is incomplete.
  const complete=keyed.length===rows.length&&keyedBookings.length===bookings.length;
  const usable=complete&&observed>=2&&bookings.length>0;
  const zeroAttempts=rest.reduce((n,x)=>n+x.attempts,0),zeroShare=rate(zeroAttempts,counted.length);
  const topBooked=top.reduce((n,x)=>n+x.booked,0),topAttempts=top.reduce((n,x)=>n+x.attempts,0);
  return {channel,booked:bookings.length,countedBooked:countedBookings.length,attempts:counted.length,uniqueBooked:bookings.every(x=>x.contact)?unique(bookings.map(x=>x.contact)):null,classifiedShare:rate(known.length,rows.length),repCoverage:rate(keyed.length,rows.length),observed,topCount,topBooked:usable?topBooked:null,topShare:usable?rate(topBooked,bookings.length):null,topAttemptShare:usable?rate(topAttempts,counted.length):null,zeroReps:complete?rest.length:null,zeroAttempts:complete?zeroAttempts:null,zeroShare:complete?zeroShare:null,zeroExposure:complete&&allocation!==null&&known.length/rows.length>=.8&&bookings.length>0?allocation*zeroShare:null,costPerBooking:allocation!==null&&bookings.length>0?allocation/bookings.length:null,per1000:counted.length?1000*countedBookings.length/counted.length:null,accessConversion:channel==='call'&&nativeCall&&nativeCall.connects>0&&countedBookings.every(x=>x.nativeConnect===true)?rate(countedBookings.length,nativeCall.connects):null,counts:complete?counts:[],usable,smallSample:bookings.length<30,allocation};
 }
 const callBooking=bookingProfile(c,'call',callAllocation);
 const emailAllocation=cost===null?null:!c.length?cost:callShare===null?null:cost*(1-callShare);
 const emailBooking=bookingProfile(e,'email',emailAllocation);
 // Optional meeting export provides status evidence, not an inferred attendance rate from call dispositions.
 const meetingOutcomes=m.length?{total:m.length,booked:meet.counts.booked,held:meet.counts.held,noShow:meet.counts['no show'],cancelled:meet.counts.cancelled,unknown:meet.counts.unknown}:null;
 // Reach is distinct from per-attempt connection efficiency. Work at distinct prospect level.
 function reachProfile(){
  if(!dialRows.length)return null;
  const contactCoverage=rate(dialRows.filter(x=>x.contact).length,dialRows.length);
  if(contactCoverage!==1)return {contactCoverage,available:false};
  const prospects=group(dialRows,'contact'),isReached=x=>nativeCall?x.nativeConnect===true:callAnswer.has(x.outcome);
  const reached=prospects.filter(rs=>rs.some(isReached)),unreached=prospects.filter(rs=>!rs.some(isReached));
  const early=unreached.filter(rs=>rs.length<=2),datesComplete=dialRows.every(x=>Number.isFinite(x.time));
  const lastDay=datesComplete?dialRows.reduce((max,x)=>Math.max(max,x.time),-Infinity):null;
  const aged=datesComplete?early.filter(rs=>rs.every(x=>x.time<=lastDay-14*86400000)):null;
  const sum=groups=>groups.reduce((n,rs)=>n+rs.length,0);
  const length=prospects.map(rs=>rs.length).sort((a,b)=>a-b),half=Math.floor(length.length/2);
  const median=length.length%2?length[half]:(length[half-1]+length[half])/2;
  // CSV date parsing is day-level: count only late first connects provable even if same-day order is unknown.
  let afterTwo=0,ambiguous=0;
  if(datesComplete)for(const rs of reached){
   const day=rs.filter(isReached).reduce((lo,x)=>Math.min(lo,x.time),Infinity);
   const lower=rs.filter(x=>x.time<day).length+1,upper=rs.filter(x=>x.time<=day).length;
   if(lower>=3)afterTwo++;else if(upper>2)ambiguous++;
  }
  const agedDials=aged===null?null:sum(aged),earlyDials=sum(early);
  return {available:true,native:!!nativeCall,contactCoverage,classifiedShare:rate(dialRows.filter(x=>x.outcome!=='unknown').length,dialRows.length),prospects:prospects.length,reached:reached.length,unreached:unreached.length,reachRate:rate(reached.length,prospects.length),mean:rate(dialRows.length,prospects.length),median,unreachedMean:rate(sum(unreached),unreached.length),early:early.length,earlyDials,earlyShare:rate(early.length,unreached.length),aged:aged?.length??null,agedDials,agedShare:aged===null?null:rate(aged.length,prospects.length),afterTwo:datesComplete?afterTwo:null,lateShare:datesComplete?rate(afterTwo,reached.length):null,ambiguous:datesComplete?ambiguous:null,earlyExposure:callAllocation===null||!nativeCall&&dialRows.filter(x=>x.outcome!=='unknown').length/dialRows.length<.8?null:callAllocation*earlyDials/dialRows.length,agedExposure:callAllocation===null||agedDials===null||!nativeCall&&dialRows.filter(x=>x.outcome!=='unknown').length/dialRows.length<.8?null:callAllocation*agedDials/dialRows.length};
 }
 const reach=reachProfile();
 const repCoverage=rate(c.filter(x=>x.rep).length,c.length);
 const repGroups=group(c,'rep'),repBehaviour=repGroups.map((rows,i)=>{
  const classified=rows.filter(x=>x.outcome!=='unknown'),answered=rows.filter(x=>callAnswer.has(x.outcome));
  const contacted=group(rows,'contact'),days=unique(rows.filter(x=>Number.isFinite(x.time)).map(x=>new Date(x.time).toISOString().slice(0,10)));
  return {label:'Rep '+String(i+1).padStart(2,'0'),calls:rows.length,activeDays:days,attemptsPerActiveDay:rate(rows.length,days),answered:answered.length,classified:classified.length,answerRate:rate(answered.length,classified.length),native:nativeStats(rows),contacts:contacted.length,onceRate:rows.every(x=>x.contact)?rate(contacted.filter(x=>x.length===1).length,contacted.length):null,lowVolume:rows.length<100||classified.length<100};
 });
 if(nativeCall)caveats.push('Native connect rate uses the dialler’s counted-as-dial and led-to-connect flags; it is separate from the disposition-derived answer rate.');
 if(repGroups.length)caveats.push('Rep behaviour is descriptive, not a performance verdict. Active days are days with recorded calls, not working days or time spent. Compare list mix, territories, tenure, tools, capacity and verified outcomes before any individual performance decision.');

 function add(label,value,detail,implication,priority){findings.push({label,value,detail,implication,priority})}
 if(c.length){if(nativeCall){add('Native connect rate',nativeCall.rate,fmt(nativeCall.connects)+' of '+fmt(nativeCall.dials)+' counted dials','If this rate persists, management risks funding more attempts without proportionately more buyer access. Is the current operating model capable of delivering the required pipeline?',1);}else add('Calls answered',rate(answered.length,call.known),fmt(answered.length)+' of '+fmt(call.known)+' classified calls','If this access rate persists, increasing dial volume may primarily buy more attempts rather than more conversations. Can the team reach enough buyers to support its pipeline target?',1);
 if(wrong.length)add('Wrong-person connections',rate(wrong.length,answered.length),fmt(wrong.length)+' of '+fmt(answered.length)+' answered calls','If wrong-person connections persist, apparent activity gains may conceal the cost of working contacts who cannot progress the sale.',2);
 if(call.contactCoverage===1){if(nativeCall&&nativeCall.contacts!==null)add('Contacts reached (native)',rate(nativeCall.reached,nativeCall.contacts),fmt(nativeCall.reached)+' of '+fmt(nativeCall.contacts)+' contacts dialled','If this pattern persists, outbound activity may mask how little of the addressable market has actually been reached. Is the team exhausting lists before it can learn from buyers?',1);else add('Contact IDs with an answered call',rate(reached,call.contacts),fmt(reached)+' of '+fmt(call.contacts)+' contacts dialled','If this pattern persists, management may see healthy activity while many worked contacts remain unengaged. That creates uncertainty about how much of the market has genuinely been tested.',1);
 const people=group(c,'contact'),one=people.filter(x=>x.length===1).length;add('Contacts attempted once',rate(one,people.length),fmt(one)+' of '+fmt(people.length)+' unique contacts','If single attempts reflect premature abandonment, the team could be exhausting lists faster than it is learning from them. One observed attempt alone does not establish abandonment.',3);}
 }
 if(e.length){add('Human reply rate',rate(replies.length,email.known),fmt(replies.length)+' of '+fmt(email.known)+' classified sends','If engagement stays at this level, sending more email may add volume without proportional buyer dialogue. A human reply alone is not buying intent.',1);
 add('Positive reply share',rate(positives.length,replies.length),fmt(positives.length)+' of '+fmt(replies.length)+' human replies','If reply quality remains weak, apparently healthy response figures may be masking limited commercial intent and less pipeline than the team expects.',2);
 add('Reported bounce rate',rate(bounces,email.known),fmt(bounces)+' of '+fmt(email.known)+' classified sends','If bounce patterns persist, scaling sends could increase deliverability risk and reduce future market access. Bounces do not measure inbox placement.',3);}
 if(c.length&&e.length&&m.length&&contactBases&&meet.contactCoverage===1){
 const ct=new Set(c.map(x=>x.contact)),et=new Set(e.map(x=>x.contact)),mt=new Set(m.filter(x=>x.outcome==='booked'||x.outcome==='held').map(x=>x.contact));const cohorts={};
 const datesOK=all.every(x=>Number.isFinite(x.time));if(datesOK){
 const [start,end]=c.concat(e).reduce(([lo,hi],x)=>[Math.min(lo,x.time),Math.max(hi,x.time)],[Infinity,-Infinity]);
 const validM=new Set(m.filter(x=>(x.outcome==='booked'||x.outcome==='held')&&x.time>=start&&x.time<=end).map(x=>x.contact));
 const contacts=new Set([...ct,...et]);for(const id of contacts){const channel=ct.has(id)&&et.has(id)?'Both':ct.has(id)?'Call only':'Email only';cohorts[channel]??={contacts:0,booked:0};cohorts[channel].contacts++;if(validM.has(id))cohorts[channel].booked++;}
 var comparison=Object.entries(cohorts).map(([label,v])=>({label,...v,per1000:1000*v.booked/v.contacts}));
 caveats.push('Channel cohorts are observed, not causal; meetings are matched within the combined activity date range, not attributed to individual touches. Unequal follow-up is possible. '+(inputs.comparable?'You confirmed comparable list selection; a randomised test is still needed.':'List comparability is not confirmed; do not rank channels.'));
 }else caveats.push('Channel comparison withheld: dates must be ISO YYYY-MM-DD on every activity and meeting.');
 }else if(c.length&&e.length)caveats.push('Channel comparison withheld: shared contact IDs, complete keys and a separate dated meeting export are required.');
 if(call.coverage!==null&&call.coverage<1||email.coverage!==null&&email.coverage<1)caveats.push('Unknown outcomes are excluded from classified-rate denominators; coverage is shown separately.');
 if(!inputs.costConfirmed)caveats.push('Labour economics withheld: cost and time assumptions have not been confirmed.');
 if(cost!==null&&c.length&&e.length&&callShare===null)caveats.push('Calling share was not supplied for mixed-channel activity. Call-specific financial exposure is withheld.');
 if(cost!==null)caveats.push('Labour is estimated from average seller count, loaded annual cost, audited-channel hours and calendar period. It is not verified payroll or actual time spent.');
 if(s.some(x=>x.missingContact))caveats.push('Missing contact keys limit unique reach and cross-channel comparisons.');
 if(s.some(x=>x.excluded))caveats.push('Excluded non-cold sequences: '+fmt(s.reduce((n,x)=>n+x.excluded,0))+' rows.');
 if(e.length)caveats.push('Reported send/no-reply labels do not prove delivery; opt-outs are not assumed to be human replies.');
 caveats.push('Booked outcome labels are not verified held meetings. No industry benchmark or forecast is asserted.');
 const completed=all.length,unknown=all.filter(x=>x.outcome==='unknown').length;
 return {version:VERSION,call:{...call,native:nativeCall,answered:answered.length,wrong:wrong.length,conversations:conv.length,booked:call.counts['meeting booked']},email:{...email,replies:replies.length,positives:positives.length,bounces,booked:email.counts['meeting booked']},meeting:meet,findings:findings.sort((a,b)=>a.priority-b.priority),comparison:comparison||[],repBehaviour,repCoverage,callerProfile,reach,bookingPerformance:{call:callBooking,email:emailBooking,meeting:meetingOutcomes},cost:{allocation:cost,currency,callAllocation,callShare,exposure,perActivity:cost===null?null:rate(cost,c.length+e.length),confirmed:inputs.costConfirmed},quality:{total:completed,unknown,coverage:rate(completed-unknown,completed),excluded:s.reduce((n,x)=>n+x.excluded,0)},caveats};
}
