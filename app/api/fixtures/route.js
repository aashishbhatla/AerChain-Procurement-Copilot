import {SUPPLIERS,sourceLines,quoteRows,qualityText,commercial,emailText} from '../../../src/demo.mjs';
import {xlsx,docx,pdf} from '../../../src/formats.mjs';
import {validRFx} from '../../../src/workflow.mjs';
export const runtime='nodejs';
export async function POST(req){
 try{
  const raw=await req.text();if(raw.length>120000)return Response.json({error:'Request too large'},{status:413});
  const {rfx,vendorId}=JSON.parse(raw);const d=validRFx(rfx);const v=SUPPLIERS.find(s=>s.id===vendorId);if(!v)throw Error('Unknown vendor');
  const lines=d.lines;let doc;
  if(v.format==='xlsx'){
   const rows=quoteRows(v.id,lines).map(r=>[r[2],r[4],r[0],r[3],r[1]]);
   doc={name:v.filename,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',base64:xlsx([[v.name+' rate sheet'],['Rate','Basis','Item reference','Currency','Description'],...rows,[commercial(v.id)]]).toString('base64')};
  }else if(v.format==='pdf'){
   const content=sourceLines(v.id,lines);
   doc={name:v.filename,mimeType:'application/pdf',base64:pdf(content).toString('base64')};
  }else if(v.format==='docx'){
   doc={name:v.filename,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',base64:docx(sourceLines(v.id,lines)).toString('base64')};
  }else if(v.format==='png'){
   doc={name:v.filename,mimeType:'image/png',photoLines:sourceLines(v.id,lines)};
  }else{doc={name:v.filename,mimeType:'text/plain',text:emailText(lines)};}
  return Response.json({documents:[doc,{name:v.id+'-quality-declaration.txt',mimeType:'text/plain',text:qualityText(v.id,d.questionnaire)}],message:'Simulated incoming email on day '+v.day+'. All documents are fictional.'});
 }catch(e){return Response.json({error:e.message||'Could not generate sample documents'},{status:400})}
}
