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
// AI can explicitly preserve the supplied item list or generate a replacement.
export function applyDraftResponse(result,existingDraft=null){
 if(!result||typeof result!=='object'||typeof result.scope!=='string'||!result.scope.trim()||typeof result.terms!=='string'||!result.terms.trim())throw Error('AI draft is missing the purchase scope or terms.');
 let lines;
 if(result.lineMode==='keep'){
  if(!existingDraft)throw Error('AI requested an existing item list but none was supplied.');
  lines=existingDraft.lines;
 }else if(result.lineMode==='replace'){
  if(!Array.isArray(result.lines))throw Error('AI did not provide the replacement item list.');
  lines=result.lines;
 }else if(result.lineMode==='edit'){
  if(!existingDraft||!Array.isArray(result.lineEdits))throw Error('AI did not provide a valid item edit list.');
  const changes=new Map();const ids=new Set(existingDraft.lines.map(l=>l.id));
  for(const l of result.lineEdits){
   if(!l||!ids.has(l.id)||changes.has(l.id)||Object.keys(l).some(k=>!['id','description','quantity','weightKg','ply'].includes(k)))throw Error('AI proposed an invalid item change.');
   changes.set(l.id,l);
  }
  lines=existingDraft.lines.map(l=>({...l,...changes.get(l.id)}));
 }else{throw Error('AI did not return a supported item-list action. Please try again.');}
 return validRFx({scope:result.scope,terms:result.terms,questionnaire:result.questionnaire,lines,clarifyingQuestions:result.clarifyingQuestions});
}
const norm=s=>String(s??'').toLowerCase().replace(/[^\p{L}\p{N}.]+/gu,' ').trim();
function evidenceStatus(source,docs){
 if(!source||typeof source.document!=='string'||typeof source.locator!=='string'||!source.locator||typeof source.excerpt!=='string'||!source.excerpt)return 'missing';
 const d=docs.find(x=>x.name===source.document);if(!d)return 'missing';
 if(d.text===undefined)return 'visual';
 return norm(d.text).includes(norm(source.excerpt))?'text-match':'unverified';
}
export const quotedCount=(quotes,ids)=>new Set((quotes??[]).filter(q=>q&&typeof q.price==='number'&&Number.isFinite(q.price)&&q.price>=0&&(!ids||ids.has(q.lineId))).map(q=>q.lineId)).size;
const matchesNumber=(excerpt,n)=>String(excerpt??'').replace(/,/g,'').match(/\d+(?:\.\d+)?/g)?.some(x=>Number(x)===n);
const sameSource=(a,b)=>a?.document&&a.document===b?.document;
function explicitNoDiscount(doc){
 const t=doc?.text??'';
 const hits=t.match(/\bdiscount\b/gi)??[];
 return hits.length===1&&/(?:^|[.!;\n:])\s*no discount\s*(?:[.!;\n]|$)/i.test(t);
}
export function readTerms(value){
 if(typeof value==='string'){if(!value.trim().startsWith('{'))return value;try{const parsed=JSON.parse(value);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return value;value=parsed;}catch{return value;}}
 if(!value||typeof value!=='object')return '';
 return Object.entries(value).map(([k,v])=>k.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ')+': '+(typeof v==='object'?JSON.stringify(v):String(v??'Not stated'))).join(' · ');
}
export function acceptExtraction(raw,vendor,rfx,docs){
 const ids=new Set(rfx.lines.map(l=>l.id)),qids=new Set(rfx.questionnaire.map(q=>q.id));
 if(!Array.isArray(raw.quotes)||raw.quotes.length>90)throw Error('Extraction returned invalid quote records');
 const issues=Array.isArray(raw.issues)?raw.issues.map(String).slice(0,40):[];
 const common=raw.commonTerms??{};
 const expanded=raw.quotes.flatMap(q=>{
  if(!q||typeof q.price!=='number'||!Number.isFinite(q.price)||q.price<0)return [];
  if(ids.has(q.lineId))return [{...q,groupPly:null}];
  if(![3,5].includes(q.groupPly)||!/\bply\b/i.test(q.source?.excerpt??'')||!new RegExp('\\b'+q.groupPly+'\\s*[- ]?\\s*ply\\b','i').test(q.source.excerpt)||!matchesNumber(q.source.excerpt,q.price))return [];
  return rfx.lines.filter(l=>new RegExp('\\b'+q.groupPly+'\\s*[- ]?\\s*ply\\b','i').test(l.description)).map(l=>({...q,lineId:l.id}));
 });
 if(expanded.length>90)throw Error('Too many conflicting quote records');
 const quotes=expanded.map(q=>{
  let e=evidenceStatus(q.source,docs);
  const doc=docs.find(d=>d.name===q.source?.document);
  if(e==='text-match'&&(!matchesNumber(q.source.excerpt,q.price)||(!q.groupPly&&!norm(q.source.excerpt).includes(norm(q.lineId)))))e='unverified';
  const cs=common.source,ce=evidenceStatus(cs,docs),useCommon=sameSource(cs,q.source)&&['text-match','visual'].includes(ce);
  const out={...q,vendorId:vendor.id,sourceStatus:e,notes:String(q.notes??''),discountPct:q.discountPct??(useCommon?common.discountPct:null),discountConditional:q.discountConditional??(useCommon?common.discountConditional:false),discountEvidence:q.discountEvidence??(useCommon?cs.excerpt:null),freight:q.freight??(useCommon?common.freight:null)};
  if(out.discountPct==null&&explicitNoDiscount(doc)){out.discountPct=0;out.discountEvidence='No discount.';}
  // Source verification is necessary but not sufficient for conditional terms.
  const termsUnverified=useCommon&&ce!=='text-match';
  out.reviewRequired=q.reviewRequired===true||e!=='text-match'||termsUnverified;
  out.intrinsicReview=q.reviewRequired===true;
  if(out.reviewRequired&&!out.notes)out.notes=e==='visual'?'Check the quoted row and terms against the original file.':'Check that the quoted item and price match the original evidence.';
  return out;
 });
 const missing=rfx.lines.filter(l=>!quotes.some(q=>q.lineId===l.id)).map(l=>l.id);
 if(missing.length)issues.push('No numeric quote found for '+missing.join(', '));
 if(quotes.some(q=>!['included','per quoted unit'].includes(q.freight?.type)))issues.push('Delivery cost is missing or not quantified for one or more items.');
 if(quotes.some(q=>q.discountPct==null))issues.push('Discount terms not confirmed for one or more items.');
 const answers={};const input=Array.isArray(raw.answers)?raw.answers.map(a=>[a.questionId??a.id,a]):Object.entries(raw.answers??{});
 for(const [id,a] of input){if(!qids.has(id)||!a||typeof a!=='object')continue;const status=evidenceStatus(a.source,docs);answers[id]={value:status==='text-match'&&['pass','fail','unknown'].includes(a.value)?a.value:'unknown',proposedValue:a.value,source:a.source,sourceStatus:status};}
 return {quotes,answers,commercialTerms:readTerms(raw.commercialTerms),issues,processed:true};
}
export function makeMatrix(state){const vendors=state.vendors.filter(v=>v.processed);return comparison(state.rfx.lines,vendors,vendors.flatMap(v=>v.quotes??[]),state.fx??{});}
export const OPERATIONS=['split','single','compare_awards','coverage','quotes','issues','quality','terms'];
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
 if(plan.operation==='compare_awards'){
  const a=splitAward(matrix,eligible,required,{qualifiedOnly:false});
  const singles=eligible.map(v=>{const offers=matrix.map(r=>r.offers.find(o=>o.vendorId===v.id&&o.status==='comparable'));return {vendor:v.name,count:offers.filter(Boolean).length,total:offers.reduce((s,o)=>s+(o?.totalINR??0),0)};}).filter(x=>x.count===matrix.length).sort((a,b)=>a.total-b.total);
  const best=singles[0];
  result.title='Split purchase versus one vendor';result.columns=['Scenario','Items covered','Total INR','Complete?'];result.rows=[['Cheapest eligible vendor for each item',a.covered,money(a.subtotalINR),a.complete?'Yes':'No'],...singles.map(s=>[s.vendor,s.count,money(s.total),'Yes'])];
  result.summary=a.complete&&best?'Buying each item from the cheapest eligible vendor saves INR '+money(best.total-a.subtotalINR).toLocaleString('en-IN')+' versus '+best.vendor+' ('+((best.total-a.subtotalINR)/best.total*100).toFixed(2)+'%).':'No defensible full-cost savings comparison yet. Both scenarios must cover every selected item.';
  result.chart=a.complete&&best?[{label:'Split purchase',value:money(a.subtotalINR)},{label:best.vendor,value:money(best.total)}]:[];
  result.warnings=[a.note,...(plan.qualifiedOnly?['Only vendors passing all required quality checks were considered.']:['Quality is not a filter in this scenario. Confirm eligibility before selecting vendors.'])];
 }else if(plan.operation==='split'){
  const a=splitAward(matrix,eligible,required,{qualifiedOnly:false});result.title='Lowest comparable cost per line';result.summary=a.covered+' of '+matrix.length+' lines covered. '+(a.complete?'All selected lines have a comparable offer.':'Partial subtotal only; unawarded lines are not zero-cost.');
  result.columns=['Line','Item','Quantity','Vendor','INR/piece','Extended INR','Evidence','Exclusions'];result.rows=a.rows.map(r=>[r.lineId,r.description,r.quantity,r.offer?vn(r.offer.vendorId):'Unawarded',r.offer?.unitINR??null,money(r.offer?.totalINR),r.offer?.source?[r.offer.source.document,r.offer.source.locator,r.offer.source.excerpt].join(' • '):'',r.excluded.map(e=>vn(e.vendorId)+': '+e.reasons.join('; ')).join(' | ')]);
  result.subtotalINR=money(a.subtotalINR);result.warnings=[a.note,...(plan.qualifiedOnly?['Only vendors with evidence for all mandatory quality questions were considered.']:[])];result.chart=eligible.map(v=>({label:v.name,value:money(a.rows.filter(r=>r.offer?.vendorId===v.id).reduce((s,r)=>s+r.offer.totalINR,0))})).filter(x=>x.value>0);
 }else if(plan.operation==='single'||plan.operation==='coverage'){
  result.title=plan.operation==='single'?'Single-supplier scenarios':'Quote coverage and comparability';
  const stats=eligible.map(v=>{const offers=matrix.map(r=>r.offers.find(o=>o.vendorId===v.id));const count=offers.filter(o=>o?.status==='comparable').length;return {vendor:v,quoted:quotedCount(v.quotes,new Set(matrix.map(r=>r.line.id))),count,total:money(offers.reduce((s,o)=>s+(o?.totalINR??0),0))};});
  stats.sort((a,b)=>b.count-a.count||a.total-b.total);
  result.columns=['Vendor','Quality checks','Quoted items','Prices ready','Missing / unclear','Comparable subtotal INR','All items covered?'];result.rows=stats.map(s=>[s.vendor.name,qualified(s.vendor,required)?'Passed':'Not cleared',s.quoted,s.count,matrix.length-s.count,s.total,s.count===matrix.length?'Yes':'No']);
  result.summary='Comparable subtotal is not a full award cost unless every selected line is covered.';result.chart=stats.filter(s=>s.count===matrix.length).map(s=>({label:s.vendor.name,value:s.total}));
 }else if(plan.operation==='quality'){result.title='Quality questionnaire evidence';result.columns=['Vendor','Question','Status','Evidence'];result.rows=vendors.flatMap(v=>state.rfx.questionnaire.map(q=>[v.name,q.question,v.answers?.[q.id]?.value??'unknown',[v.answers?.[q.id]?.source?.document,v.answers?.[q.id]?.source?.locator,v.answers?.[q.id]?.source?.excerpt].filter(Boolean).join(' • ')]));result.summary=vendors.filter(v=>qualified(v,required)).length+' of '+vendors.length+' suppliers meet every required criterion.';
 }else if(plan.operation==='terms'){result.title='Commercial terms';result.columns=['Vendor','Extracted terms','Open issues'];result.rows=vendors.map(v=>[v.name,readTerms(v.commercialTerms),(v.issues??[]).join('; ')]);result.summary='Terms are extracted evidence, not a final contractual interpretation.';
 }else{result.title=plan.operation==='issues'?'Exceptions requiring review':'Line-item comparison';result.columns=['Line','Vendor','Status','INR/piece','Extended INR','Reason','Evidence'];result.rows=matrix.flatMap(r=>r.offers.filter(o=>plan.operation!=='issues'||o.status!=='comparable').map(o=>[r.line.id,vn(o.vendorId),o.status,o.unitINR??null,money(o.totalINR),(o.reasons??[]).join('; '),[o.source?.document,o.source?.locator,o.source?.excerpt].filter(Boolean).join(' • ')]));result.summary=result.rows.length+' matching records.';
 }
 if(state.vendors.some(v=>!v.processed))result.warnings.push('Some vendor responses have not been processed. Results do not include those suppliers.');
 return result;
}
