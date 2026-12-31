// Deterministic, entirely fictional six-month activity with representative-sized row counts.
const day=i=>new Date(Date.UTC(2026,5,1)+Math.round(i)*86400000).toISOString().slice(0,10);
const hash=i=>((Math.imul(i+37,2654435761)>>>0)%1000);
const head='contact_id,date,outcome,sequence,rep_id,caller_id,counted_as_dial,led_to_connect\n';
const rows=(n,fn)=>head+Array.from({length:n},(_,i)=>fn(i).join(',')).join('\n');
// Fictional rep-level variation, not an empirical benchmark. Preserve the underlying connect rate.
// 5,455 prospects, 12,000 attempts (~2.2 per prospect); heterogeneous observed persistence.
const contactSchedule=[];
for(let attempt=1;attempt<=8;attempt++)for(let p=1;p<=5455;p++){
 const max=p<=2500?1:p<=4100?2:p<=4900?3:p<=5440?7:8;
 if(attempt<=max)contactSchedule.push(p);
}
const connectedIndices=Array.from({length:12000},(_,i)=>i).filter(i=>hash(i)<(1+i%24<=8?12:40));
const bookingIndices=new Set([...connectedIndices.filter(i=>i%15<3).slice(0,25),...connectedIndices.filter(i=>i%15>=3).filter((_,j)=>j%41===0).slice(0,7)]);
export const synthetic=()=>({
 call:rows(12000,i=>{const cid=1+i%24,x=hash(i),threshold=cid<=8?12:40,connected=x<threshold;return ['P'+contactSchedule[i],day(i*183/11999),connected?(bookingIndices.has(i)?'meeting booked':x<9?'meaningful conversation':x<13?'wrong person':'connected'):x<80?'invalid number':x<410?'voicemail':'no answer','Cold outbound','R'+(1+i%15),'CID'+cid,'TRUE',connected?'TRUE':'FALSE']}),
 email:rows(24000,i=>{const x=hash(i+12001);return ['P'+(3401+i%9600),day(i*183/23999),x<6?'positive reply':x<27?'negative reply':x<34?'neutral reply':x<85?'bounce':x<120?'automatic reply':x<126?'opt out':'delivered no reply','Cold outbound','R'+(1+i%15),'','','']}),
 meeting:rows(145,i=>['P'+(1+(i*89)%13000),day(8+i*168/144),i%3===0?'held':'booked','Cold outbound','','','',''])
});
