export const VERSION='ph-audit-0.1.0';
export const OUTCOMES={
 call:['no answer','voicemail','invalid number','connected wrong person','connected','meaningful conversation','meeting booked','unknown'],
 email:['delivered no reply','bounce','automatic reply','negative reply','neutral reply','positive reply','opt out','meeting booked','unknown'],
 meeting:['booked','held','no show','cancelled','unknown']
};
const norms=s=>String(s??'').trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
const alias={call:{'no answer':'no answer','no reply':'no answer','no response':'no answer','voicemail':'voicemail','left voicemail':'voicemail','invalid number':'invalid number','wrong number':'invalid number','wrong person':'connected wrong person','connected wrong person':'connected wrong person','connected':'connected','answered':'connected','meaningful conversation':'meaningful conversation','conversation':'meaningful conversation','meeting booked':'meeting booked','meeting set':'meeting booked'},email:{'delivered no reply':'delivered no reply','sent':'delivered no reply','no reply':'delivered no reply','bounced':'bounce','bounce':'bounce','hard bounce':'bounce','soft bounce':'bounce','automatic reply':'automatic reply','out of office':'automatic reply','ooo':'automatic reply','negative reply':'negative reply','neutral reply':'neutral reply','positive reply':'positive reply','opt out':'opt out','unsubscribe':'opt out','meeting booked':'meeting booked'},meeting:{'booked':'booked','held':'held','done':'held','no show':'no show','cancelled':'cancelled','canceled':'cancelled'}};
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
const keys={outcome:['outcome','disposition','status','reply label','reply classification','call outcome','call disposition','call result','result','mailing status','email status','meeting status'],contact:['contact id','prospect id','person id','contact key','prospect crm id','recipient id','person crm id','contact email','email address','contact'],date:['date','sent date','call date','activity date','date booked','result date','called at utc','sent at','created date','timestamp','created at'],sequence:['sequence','sequence name','list name','campaign','campaign name'],method:['method','dialing method','dialling method','dial mode','call type'],mailbox:['mailbox','sender address','sending domain','sender domain'],rep:['rep','rep name','owner','seller'],caller:['caller id','caller number','from number','outbound number']};
export function autoColumns(headers){return Object.fromEntries(Object.entries(keys).map(([k,ids])=>[k,headers.find(h=>ids.includes(norms(h)))||'']))}
export function inspect(parsed,columns){const ix=parsed.headers.indexOf(columns.outcome);return ix<0?[]:[...new Set(parsed.rows.map(r=>r[ix].trim()||'(blank)'))].sort()}
function val(row,headers,key){const i=headers.indexOf(key);return i<0?'':row[i].trim()}
function fmt(n){return n.toLocaleString('en-GB')}
const rate=(n,d)=>d?n/d:null;
const unique=arr=>new Set(arr.filter(Boolean)).size;
export function prepare(source){
 const {channel,parsed,columns,mapping={},exclude=[]}=source;if(!OUTCOMES[channel])throw Error('Unsupported channel.');
 if(!columns.outcome||!parsed.headers.includes(columns.outcome))throw Error('Choose an outcome column for '+channel+'.');
 const rows=[];let excluded=0,missingContact=0,missingDate=0;
 for(const raw of parsed.rows){const seq=val(raw,parsed.headers,columns.sequence);if(exclude.includes(seq)){excluded++;continue;}
 const result=val(raw,parsed.headers,columns.outcome)||'(blank)';const outcome=mapping[result]||'unknown';if(!OUTCOMES[channel].includes(outcome))throw Error('Invalid outcome mapping.');
 const contact=val(raw,parsed.headers,columns.contact).toLowerCase();const date=val(raw,parsed.headers,columns.date);const time=/^\d{4}-\d{2}-\d{2}(?:$|[T ])/u.test(date)?Date.parse(date):NaN;
 if(!contact)missingContact++;if(!Number.isFinite(time))missingDate++;
 rows.push({channel,outcome,contact,time,sequence:seq,method:val(raw,parsed.headers,columns.method),mailbox:val(raw,parsed.headers,columns.mailbox),rep:val(raw,parsed.headers,columns.rep),caller:val(raw,parsed.headers,columns.caller)});}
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
 const cost=inputs.costConfirmed?inputs.reps*inputs.annualCost*(inputs.outboundHours/inputs.workingHours)*(inputs.weeks/inputs.workingWeeks):null;
 const findings=[];const caveats=[];
 function add(label,value,detail,implication,priority){findings.push({label,value,detail,implication,priority})}
 if(c.length){add('Calls answered',rate(answered.length,call.known),fmt(answered.length)+' of '+fmt(call.known)+' classified calls','If this access rate persists, increasing dial volume may primarily buy more attempts rather than more conversations. Can the team reach enough buyers to support its pipeline target?',1);
 if(wrong.length)add('Wrong-person connections',rate(wrong.length,answered.length),fmt(wrong.length)+' of '+fmt(answered.length)+' answered calls','If wrong-person connections persist, apparent activity gains may conceal the cost of working contacts who cannot progress the sale.',2);
 if(call.contactCoverage===1){add('Contact IDs with an answered call',rate(reached,call.contacts),fmt(reached)+' of '+fmt(call.contacts)+' contacts dialled','If this pattern persists, management may see healthy activity while many worked contacts remain unengaged. That creates uncertainty about how much of the market has genuinely been tested.',1);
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
 if(cost!==null&&c.length&&e.length)caveats.push('Labour allocation is combined across channels; channel-specific costs are not inferred.');
 if(s.some(x=>x.missingContact))caveats.push('Missing contact keys limit unique reach and cross-channel comparisons.');
 if(s.some(x=>x.excluded))caveats.push('Excluded non-cold sequences: '+fmt(s.reduce((n,x)=>n+x.excluded,0))+' rows.');
 if(e.length)caveats.push('Reported send/no-reply labels do not prove delivery; opt-outs are not assumed to be human replies.');
 caveats.push('Booked outcome labels are not verified held meetings. No industry benchmark or forecast is asserted.');
 const completed=all.length,unknown=all.filter(x=>x.outcome==='unknown').length;
 return {version:VERSION,call:{...call,answered:answered.length,wrong:wrong.length,conversations:conv.length,booked:call.counts['meeting booked']},email:{...email,replies:replies.length,positives:positives.length,bounces,booked:email.counts['meeting booked']},meeting:meet,findings:findings.sort((a,b)=>a.priority-b.priority),comparison:comparison||[],cost:{allocation:cost,perActivity:cost===null?null:rate(cost,c.length+e.length),confirmed:inputs.costConfirmed},quality:{total:completed,unknown,coverage:rate(completed-unknown,completed),excluded:s.reduce((n,x)=>n+x.excluded,0)},caveats};
}
