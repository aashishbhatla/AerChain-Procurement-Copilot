export const SUPPLIERS=[
{id:'V01',name:'Kraftline Packaging',format:'xlsx',filename:'Kraftline-rates.xlsx',day:1},
{id:'V02',name:'Blue Ridge Cartons',format:'pdf',filename:'Blue-Ridge-quotation.pdf',day:3},
{id:'V03',name:'Evergreen Corrugates',format:'docx',filename:'Evergreen-commercial-offer.docx',day:5},
{id:'V04',name:'Atlas Board Works',format:'png',filename:'Atlas-phone-rate-card.png',day:7},
{id:'V05',name:'Northstar Packaging',format:'email',filename:'Northstar-email.txt',day:9}
];
const dims=[[200,150,120],[250,180,140],[300,200,160],[300,250,200],[350,250,200],[400,300,200],[400,300,250],[450,300,250],[450,350,300],[500,350,300],[500,400,350],[550,400,350],[600,400,400],[600,450,400],[650,450,450]];
export const DEMO_LINES=Array.from({length:30},(_,i)=>{
 const ply=i<15?3:5; const [l,w,h]=dims[i%15];
 return {id:'PK-'+String(i+1).padStart(3,'0'),description:ply+'-ply RSC carton '+l+' × '+w+' × '+h+' mm',ply,quantity:24000+((i*7)%9)*2500,unit:'piece',weightKg:Math.round((0.22+(i%15)*.045+(ply===5?.25:0))*1000)/1000,weightEvidence:'Fictional buyer specification for PK-'+String(i+1).padStart(3,'0')};
});
export const QUESTIONS=[{id:'Q1',question:'Valid quality management certification provided?',required:true},{id:'Q2',question:'Meets specified minimum edge crush strength?',required:true},{id:'Q3',question:'Can supply documented batch-level quality traceability?',required:true},{id:'Q4',question:'Recycled content at least 70%?',required:false}];
export const BRIEF={scope:'Annual supply of corrugated shipping cartons to a fictional distribution business, delivered to one warehouse in Noida.',lines:DEMO_LINES,questionnaire:QUESTIONS,terms:'Quote in any currency or unit. Specify freight, discounts, tax, lead time and payment terms. Evaluation compares pre-tax delivered cost in INR. All quantities and weights are fictional buyer inputs.',clarifyingQuestions:[]};
export function quoteRows(id,lines){
 const idx=SUPPLIERS.findIndex(v=>v.id===id);
 return lines.filter((l,i)=>idx!==2||![4,16,28].includes(i)).map((l,i)=>{
  const base=18+(l.ply===5?14:0)+(i%15)*2.25+((i*7+idx*11)%9-4)*.6+idx*.55;
  if(idx===1)return [l.id,l.description,(base*100/85).toFixed(2),'USD','100 pieces'];
  if(idx===3)return [l.id,l.description,(base*100).toFixed(2),'INR','100 pieces'];
  return [l.id,l.description,base.toFixed(2),'INR','piece'];
 });
}
export function qualityText(id,questions=QUESTIONS){
 const failed=id==='V04',missing=id==='V05';
 return 'Fictional supporting quality declaration | '+id+'\n'+questions.map(q=>q.id+' | '+q.question+' | '+(missing?'UNKNOWN - supporting evidence not supplied':failed&&q.id==='Q2'?'FAIL - test result below required strength':'PASS - sample supporting declaration provided')).join('\n')+'\nAll certifications and declarations in this demo are simulated; not actual supplier certificates.';
}
export function commercial(id){
 return ({V01:'Freight included. No discount. Lead time 12 days. Payment net 30 days. GST excluded.',V02:'Freight included. Lead time 16 days. Payment net 45 days. GST excluded. FOOTNOTE: unconditional 3% discount on all quoted rates.',V03:'Freight included in the unit rates; no discount. Delivery within 10 days of order; payment net 30 days; GST excluded.',V04:'Freight included. No discount. Lead time 8 days. Payment net 30 days. GST excluded.',V05:'Freight extra, amount unspecified. Rest same as last year; historical agreement not provided. No discount stated. GST status unspecified.'})[id];
}
export function emailText(lines){return 'Subject: Re: corrugated carton enquiry\nDear Buyer,\nINR 42/kg for the 5-ply, INR 38/kg for the 3-ply, rest same as last year, freight extra. Please confirm quantities. Regards, Northstar Packaging.\n'+commercial('V05');}
export function sourceLines(id,lines){return [SUPPLIERS.find(x=>x.id===id).name+' | Fictional quote','Item | Description | Rate | Currency | Unit',...quoteRows(id,lines).map(r=>r.join(' | ')),commercial(id)];}
