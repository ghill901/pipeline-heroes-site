export const WEEK=7*86400000;
export function checkPeriod(start,end){
 const a=Date.parse(start),b=Date.parse(end);if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||!Number.isFinite(a)||!Number.isFinite(b))throw Error('Choose valid export start and end dates.');
 const d=new Date(a); const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+6);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));
 if(b+86400000<+d)throw Error('The audit requires a minimum of six calendar months. Extend the export date range.');
 if(b>Date.now()+86400000)throw Error('The export period cannot end in the future.');
 return {start,end,a,b,weeks:(b-a+86400000)/WEEK};
}
export function verifyCoverage(prepared,period){
 for(const source of prepared){
 if(!source.rows.length)continue;
 if(source.missingDate)throw Error('Every included '+source.channel+' event needs a valid, unambiguous date. Correct or map your date column.');
 let lo=Infinity,hi=-Infinity;const months=new Set();
 for(const row of source.rows){const day=new Date(row.time).toISOString().slice(0,10);const t=Date.parse(day);if(t<period.a||t>period.b)throw Error('The '+source.channel+' export contains events outside the selected date window. Align the exports.');lo=Math.min(lo,t);hi=Math.max(hi,t);months.add(day.slice(0,7));}
 if(source.channel!=='meeting'&&(lo>period.a+14*86400000||hi<period.b-14*86400000||months.size<6))throw Error('The '+source.channel+' activity does not demonstrate six months of coverage near both ends of the window. Export the full history. A sparse team may require a manual review.');
 }
}

// Inclusive date windows: actual first/last activity, not invented export dates.
export function inferPeriod(prepared){
 const activity=prepared.filter(s=>s.channel!=='meeting'&&s.rows.length);
 if(!activity.length)throw Error('Upload a call or email export to determine your reporting window.');
 let lo=Infinity,hi=-Infinity;
 for(const source of activity){
  if(source.missingDate)throw Error('Some '+source.channel+' dates are missing or ambiguous. Review the date column and format.');
  for(const row of source.rows){const day=Date.parse(new Date(row.time).toISOString().slice(0,10));lo=Math.min(lo,day);hi=Math.max(hi,day);}
 }
 const start=new Date(lo).toISOString().slice(0,10),end=new Date(hi).toISOString().slice(0,10);
 return checkPeriod(start,end);
}
