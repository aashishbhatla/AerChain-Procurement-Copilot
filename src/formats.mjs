import {inflateRawSync} from 'node:zlib';
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const unxml=s=>s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,x)=>{if(x[0]==='#'){const n=x[1].toLowerCase()==='x'?parseInt(x.slice(2),16):Number(x.slice(1));return n>=0&&n<=0x10ffff?String.fromCodePoint(n):''}return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[x]??'';});
function crc32(b){let c=0xffffffff;for(const n of b){c^=n;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
export function zip(entries){
 let offset=0,locals=[],centrals=[];
 for(const [name,data] of Object.entries(entries)){
  const n=Buffer.from(name),b=Buffer.from(data),crc=crc32(b),l=Buffer.alloc(30),c=Buffer.alloc(46);
  l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(b.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(b.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  locals.push(l,n,b);centrals.push(c,n);offset+=l.length+n.length+b.length;
 }
 const central=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(entries).length,8);end.writeUInt16LE(Object.keys(entries).length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,central,end]);
}
const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const rel=(type,target)=>decl+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/'+type+'" Target="'+target+'"/></Relationships>';
const ct=(part,type)=>decl+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="'+part+'" ContentType="'+type+'"/></Types>';
export function xlsx(rows){
 const sheet=decl+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+xml(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';
 let types=ct('/xl/workbook.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml').replace('</Types>','<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
 return zip({'[Content_Types].xml':types,'_rels/.rels':rel('officeDocument','xl/workbook.xml'),'xl/workbook.xml':decl+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Supplier rates" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':rel('worksheet','worksheets/sheet1.xml'),'xl/worksheets/sheet1.xml':sheet});
}
export function docx(paragraphs){return zip({'[Content_Types].xml':ct('/word/document.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'),'_rels/.rels':rel('officeDocument','word/document.xml'),'word/document.xml':decl+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs.map(t=>'<w:p><w:r><w:t xml:space="preserve">'+xml(t)+'</w:t></w:r></w:p>').join('')+'<w:sectPr/></w:body></w:document>'});}
export function pdf(lines){
 const clean=t=>String(t).replaceAll('×','x').replace(/[^\x20-\x7E]/g,'?').replace(/[\\()]/g,'\\$&');
 const pages=[];for(let i=0;i<lines.length;i+=40)pages.push(lines.slice(i,i+40));
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 const ids=[];
 for(const page of pages){const id=objects.length+1;ids.push(id);const commands='BT /F1 10 Tf 40 760 Td 15 TL '+page.map((t,i)=>(i?'T* ':'')+'('+clean(t)+') Tj').join('\n')+' ET';objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(id+1)+' 0 R >>','<< /Length '+Buffer.byteLength(commands)+' >>\nstream\n'+commands+'\nendstream');}
 objects[1]='<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(i=>i+' 0 R').join(' ')+'] >>';
 let out='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(out));out+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}const off=Buffer.byteLength(out);out+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+off+'\n%%EOF\n';return Buffer.from(out);
}
function unzipOffice(bytes){
 if(bytes.length>1500000)throw Error('Office document exceeds 1.5 MB');
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50){end=i;break;}if(end<0)throw Error('Invalid Office archive');
 const count=bytes.readUInt16LE(end+10);if(count>150)throw Error('Too many archive entries');
 let p=bytes.readUInt32LE(end+16),total=0;const result={};
 for(let i=0;i<count;i++){
  if(p+46>bytes.length||bytes.readUInt32LE(p)!==0x02014b50)throw Error('Invalid archive directory');
  const method=bytes.readUInt16LE(p+10),compressed=bytes.readUInt32LE(p+20),size=bytes.readUInt32LE(p+24),nl=bytes.readUInt16LE(p+28),extra=bytes.readUInt16LE(p+30),comment=bytes.readUInt16LE(p+32),local=bytes.readUInt32LE(p+42);
  const name=bytes.subarray(p+46,p+46+nl).toString();p+=46+nl+extra+comment;
  if(!/^word\/(document|footnotes|endnotes)\.xml$|^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(name))continue;
  total+=size;if(total>2000000||local+30>bytes.length||bytes.readUInt32LE(local)!==0x04034b50)throw Error('Unsafe archive');
  const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);if(start+compressed>bytes.length)throw Error('Invalid archive data');
  const raw=bytes.subarray(start,start+compressed),out=method===0?raw:method===8?inflateRawSync(raw,{maxOutputLength:2000000}):null;
  if(!out||out.length!==size)throw Error('Unsupported archive compression');result[name]=out.toString('utf8');
 }
 return result;
}
const texts=(str,tag)=>Array.from(str.matchAll(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','g')),m=>unxml(m[1].replace(/<[^>]*>/g,'')));
export function parseOffice(bytes,extension){
 const a=unzipOffice(bytes);
 if(extension==='docx'){if(!a['word/document.xml'])throw Error('No document body');return Object.entries(a).map(([name,data])=>name+'\n'+Array.from(data.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g),(m,i)=>'Paragraph '+(i+1)+': '+texts(m[0],'w:t').join('')).join('\n')).join('\n');}
 const shared=Array.from((a['xl/sharedStrings.xml']??'').matchAll(/<si(?:\s[^>]*)?>[\s\S]*?<\/si>/g),m=>texts(m[0],'t').join(''));
 const sheets=Object.entries(a).filter(([n])=>n.startsWith('xl/worksheets/'));if(!sheets.length)throw Error('No worksheets');
 return sheets.map(([name,data])=>name+'\n'+Array.from(data.matchAll(/<row(?:\s[^>]*)?>[\s\S]*?<\/row>/g),(m,i)=>'Row '+(i+1)+': '+Array.from(m[0].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g),c=>{const v=texts(c[2],'v')[0];return c[1].includes('t="s"')?shared[Number(v)]??'':c[1].includes('t="inlineStr"')?texts(c[2],'t').join(''):v??'';}).join(' | ')).join('\n')).join('\n');
}
