import {comparison,qualified,splitAward} from './comparison.mjs';
export function validRFx(d){
 const lines=d.lines??d.lineItems;
 if(!Array.isArray(lines)||lines.length<1||lines.length>30)throw Error('RFx must have 1–30 line items');
 const ids=new Set();
 const clean=lines.map(l=>{
  if(typeof l.id!=='string'||!l.id||l.id.length>40||ids.has(l.id)||typeof l.description!=='string'||!l.description||!Number.isFinite(l.quantity)||l.quantity<=0||l.quantity>1e8)throw Error('Invalid or duplicate RFx item');
  ids.add(l.id);return {...l,unit:'piece',weightKg:typeof l.weightKg==='number'&&l.weightKg>0?l.weightKg:null,weightEvidence:null};
 });
 if(!Array.isArray(d.questionnaire)||!d.questionnaire.length||d.questionnaire.length>12||d.questionnaire.some(q=>typeof q.id!=='string'||typeof q.question!=='string'||!q.question||typeof q.required!=='boolean')||new Set(d.questionnaire.map(q=>q.id)).size!==d.questionnaire.length)throw Error('RFx questionnaire is invalid');
 if(typeof d.scope!=='string'||typeof d.terms!=='string')throw Error('RFx scope or terms missing');
 return {scope:d.scope,lines:clean,questionnaire:d.questionnaire,terms:d.terms,clarifyingQuestions:Array.isArray(d.clarifyingQuestions)?d.clarifyingQuestions:[]};
}
const norm=s=>String(s??'').toLowerCase().replace(/[^\p{L}\p{N}.]+/gu,' ').trim();
function evidenceStatus(source,docs){
 if(!source||typeof source.document!=='string'||typeof source.locator!=='string'||!source.locator||typeof source.excerpt!=='string'||!source.excerpt)return 'missing';
 const d=docs.find(x=>x.name===source.document);if(!d)return 'missing';
 if(d.text===undefined)return 'visual';
 return norm(d.text).includes(norm(source.excerpt))?'text-match':'unverified';
}
export function acceptExtraction(raw,vendor,rfx,docs){
 const ids=new Set(rfx.lines.map(l=>l.id)),qids=new Set(rfx.questionnaire.map(q=>q.id));
 if(!Array.isArray(raw.quotes)||raw.quotes.length>90)throw Error('Extraction returned invalid quote records');
 const issues=Array.isArray(raw.issues)?raw.issues.map(String).slice(0,40):[];
 const quotes=raw.quotes.filter(q=>q&&ids.has(q.lineId)).map(q=>{
  const e=evidenceStatus(q.source,docs);
  return {...q,vendorId:vendor.id,sourceStatus:e,reviewRequired:q.reviewRequired===true||!['text-match'].includes(e)||typeof q.price!=='number',intrinsicReview:q.reviewRequired===true||typeof q.price!=='number',notes:String(q.notes??'')};
 });
 const answers={};const input=Array.isArray(raw.answers)?raw.answers.map(a=>[a.questionId??a.id,a]):Object.entries(raw.answers??{});
 for(const [id,a] of input){if(!qids.has(id)||!a||typeof a!=='object')continue;const status=evidenceStatus(a.source,docs);answers[id]={value:status==='text-match'&&['pass','fail','unknown'].includes(a.value)?a.value:'unknown',proposedValue:a.value,source:a.source,sourceStatus:status};}
 return {quotes,answers,commercialTerms:typeof raw.commercialTerms==='string'?raw.commercialTerms:JSON.stringify(raw.commercialTerms??{}),issues,processed:true};
}
export function makeMatrix(state){const vendors=state.vendors.filter(v=>v.processed);return comparison(state.rfx.lines,vendors,vendors.flatMap(v=>v.quotes??[]),state.fx??{});}
export const OPERATIONS=['split','single','coverage','quotes','issues','quality','terms'];
export function analysePlan(plan,state){
 if(!plan||!OPERATIONS.includes(plan.operation))return {title:'Clarification needed',summary:String(plan?.clarification??'This question cannot yet be expressed as a supported procurement analysis.'),columns:[],rows:[],chart:[]};
 const all=state.vendors.filter(v=>v.processed);
 const required=state.rfx.questionnaire.filter(q=>q.required).map(q=>q.id);
 const requestedVendors=Array.isArray(plan.vendorIds)?plan.vendorIds:[];
 const requestedLines=Array.isArray(plan.lineIds)?plan.lineIds:[];
 if(requestedVendors.some(id=>!all.some(v=>v.id===id))||requestedLines.some(id=>!state.rfx.lines.some(l=>l.id===id)))return {title:'Clarification needed',summary:'One or more requested vendors or line items are not in the extracted data.',columns:[],rows:[],chart:[]};
 const vendors=all.filter(v=>!requestedVendors.length||requestedVendors.includes(v.id));
 const eligible=vendors.filter(v=>!plan.qualifiedOnly||qualified(v,required));
 const matrix=makeMatrix(state).filter(r=>!requestedLines.length||requestedLines.includes(r.line.id)).map(r=>({...r,offers:r.offers.filter(o=>eligible.some(v=>v.id===o.vendorId))}));
 const vn=id=>all.find(v=>v.id===id)?.name??id;
 const money=n=>typeof n==='number'?Math.round(n*100)/100:null;
 const result={title:'',summary:'',columns:[],rows:[],chart:[],warnings:[]};
 if(!vendors.length)return {...result,title:'No processed quotes',summary:'Process vendor responses before asking this question.'};
 if(plan.qualifiedOnly&&!eligible.length)return {...result,title:'No eligible suppliers',summary:'No processed supplier has demonstrated all required quality criteria.'};
 if(plan.operation==='split'){
  const a=splitAward(matrix,eligible,required,{qualifiedOnly:false});result.title='Lowest comparable cost per line';result.summary=a.covered+' of '+matrix.length+' lines covered. '+(a.complete?'All selected lines have a comparable offer.':'Partial subtotal only; unawarded lines are not zero-cost.');
  result.columns=['Line','Item','Quantity','Vendor','INR/piece','Extended INR','Evidence','Exclusions'];result.rows=a.rows.map(r=>[r.lineId,r.description,r.quantity,r.offer?vn(r.offer.vendorId):'Unawarded',money(r.offer?.unitINR),money(r.offer?.totalINR),r.offer?.source?[r.offer.source.document,r.offer.source.locator,r.offer.source.excerpt].join(' • '):'',r.excluded.map(e=>vn(e.vendorId)+': '+e.reasons.join('; ')).join(' | ')]);
  result.subtotalINR=money(a.subtotalINR);result.warnings=[a.note,...(plan.qualifiedOnly?['Only vendors with evidence for all mandatory quality questions were considered.']:[])];result.chart=eligible.map(v=>({label:v.name,value:money(a.rows.filter(r=>r.offer?.vendorId===v.id).reduce((s,r)=>s+r.offer.totalINR,0))})).filter(x=>x.value>0);
 }else if(plan.operation==='single'||plan.operation==='coverage'){
  result.title=plan.operation==='single'?'Single-supplier scenarios':'Quote coverage and comparability';
  const stats=eligible.map(v=>{const offers=matrix.map(r=>r.offers.find(o=>o.vendorId===v.id));const count=offers.filter(o=>o?.status==='comparable').length;return {vendor:v,quoted:(v.quotes??[]).filter(q=>matrix.some(r=>r.line.id===q.lineId)).length,count,total:money(offers.reduce((s,o)=>s+(o?.totalINR??0),0))};});
  stats.sort((a,b)=>b.count-a.count||a.total-b.total);
  result.columns=['Vendor','Quoted lines','Comparable lines','Missing / unresolved','Comparable subtotal INR','Full award?'];result.rows=stats.map(s=>[s.vendor.name,s.quoted,s.count,matrix.length-s.count,s.total,s.count===matrix.length?'Yes':'No']);
  result.summary='Comparable subtotal is not a full award cost unless every selected line is covered.';result.chart=stats.filter(s=>s.count===matrix.length).map(s=>({label:s.vendor.name,value:s.total}));
 }else if(plan.operation==='quality'){result.title='Quality questionnaire evidence';result.columns=['Vendor','Question','Status','Evidence'];result.rows=vendors.flatMap(v=>state.rfx.questionnaire.map(q=>[v.name,q.question,v.answers?.[q.id]?.value??'unknown',[v.answers?.[q.id]?.source?.document,v.answers?.[q.id]?.source?.locator,v.answers?.[q.id]?.source?.excerpt].filter(Boolean).join(' • ')]));result.summary=vendors.filter(v=>qualified(v,required)).length+' of '+vendors.length+' suppliers meet every required criterion.';
 }else if(plan.operation==='terms'){result.title='Commercial terms';result.columns=['Vendor','Extracted terms','Open issues'];result.rows=vendors.map(v=>[v.name,v.commercialTerms??'',(v.issues??[]).join('; ')]);result.summary='Terms are extracted evidence, not a final contractual interpretation.';
 }else{result.title=plan.operation==='issues'?'Exceptions requiring review':'Line-item comparison';result.columns=['Line','Vendor','Status','INR/piece','Extended INR','Reason','Evidence'];result.rows=matrix.flatMap(r=>r.offers.filter(o=>plan.operation!=='issues'||o.status!=='comparable').map(o=>[r.line.id,vn(o.vendorId),o.status,money(o.unitINR),money(o.totalINR),(o.reasons??[]).join('; '),[o.source?.document,o.source?.locator,o.source?.excerpt].filter(Boolean).join(' • ')]));result.summary=result.rows.length+' matching records.';
 }
 if(state.vendors.some(v=>!v.processed))result.warnings.push('Some vendor responses have not been processed. Results do not include those suppliers.');
 return result;
}
