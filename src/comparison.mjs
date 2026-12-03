// All calculations are deterministic; no model-generated arithmetic.
const number = n => typeof n === 'number' && Number.isFinite(n);
const positive = n => number(n) && n > 0;
export function normalize(line, quote, fx) {
  const result = {lineId:line.id, vendorId:quote?.vendorId, status:'review', reasons:[], source:quote?.source??null, unitINR:null, totalINR:null, baseUnitINR:null};
  const fail = reason => {result.reasons.push(reason);return result};
  if (!quote) return fail('No quotation for this line');
  if (!quote.source?.document || !quote.source?.locator || !quote.source?.excerpt) return fail('Missing source evidence');
  if (quote.reviewRequired) return fail(quote.sourceStatus==='visual'?'Check the quoted values against the original PDF or photo':quote.sourceStatus==='unverified'||quote.sourceStatus==='missing'?'Source excerpt or mapped price needs verification':'Unresolved quote details; confirm the original evidence');
  if (!positive(line.quantity) || !number(quote.price) || quote.price < 0) return fail('Invalid or missing quantity or price');
  let factor;
  switch (quote.unit) {
    case 'piece': case 'box': factor = 1; break;
    case '100 pieces': factor = 0.01; break;
    case 'kg': if(!positive(line.weightKg)||!line.weightEvidence) return fail('Verified weight per piece required'); factor=line.weightKg; break;
    default:return fail('Unsupported unit conversion');
  }
  const rate=quote.currency==='INR'?{rate:1,source:'INR base currency'}:fx?.[quote.currency];
  if(!positive(rate?.rate)||!rate.source) return fail('Documented exchange rate required');
  result.baseUnitINR=quote.price*factor*rate.rate;
  result.baseCalculation={quotedPrice:quote.price,currency:quote.currency,unit:quote.unit,conversionFactor:factor,exchangeRate:rate.rate};
  if(!['included','per quoted unit'].includes(quote.freight?.type))return fail('Freight not quantified on a comparable basis');
  const freight=quote.freight.type==='included'?0:quote.freight.amount;
  if(!number(freight)||freight<0)return fail('Invalid freight amount');
  if(!number(quote.discountPct)||quote.discountPct<0||quote.discountPct>100||quote.discountConditional)return fail('Discount unknown, invalid or conditional');
  if(quote.discountPct>0&&!quote.discountEvidence)return fail('Discount evidence required');
  const unitINR=(quote.price*(1-quote.discountPct/100)+freight)*factor*rate.rate;
  return {...result,status:'comparable',unitINR,totalINR:unitINR*line.quantity,calculation:{price:quote.price,currency:quote.currency,unit:quote.unit,discountPct:quote.discountPct,discountEvidence:quote.discountEvidence??null,freight,factor,fxRate:rate.rate,fxSource:rate.source,weightEvidence:quote.unit==='kg'?line.weightEvidence:null}};
}
export function comparison(lines,vendors,quotes,fx={}) {
  return lines.map(line=>({line,offers:vendors.map(vendor=>{
    const matches=quotes.filter(q=>q.vendorId===vendor.id&&q.lineId===line.id);
    if(matches.length>1)return {vendorId:vendor.id,lineId:line.id,status:'review',reasons:['Multiple conflicting quote records'],unitINR:null,totalINR:null};
    return {...normalize(line,matches[0],fx),vendorId:vendor.id};
  })}));
}
export function qualified(vendor,requiredQuestions) {
  return requiredQuestions.length>0&&requiredQuestions.every(id=>vendor.answers?.[id]?.value==='pass'&&vendor.answers[id].source?.document&&vendor.answers[id].source?.locator);
}
export function splitAward(matrix,vendors,requiredQuestions,{qualifiedOnly=true}={}) {
  const allowed=new Set(vendors.filter(v=>!qualifiedOnly||qualified(v,requiredQuestions)).map(v=>v.id));
  const rows=matrix.map(({line,offers})=>{
    const eligible=offers.filter(o=>allowed.has(o.vendorId)&&o.status==='comparable').sort((a,b)=>a.totalINR-b.totalINR||a.vendorId.localeCompare(b.vendorId));
    const best=eligible[0]??null;
    const ties=best?eligible.filter(o=>Math.abs(o.totalINR-best.totalINR)<0.000001).map(o=>o.vendorId):[];
    return {lineId:line.id,description:line.description,quantity:line.quantity,offer:best,ties,excluded:offers.filter(o=>!allowed.has(o.vendorId)||o.status!=='comparable').map(o=>({vendorId:o.vendorId,reasons:[...(!allowed.has(o.vendorId)?['Qualification not demonstrated']:[]),...(o.reasons??[])]}))};
  });
  return {rows,covered:rows.filter(r=>r.offer).length,unawarded:rows.filter(r=>!r.offer).map(r=>r.lineId),subtotalINR:rows.reduce((s,r)=>s+(r.offer?.totalINR??0),0),complete:rows.every(r=>r.offer),note:'Lowest comparable delivered quoted cost per line; no assumption that unquoted or unresolved costs are zero. No capacity or cross-line discount optimization.'};
}
