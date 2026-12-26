import {wordmark,accent} from "./receipt-logo.mjs";

// This renderer is shared by the private TEST receipt and the unpaid simulation.
// All values come from a server quote or the saved transaction, never query amounts.
const ink="0.15 0.18 0.17", muted="0.32 0.36 0.34", green="0.07 0.35 0.26";
const rust="0.63 0.25 0.18",rule="0.82 0.84 0.81",paper="0.97 0.96 0.94";
const money=n=>"$"+(n/100).toFixed(2);
export function localDate(iso){
 const d=new Date(iso);
 if(!Number.isFinite(d.getTime()))return "Fecha por confirmar";
 return new Intl.DateTimeFormat("es-EC",{timeZone:"America/Guayaquil",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(d).replace(/\s+/g," ");
}
// Keep streams ASCII, so byte offsets in the PDF xref equal string lengths.
function literal(value){
 return String(value).normalize("NFC").replace(/[–—]/g,"-").replace(/[‘’]/g,"'").replace(/[“”]/g,'"')
  .replace(/[^\x20-\x7e\xa0-\xff]/gu," ").replace(/[()\\\xa0-\xff]/g,c=>"\\"+c.charCodeAt(0).toString(8).padStart(3,"0"));
}
function documentPDF(streams){
 const fonts=["Helvetica","Helvetica-Bold","Times-Roman"].map(name=>"<< /Type /Font /Subtype /Type1 /BaseFont /"+name+" /Encoding /WinAnsiEncoding >>");
 const kids=streams.map((_,i)=>(6+i*2)+" 0 R").join(" ");
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids ["+kids+"] /Count "+streams.length+" >>",...fonts];
 for(const stream of streams){
  objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents "+(objects.length+2)+" 0 R >>",
   "<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream");
 }
 let out="%PDF-1.4\n",xref="0000000000 65535 f \n";
 objects.forEach((obj,i)=>{xref+=String(out.length).padStart(10,"0")+" 00000 n \n";out+=(i+1)+" 0 obj\n"+obj+"\nendobj\n"});
 const count=objects.length+1;
 return out+"xref\n0 "+count+"\n"+xref+"trailer\n<< /Size "+count+" /Root 1 0 R >>\nstartxref\n"+out.length+"\n%%EOF\n";
}
export function receiptPDF(r){
 const test=!!r.provider, pages=[],rows=r.lines;
 const pickup=r.mode==="retiro";
 const title=test?"Comprobante de pago":"Comprobante de simulación";
 const steps=test?["Pago confirmado","En preparación",pickup?"Listo para retiro":"En camino",pickup?"Retirado":"Entregado"]:
  ["Simulación","Fabricación","Control de calidad",pickup?"Listo para retiro":"Entrega prevista",pickup?"Retirado":"Entregado"];
 let ops;
 const rect=(x,y,w,h,c)=>ops.push(c+" rg "+x+" "+(842-y-h)+" "+w+" "+h+" re f");
 const line=(x,y,x2,y2,c=rule,w=0.7)=>ops.push(c+" RG "+w+" w "+x+" "+(842-y)+" m "+x2+" "+(842-y2)+" l S");
 const text=(x,y,s,size=11,font=1,color=ink,fit=0)=>{
  // Scale long catalog names inside the description column, keeping totals separate.
  const width=Array.from(String(s)).reduce((a,c)=>a+(/[ .,'ilI]/.test(c)?.29:/[mwMW@]/.test(c)?.94:/[A-ZÁÉÍÓÚÑ]/.test(c)?.76:.59),0)*size;
  const scale=fit&&width>fit?Math.floor(100*fit/width):100;
  ops.push("BT /F"+font+" "+size+" Tf "+scale+" Tz "+color+" rg "+x+" "+(842-y)+" Td ("+literal(s)+") Tj ET");
 };
 const number=(x,y,s,size=11,font=1,c=ink)=>text((x-size*(s.length*.556-(s.includes(".")?.278:0))).toFixed(2),y,s,size,font,c);
 const cap=(x,y,s)=>text(x,y,s,8.5,2,muted);
 const dot=(x,y,r,c)=>{
  const k=r*.5523;
  ops.push(c+" rg "+[x+r,y,"m",x+r,y+k,x+k,y+r,x,y+r,"c",x-k,y+r,x-r,y+k,x-r,y,"c",x-r,y-k,x-k,y-r,x,y-r,"c",x+k,y-r,x+r,y-k,x+r,y,"c f"].join(" "));
 };
 // Leave the whole totals and tracking block together on the final page.
 const groups=[];let start=0;
 while(rows.length-start>10){const count=Math.min(16,rows.length-start-4);groups.push(rows.slice(start,start+count));start+=count}
 groups.push(rows.slice(start));
 groups.forEach((items,index)=>{
  const last=index===groups.length-1;
  ops=[];
  rect(0,0,595,5,rust);
  ops.push("q 0.078 0 0 -0.078 40 803 cm "+ink+" rg "+wordmark+" f "+rust+" rg "+accent+" f Q");
  rect(439,43,116,23,paper);text(452,58,"MODO PRUEBA",10,2,rust);
  line(40,94,555,94);
  text(40,134,title,30,3);
  text(41,157,localDate(r.date)+"   ·   Cuenca, Ecuador",10.5,1,muted);
  rect(40,179,515,73,"0.91 0.95 0.92");
  dot(67,626,12,green);line(61,216,65,220,"1 1 1",1.7);line(65,220,73,211,"1 1 1",1.7);
  text(91,211,test?"Pago TEST confirmado":"Simulación completada",14,2,green);
  text(91,230,test?"PayPhone   ·   Transacción "+r.provider:"Sin transacción de PayPhone",10,1,green);
  text(476,201,"TOTAL USD",9,2,green);number(538,232,money(r.total),25,2,green);
  cap(40,280,"REFERENCIA");text(119,280,r.ref,10.5,1,ink,415);
  rect(40,301,515,28,paper);
  cap(50,319,"CANT.");cap(100,319,"PRODUCTO");cap(361,319,"PRECIO UNIT.");cap(497,319,"IMPORTE");
  const height=last?Math.min(42,Math.floor(183/items.length)):26;
  let y=329;
  for(const item of items){
   const baseline=y+Math.floor(height/2)+4;
   text(56,baseline,item.qty,11,2);
   text(100,baseline,item.model+"  ·  "+item.variant,10.5,2,ink,238);
   number(423,baseline,money(item.unit),10.5);
   number(544,baseline,money(item.line),10.5,2);
   y+=height;line(40,y,555,y);
  }
  if(last){
   y+=27;
   cap(40,y,pickup?"RETIRO DE PRUEBA":"ENTREGA DE PRUEBA");
   text(40,y+22,pickup?"Fábrica de Turi":r.address||"Destino por confirmar",11,2,ink,218);
   text(40,y+40,pickup?"Sector San Pedro":r.service||"Entrega a domicilio",10.5,1,muted,220);
   text(40,y+67,"Impuestos incluidos",10,2,ink);
   text(40,y+85,"Base "+money(r.tax.base)+"   ·   IVA "+money(r.tax.tax),10,1,muted);
   for(const [i,[name,value]] of [["Muebles con IVA",r.merchandise],[pickup?"Retiro en Turi":"Envío",r.shipping],["Servicios",r.extras]].entries()){
    text(323,y+i*21,name,10.5);number(544,y+i*21,money(value),10.5);
   }
   line(323,y+55,555,y+55);text(323,y+77,"Total USD",12,2);number(544,y+77,money(r.total),14,2,green);
   y=Math.max(609,y+124);
   line(40,y,555,y);text(40,y+29,"Seguimiento de prueba",14,2);
   const gap=407/(steps.length-1),level=y+60;
   line(93,level,500,level,rule,1.5);
   if(r.stage)line(93,level,93+r.stage*gap,level,green,1.5);
   steps.forEach((name,i)=>{
    const x=93+i*gap,done=i<=r.stage;
    dot(x,842-level,9,done?green:paper);
    text(x-2.8,level+3.4,i+1,10,2,done?"1 1 1":muted);
    const w=name.split("").reduce((a,c)=>a+(/[ il]/.test(c)?.26:/[mM]/.test(c)?.84:.53),0);
    text(x-w*4.6,level+26,name,9.2,done?2:1,done?green:muted);
   });
  }else text(40,y+24,"El detalle continúa en la siguiente página.",10,1,muted);
  line(40,777,555,777);
  text(40,799,"Documento de prueba. Sin cobro ni pedido real. Sin validez tributaria.",10,1,muted);
  text(509,799,(index+1)+"  /  "+groups.length,10,2,muted);
  pages.push(ops.join("\n"));
 });
 return documentPDF(pages);
}
