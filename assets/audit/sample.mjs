// Deterministic, entirely fictional six-month activity with representative-sized row counts.
const day=i=>new Date(Date.UTC(2026,5,1)+Math.round(i)*86400000).toISOString().slice(0,10);
const hash=i=>((Math.imul(i+37,2654435761)>>>0)%1000);
const head='contact_id,date,outcome,sequence,rep_id\n';
const rows=(n,fn)=>head+Array.from({length:n},(_,i)=>fn(i).join(',')).join('\n');
export const synthetic=()=>({
 call:rows(12000,i=>{const x=hash(i);return ['P'+(1+i%6800),day(i*183/11999),x<8?'meeting booked':x<35?'meaningful conversation':x<65?'wrong person':x<125?'connected':x<165?'invalid number':x<410?'voicemail':'no answer','Cold outbound','R'+(1+i%15)]}),
 email:rows(24000,i=>{const x=hash(i+12001);return ['P'+(3401+i%9600),day(i*183/23999),x<6?'positive reply':x<27?'negative reply':x<34?'neutral reply':x<85?'bounce':x<120?'automatic reply':x<126?'opt out':'delivered no reply','Cold outbound','R'+(1+i%15)]}),
 meeting:rows(145,i=>['P'+(1+(i*89)%13000),day(8+i*168/144),i%3===0?'held':'booked','Cold outbound',''])
});
