/* Pipeline Heroes booking confirmation. Install in the gh@pipeline-heroes.com account only.
   Script properties: ATTIO_API_TOKEN, MODE (QA/LIVE), QA_EMAIL, START_AT (ms).
   Scope: dedicated calendar appointment title only. No bulk outreach. */
const OWNER='gh@pipeline-heroes.com', BOOKING='Pipeline Heroes – Audit Readout';
const AUDIT_TITLE='Outreach productivity audit – readout requested', LOG_TITLE='Audit readout – booking briefing sent';
function phApi(path,method,body){
  const token=PropertiesService.getScriptProperties().getProperty('ATTIO_API_TOKEN');
  if(!token)throw Error('Attio credential missing');
  const opts={method:method||'get',headers:{Authorization:'Bearer '+token},muteHttpExceptions:true};
  if(body){opts.contentType='application/json';opts.payload=JSON.stringify(body)}
  const res=UrlFetchApp.fetch('https://api.attio.com/v2/'+path,opts);
  if(res.getResponseCode()<200||res.getResponseCode()>=300)throw Error('Attio HTTP '+res.getResponseCode());
  return JSON.parse(res.getContentText()).data;
}
function phMatch(email){
  let records=phApi('objects/people/records/query','post',{filter:{email_addresses:email},limit:2});
  if(records.length>1)throw Error('Ambiguous exact email');
  if(records.length===0){try{return phApi('objects/people/records','post',{data:{values:{email_addresses:[{email_address:email}]}}}).id.record_id}catch(e){records=phApi('objects/people/records/query','post',{filter:{email_addresses:email},limit:2});if(records.length!==1)throw e}}
  return records[0].id.record_id;
}
function phNotes(id){
  let notes=[];
  for(let off=0;off<500;off+=50){let data=phApi('notes?parent_object=people&parent_record_id='+encodeURIComponent(id)+'&limit=50&offset='+off);notes=notes.concat(data);if(data.length<50)break}
  return notes;
}
function phEvidence(notes,now){
  const eligible=notes.filter(n=>n.title===AUDIT_TITLE&&n.content_plaintext&&n.content_plaintext.startsWith('Pipeline Heroes ungated outreach audit\n')&&n.content_plaintext.includes('Consent: requested preparation for readout; no marketing subscription.')&&Date.parse(n.created_at)>now-30*86400000&&Date.parse(n.created_at)<=now).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  if(!eligible.length)return null;
  const n=eligible[0], text=n.content_plaintext, auditId=text.match(/^Audit ID: ([\da-f-]{36})$/m)?.[1], agg=text.match(/^Aggregate outcomes: (.+)$/m)?.[1], proof=text.match(/^Readout evidence: (.+)$/m)?.[1];
  if(!auditId||!agg||!proof)return null;
  try{
    const a=JSON.parse(agg), p=JSON.parse(proof);
    if(!p||!['caller','persistence','meetings','reach','concentration'].includes(p.kind)||!['GBP','USD'].includes(a.currency))return null;
    if(!/^(?:[£$][\d,]+|\d{1,3}%)$/.test(p.headline)||[p.description,p.question].some(x=>typeof x!=='string'||x.length>300||/[\r\n]/.test(x)))return null;
    if(p.amount!==null&&(!Number.isFinite(p.amount)||p.amount<1||p.amount>a.labour+0.01))return null;
    return {auditId,kind:p.kind,headline:p.headline,description:p.description,question:p.question,amount:p.amount};
  }catch(e){return null}
}
function phMessage(evidence){
  const subject=evidence?'Your outbound audit: '+evidence.headline+(evidence.amount===null?' – what it means':' of capacity to examine'):'Your outbound audit: what we will cover';
  const opener=evidence?'One number from your audit stands out: '+evidence.headline+' '+evidence.description+'\n\n'+evidence.question+(evidence.amount!==null?' This is estimated allocated staff cost, not a proven loss or cash saving.':''):'Bring your report if you have one. If you have not shared it, we can work through the numbers together; I will not speculate about your costs.';
  const body='Hi,\n\nThanks for booking.\n\n'+opener+'\n\nThe question is whether you are getting the commercial return you should from the people, technology and data you are already paying for.\n\nIn our 30 minutes, we will examine:\n\n• Where the money goes: what you pay for versus what you get back.\n• Market reach: how much of the market you are actually reaching and why.\n• People or process: differences in seller performance and meeting production.\n• Where to invest next: what to test before adding headcount or technology.\n\nMy aim is for you to leave knowing what to stop, what to fix and where to allocate capital.\n\nNo preparation required.\n\nLooking forward to it.\n\nGerry Hill\nPipeline Heroes';
  return {subject,body};
}
function phKey(eventId,email){return 'booking:'+Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,eventId+'|'+email)).replace(/=+$/,'')}
function phProcess(e,props,now){
 const start=Number(props.getProperty('START_AT')),mode=props.getProperty('MODE'),qa=props.getProperty('QA_EMAIL');
 if(!['QA','LIVE'].includes(mode)||!Number.isFinite(start)||start<=0)return;
 const title=e.getTitle(),duration=e.getEndTime()-e.getStartTime();
 if(!(title===BOOKING||title.startsWith(BOOKING+' ('))||!e.isOwnedByMe()||duration!==30*60000||e.getDateCreated().getTime()<start||e.getStartTime().getTime()<=now)return;
 const guests=e.getGuestList(false).filter(g=>g.getGuestStatus()!==CalendarApp.GuestStatus.NO);
 if(guests.length!==1)return;const email=guests[0].getEmail().trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email===OWNER||mode==='QA'&&email!==qa)return;
 const key=phKey(e.getId(),email),state=props.getProperty(key);
 if(state==='sending'||state==='complete')return;
 const id=phMatch(email),notes=phNotes(id),evidence=phEvidence(notes,now),message=phMessage(evidence),marker='Booking reference: '+key;
 if(state==='sent'&&notes.some(n=>n.title===LOG_TITLE&&n.content_plaintext.includes(marker))){props.setProperty(key,'complete');return}
 if(state!=='sent'){
  // Claim first: if mail delivery outcome is ambiguous, never automatically resend.
  props.setProperty(key,'sending');
  MailApp.sendEmail({to:email,subject:message.subject,body:message.body,name:'Gerry Hill | Pipeline Heroes'});
  props.setProperty(key,'sent');
 }
 phApi('notes','post',{data:{parent_object:'people',parent_record_id:id,title:LOG_TITLE,format:'plaintext',content:[marker,'Booked: '+e.getStartTime().toISOString(),'Audit ID: '+(evidence?.auditId||'No consented readout evidence'),'Transactional confirmation only; no marketing opt-in.','Subject: '+message.subject,message.body].join('\n')}});
 props.setProperty(key,'complete');
}
function runReadout(){
 if(Session.getEffectiveUser().getEmail().toLowerCase()!==OWNER)throw Error('Wrong Google account');
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{const props=PropertiesService.getScriptProperties(),now=Date.now(),calendar=CalendarApp.getCalendarById(OWNER);if(!calendar)throw Error('Calendar unavailable');
 for(const e of calendar.getEvents(new Date(now),new Date(now+61*86400000),{search:BOOKING})){try{phProcess(e,props,now)}catch(err){console.warn('Readout processing failed: '+(String(err.message).match(/^Attio HTTP \d+$/)?.[0]||'review required'))}}
 }finally{lock.releaseLock()}
}
function installReadout(){
 if(Session.getEffectiveUser().getEmail().toLowerCase()!==OWNER)throw Error('Wrong Google account');
 const props=PropertiesService.getScriptProperties();
 if(!props.getProperty('ATTIO_API_TOKEN')||!props.getProperty('QA_EMAIL'))throw Error('Set script properties before installation');
 if(!props.getProperty('START_AT'))props.setProperties({START_AT:String(Date.now()),MODE:'QA'});
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='runReadout'))ScriptApp.newTrigger('runReadout').timeBased().everyMinutes(5).create();
}
function activateReadout(){
 if(Session.getEffectiveUser().getEmail().toLowerCase()!==OWNER)throw Error('Wrong Google account');
 PropertiesService.getScriptProperties().setProperties({MODE:'LIVE',START_AT:String(Date.now())});
}
