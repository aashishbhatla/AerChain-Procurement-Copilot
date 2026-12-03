import {requestAI,AIUnavailable} from '../../../src/ai.mjs';
import {parseOffice} from '../../../src/formats.mjs';
import {validRFx,applyDraftResponse,acceptExtraction,analysePlan,OPERATIONS} from '../../../src/workflow.mjs';
import {SUPPLIERS} from '../../../src/demo.mjs';
export const runtime='nodejs';
export const maxDuration=60;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function limitedBody(req){
 const reader=req.body?.getReader();if(!reader)throw new AIUnavailable('Request body required',400);
 let n=0;const chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2500000){await reader.cancel();throw new AIUnavailable('Request exceeds 2.5 MB',413);}chunks.push(value);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function prep(d){
 if(!d||typeof d.name!=='string'||d.name.length>200)throw new AIUnavailable('Invalid document',400);
 const extension=d.name.split('.').at(-1).toLowerCase();
 if(typeof d.text==='string'){if(d.text.length>180000)throw new AIUnavailable('Text too large',413);return {name:d.name,text:d.text};}
 if(typeof d.base64!=='string'||d.base64.length>1700000||!/^[A-Za-z0-9+/=]+$/.test(d.base64))throw new AIUnavailable('Invalid or oversized file',400);
 if(['xlsx','docx'].includes(extension))return {name:d.name,text:parseOffice(Buffer.from(d.base64,'base64'),extension)};
 if(['pdf','png','jpeg','jpg'].includes(extension))return {name:d.name,mimeType:extension==='pdf'?'application/pdf':extension==='png'?'image/png':'image/jpeg',base64:d.base64};
 if(['txt','csv','eml'].includes(extension))return {name:d.name,text:Buffer.from(d.base64,'base64').toString('utf8')};
 throw new AIUnavailable('Use XLSX, DOCX, PDF, PNG, JPG, TXT, CSV or EML',400);
}
export async function POST(req){
 try{
  const b=await limitedBody(req);
  if(b.syntheticOnly!==true)return json({error:'Confirm you are using only fictional or non-sensitive demo data.'},400);
  if(b.action==='draft'){
   if(typeof b.message!=='string'||!b.message.trim()||b.message.length>10000)return json({error:'Describe your procurement requirement (up to 10,000 characters).'},400);
   const existing=b.existingDraft?validRFx(b.existingDraft):null;
   const current=existing?{scope:existing.scope,terms:existing.terms,questionnaire:existing.questionnaire,lines:existing.lines.map(({id,description,quantity,weightKg,ply})=>({id,description,quantity,weightKg,ply}))}:null;
   const result=await requestAI({action:'draft',context:{buyerRequest:b.message,existingDraft:current,outputInstructions:'Return compact JSON with scope, terms, questionnaire (each id, question, required boolean), clarifyingQuestions, lineMode. Choose lineMode keep when existing items remain unchanged (omit lines), edit when changing existing descriptions/quantities/weights (lineEdits array of id and changed fields only), or replace when creating a new list or adding/removing items (lines array of complete id, description, quantity, weightKg, ply if explicitly 3 or 5). If no existing list, replace is mandatory. Do not omit any requested changes. Max 30 distinct items; use positive quantities; unknown weights null. For fictional proposed specifications make that clear. Do not repeat an unchanged existing list. Keep terms and questions concise.'}});
   return json({draft:applyDraftResponse(result,existing)});
  }
  if(b.action==='extract'){
   const rfx=validRFx(b.rfx),vendor=SUPPLIERS.find(v=>v.id===b.vendorId);if(!vendor||!Array.isArray(b.documents)||!b.documents.length||b.documents.length>4)return json({error:'Select a vendor and 1–4 documents.'},400);
   const docs=b.documents.map(prep);
   if(new Set(docs.map(d=>d.name)).size!==docs.length)return json({error:'Source file names must be unique.'},400);
   const raw=await requestAI({action:'extract',context:{rfx,vendor,outputInstructions:'Return JSON with quotes array, commonTerms object, answers object keyed by questionnaire ID, commercialTerms string, issues array. Use compact output: omit unquoted lines entirely, not even null placeholders. For an explicit common price by ply (e.g. 3-ply or 5-ply), emit a single record with groupPly numeric 3 or 5 instead of repeating line IDs; quote the exact source phrase containing both ply and price. For ordinary quotes return lineId, price, currency, unit, source, reviewRequired. Use commonTerms {discountPct,discountConditional,freight:{type,amount},source:{document,locator,excerpt}} only for explicitly document-wide terms; quote the source. Individual rows may override if specifically stated. Do not repeat identical commercial fields across all rows. Missing freight or last-year terms are issues, not a reason to omit an explicit numeric rate. Currency INR or USD, unit piece, 100 pieces, kg or unknown. Freight type included, per quoted unit, extra or unknown; amount null if unknown. Discount 0 only when explicitly stated no discount; otherwise null if unknown. Preserve precise numeric values; for 100 pieces do not divide. Each source.document must be exactly the original file name, locator a page/row/paragraph/line, excerpt a verbatim continuous excerpt from that source (for Office use the provided row text). For visual sources transcribe exactly. Do not invent pass answers. Report unknown/uncertain values and missing rows in issues.'},documents:docs});
   return json({extraction:acceptExtraction(raw,vendor,rfx,docs)});
  }
  if(b.action==='analyse'){
   const rfx=validRFx(b.state?.rfx??{}),vs=b.state?.vendors;
   if(!Array.isArray(vs)||vs.length>5||vs.some(v=>!SUPPLIERS.some(s=>s.id===v.id)))return json({error:'Invalid comparison data'},400);
   if(typeof b.question!=='string'||!b.question.trim()||b.question.length>1500)return json({error:'Enter a procurement question.'},400);
   const state={...b.state,rfx:{...rfx,lines:rfx.lines.map(l=>({...l,weightEvidence:b.state.rfx.lines.find(x=>x.id===l.id)?.weightEvidence??null}))},vendors:vs};
   const result=await requestAI({action:'analyse',context:{question:b.question,availableOperations:{split:'cheapest eligible vendor for each requested line',single:'rank suppliers by full coverage then comparable subtotal',compare_awards:'compare cheapest eligible split purchase against best complete single vendor, calculate savings only for equal full coverage',coverage:'quoted vs comparable lines',quotes:'line-item prices and evidence',issues:'unresolved quotes and exceptions',quality:'questionnaire evidence',terms:'commercial terms'},vendors:vs.filter(v=>v.processed).map(v=>({id:v.id,name:v.name,commercialTerms:v.commercialTerms,issues:v.issues})),lines:rfx.lines.map(l=>({id:l.id,description:l.description,quantity:l.quantity})),instructions:'Do not calculate or answer the question yourself. Translate into one supported operation. A question asking both split and single or savings uses compare_awards. If multiple other independent intents are requested, clarify instead of silently dropping one. Return {"operation":"split|single|compare_awards|coverage|quotes|issues|quality|terms","vendorIds":[],"lineIds":[],"qualifiedOnly":false,"clarification":""}. Empty arrays mean all. If unsupported or unclear, set operation to "clarify" and ask a focused question. Do not ignore requested filters or constraints; if unsupported ask for clarification. Use exact IDs.'}});
   const plan=typeof result.analysisPlan==='object'?result.analysisPlan:result;
   if(typeof plan.qualifiedOnly!=='boolean'&&OPERATIONS.includes(plan.operation))return json({error:'AI did not return a valid analysis plan. Please rephrase.'},422);
   return json({plan,answer:analysePlan(plan,state)});
  }
  return json({error:'Unknown action'},400);
 }catch(e){return json({error:e instanceof AIUnavailable?e.message:'Request could not be completed: '+String(e.message||'Invalid input').slice(0,180)},e instanceof AIUnavailable?e.status:400);}
}
