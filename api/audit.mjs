import { createHmac } from 'node:crypto';
const allowedOrigin='https://www.pipeline-heroes.com';
// Production retains its one canonical origin; a preview may POST only from
// its exact Vercel-provided deployment/branch hostname, never arbitrary *.vercel.app.
export function originAllowed(headers,env=process.env){
 if(headers['sec-fetch-site']&&headers['sec-fetch-site']!=='same-origin')return false;
 const origins=new Set([allowedOrigin]);
 if(env.VERCEL_ENV==='preview'){
  for(const host of [env.VERCEL_URL,env.VERCEL_BRANCH_URL]){
   if(typeof host==='string'&&/^[a-z0-9-]+\.vercel\.app$/.test(host))origins.add('https://'+host);
  }
 }
 return origins.has(headers.origin);
}
const EVENTS=new Set(['audit_started','audit_completed','report_printed','evidence_downloaded','booking_link_clicked']);
const validId=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const str=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\r\n\u0000]/.test(s);
const safeNum=(x,max)=>Number.isFinite(x)&&x>=0&&x<=max;
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VERSION='ph-audit-0.1.0';
export function validate(body){
 if(!body||!validId(body.auditId)||body.version!==VERSION||typeof body.sample!=='boolean')throw Error('Invalid audit event');
 const base={type:body.type,audit_id:body.auditId,version:body.version,sample:body.sample};
 if(EVENTS.has(body.type))return base;
 if(body.type!=='share_summary'||body.sample||body.consent!==true||!str(body.name,100)||!str(body.company,100)||!str(body.email,180)||!emailPattern.test(body.email))throw Error('Invalid or unconsented summary');
 const s=body.summary;if(!s||!['calls','emails','callAnswered','emailReplies'].every(k=>Number.isInteger(s[k])&&safeNum(s[k],100000))||s.callAnswered>s.calls||s.emailReplies>s.emails||s.calls+s.emails===0||!(s.classified===null||safeNum(s.classified,1))||!(s.labour===null||safeNum(s.labour,30000000))||(s.currency!==undefined&&!['GBP','USD'].includes(s.currency)))throw Error('Invalid aggregate');
 return {...base,name:body.name.trim(),company:body.company.trim(),email:body.email.trim().toLowerCase(),consent:true,summary:{calls:s.calls,emails:s.emails,callAnswered:s.callAnswered,emailReplies:s.emailReplies,classified:s.classified,labour:s.labour,currency:s.currency??'GBP'}};
}
export function adapter(blob,env,fetcher=fetch){
 const opts={access:'private',addRandomSuffix:false,contentType:'application/json',token:env.BLOB_READ_WRITE_TOKEN};
 const put=(key,value,overwrite=false,ttlDays=90)=>blob.put(key,JSON.stringify(value),{...opts,allowOverwrite:overwrite,ttlDays,abortSignal:AbortSignal.timeout(10000)});
 async function read(key){let r=await blob.get(key,{access:'private',token:env.BLOB_READ_WRITE_TOKEN,useCache:false,abortSignal:AbortSignal.timeout(10000)});if(!r||r.statusCode!==200)return null;return new Response(r.stream).json()}
 async function claim(key,data,ttl=90){try{await put(key,data,false,ttl);return true}catch(e){if(await read(key))return false;throw e}}
 async function attio(path,method,body){const r=await fetcher('https://api.attio.com/v2/'+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.ATTIO_API_TOKEN},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});if(!r.ok){console.warn('audit CRM rejected', {operation:path.endsWith('/query')?'person_query':path==='notes'?'note_create':'person_create',status:r.status});throw Object.assign(Error('CRM request rejected'),{auditCode:(path.endsWith('/query')?'person_query':path==='notes'?'note_create':'person_create')+'_'+r.status});}return r.json();}
 return {async rateLimit(ip,kind){const interval=kind==='share_summary'?60000:10000;const digest=createHmac('sha256',env.BLOB_READ_WRITE_TOKEN).update(ip).digest('hex').slice(0,32);const key='rate/'+kind+'/'+Math.floor(Date.now()/interval)+'/'+digest+'.json';return claim(key,{allowed:true},1);},
 async event(p){if(p.sample)return;await claim('events/'+p.audit_id+'/'+p.type+'.json',{...p,created_at:new Date().toISOString()});},
 async handoff(p){
 if(!env.ATTIO_API_TOKEN)throw Error('CRM not configured');
 const key='handoffs/'+p.audit_id+'.json';
 if(!await claim(key,{state:'processing',created_at:new Date().toISOString()})){const previous=await read(key);if(previous?.state==='complete')return {received:true};throw Error('Existing handoff pending reconciliation');}
 try{
 // Query first so an existing person's name and alternate emails are never overwritten.
 const query=()=>attio('objects/people/records/query','POST',{filter:{email_addresses:p.email},limit:2});
 let found=await query();if((found?.data?.length||0)>1)throw Error('Ambiguous person record');
 let id=found?.data?.[0]?.id?.record_id;
 if(!id){try{const person=await attio('objects/people/records','POST',{data:{values:{email_addresses:[{email_address:p.email}]}}});id=person?.data?.id?.record_id;}catch(e){found=await query();if(found?.data?.length!==1)throw e;id=found.data[0].id.record_id;}}if(!validId(id))throw Error('No CRM record id');
 const note=['Pipeline Heroes ungated outreach audit','Audit ID: '+p.audit_id,'Contact: '+p.name,'Company: '+p.company,'Consent: requested preparation for readout; no marketing subscription.','Aggregate outcomes: '+JSON.stringify(p.summary)].join('\n');
 await attio('notes','POST',{data:{parent_object:'people',parent_record_id:id,title:'Outreach productivity audit – readout requested',format:'plaintext',content:note}});
 await put(key,{state:'complete',attio_record_id:id,created_at:new Date().toISOString()},true);return {received:true};
 }catch(e){await put(key,{state:'review',created_at:new Date().toISOString()},true).catch(()=>{});throw e}
 }};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method==='GET')return res.status(200).json({audit:'available',analyticsConfigured:Boolean(process.env.BLOB_READ_WRITE_TOKEN),crmConfigured:Boolean(process.env.ATTIO_API_TOKEN&&process.env.BLOB_READ_WRITE_TOKEN)});
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 if(!originAllowed(req.headers)){console.warn('audit origin rejected',{preview:process.env.VERCEL_ENV==='preview',hasOrigin:!!req.headers.origin,fetchSite:req.headers['sec-fetch-site']==='same-origin'?'same-origin':'other'});return res.status(403).json({error:'Origin rejected'});}
 if(!process.env.BLOB_READ_WRITE_TOKEN)return res.status(503).json({error:'Integration unavailable'});
 let payload;try{let b=req.body;if(typeof b==='string'){if(b.length>12000)throw Error();b=JSON.parse(b)}else if(JSON.stringify(b??{}).length>12000)throw Error();payload=validate(b)}catch{console.warn('audit payload rejected');return res.status(400).json({error:'Invalid request'})}
 if(payload.sample)return res.status(202).json({accepted:true,sample:true});
 if(payload.type==='share_summary'&&!process.env.ATTIO_API_TOKEN)return res.status(503).json({error:'Live CRM not yet configured'});
 let stage='blob_init';
 try{
 const blob=await import('@vercel/blob');const a=adapter(blob,process.env);
 const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0].trim().slice(0,64);
 stage='rate_limit';
 if(!await a.rateLimit(ip,payload.type))return res.status(429).json({error:'Please wait before retrying'});
 stage=payload.type==='share_summary'?'handoff':'event';
 if(payload.type==='share_summary')return res.status(200).json(await a.handoff(payload));
 await a.event(payload);return res.status(202).json({accepted:true});
 }catch(e){console.warn('audit integration failure',{stage,errorType:typeof e?.name==='string'&&/^[A-Za-z]+Error$/.test(e.name)?e.name:'Error'});return res.status(503).json({error:'Integration unavailable',...(process.env.VERCEL_ENV==='preview'?{diagnostic:{stage,errorType:typeof e?.name==='string'&&/^[A-Za-z]+Error$/.test(e.name)?e.name:'Error',code:/^(person_query|person_create|note_create)_[0-9]{3}$/.test(e?.auditCode??'')?e.auditCode:null}}:{})})}
}
