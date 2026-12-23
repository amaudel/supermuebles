import {isAdmin,page} from "./payphone-probe.mjs";
const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev",ORIGIN="https://"+HOST;
export const SETTINGS="/api/admin/configuracion-entrega";
export const DEFAULT={revision:"initial",freeShipping:false,iva:15,production:8,transit:3,terms:"",cities:{cuenca:{mode:"zones",fee:null},quito:{mode:"quote",fee:null},guayaquil:{mode:"quote",fee:null},otro:{mode:"quote",fee:null}},zones:[{max:5,fee:null},{max:12,fee:null},{max:25,fee:null}],inside:null,assembly:null};
const TABLE="payphone_test_delivery_settings";
const schema="CREATE TABLE IF NOT EXISTS "+TABLE+" (id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL, config TEXT NOT NULL, updated_at TEXT NOT NULL)";
export async function readSettings(db){
 try{const row=await db.prepare("SELECT revision,config FROM "+TABLE+" WHERE id=1").first();if(!row)return structuredClone(DEFAULT);return {...DEFAULT,...JSON.parse(row.config),revision:row.revision};}
 catch(e){if(/no such table/i.test(String(e)))return structuredClone(DEFAULT);throw e;}
}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dollars=n=>n===null?"":(n/100).toFixed(2);
const money=v=>{if(v==="")return null;if(typeof v!=="string"||!/^\d{1,4}(?:\.\d{1,2})?$/.test(v))throw Error("Importe inválido");return Math.round(Number(v)*100);};
const integer=(v,min,max)=>{if(typeof v!=="string"||!/^\d{1,3}$/.test(v)||+v<min||+v>max)throw Error("Número inválido");return +v;};
const cities={cuenca:"Cuenca",quito:"Quito",guayaquil:"Guayaquil",otro:"Otras ciudades"};
function fromForm(f){
 const s={freeShipping:f.get("freeShipping")==="yes",iva:integer(f.get("iva"),0,25),production:integer(f.get("production"),0,180),transit:integer(f.get("transit"),1,90),terms:String(f.get("terms")??"").trim(),cities:{},zones:[],inside:money(f.get("inside")),assembly:money(f.get("assembly"))};
 if(s.terms.length>500)throw Error("Condiciones demasiado largas");
 for(const key of Object.keys(cities)){
  const mode=f.get(key+"-mode"),fee=money(f.get(key+"-fee"));
  if(!["quote","fixed",...(key==="cuenca"?["zones"]:[])].includes(mode)||mode==="fixed"&&fee===null)throw Error("Selecciona una tarifa válida");
  s.cities[key]={mode,fee};
 }
 for(let i=1;i<=3;i++){const max=integer(f.get("z"+i+"max"),1,250),fee=money(f.get("z"+i+"fee"));if(i>1&&max<=s.zones[i-2].max)throw Error("Las zonas deben ser crecientes");s.zones.push({max,fee});}
 return s;
}
export function configuredDelivery(x,s){
 const waiting=reason=>({available:false,cents:null,reason});
 if(x.mode==="retiro"&&!x.custom)return {available:true,cents:0,services:0,label:"Retiro en Turi"};
 if(x.mode!=="envio"||x.special||x.custom)return waiting("Requiere cotización: selección o entrega especial.");
 const c=Object.prototype.hasOwnProperty.call(s.cities,x.city)?s.cities[x.city]:null;
 if(!c)return waiting("Requiere cotización de destino.");
 const extra=x.service==="puerta"?0:x.service==="interior"?s.inside:x.service==="armado"?s.assembly:null;
 if(extra===null)return waiting(s.freeShipping?"Envío gratis; servicios adicionales por cotizar.":"Requiere cotización de servicios adicionales.");
 if(s.freeShipping)return {available:true,cents:0,services:extra,label:"Envío gratis en compra online"};
 if(c.mode==="quote")return waiting("Requiere cotización de flete.");
 if(c.mode==="fixed")return {available:true,cents:c.fee,services:extra,label:"Tarifa configurada de prueba"};
 if(c.mode!=="zones"||x.city!=="cuenca")return waiting("Requiere cotización de destino.");
 if(!String(x.lat??"").trim()||!String(x.lon??"").trim())return waiting("Requiere coordenadas de prueba.");
 const lat=Number(x.lat),lon=Number(x.lon);
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return waiting("Coordenadas inválidas.");
 const rad=n=>n*Math.PI/180, a=Math.sin(rad(lat+2.9472789)/2)**2+Math.cos(rad(-2.9472789))*Math.cos(rad(lat))*Math.sin(rad(lon+78.9971495)/2)**2;
 const d=2*6371*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a)))),z=s.zones.find(z=>d<=z.max);
 if(!z||z.fee===null)return waiting("Requiere cotización: cobertura o tarifa no definida.");
 return {available:true,cents:z.fee,services:extra,label:"Tarifa por zona ("+d.toFixed(1)+" km en línea recta)"};
}
export function checkConfiguredQuote(payload,s){
 if(s.freeShipping&&payload.shipping!==0)throw Error("Las compras en línea tienen envío gratis.");
 if(payload.revision!==s.revision)throw Error("Actualiza el checkout: cambiaron las condiciones.");
 const d=configuredDelivery({...payload.delivery,mode:payload.mode,city:payload.city},s);
 if(d.available&&(d.cents!==payload.shipping||d.services!==payload.services))throw Error("El importe no coincide con la tarifa configurada.");
}
export function taxSplit(total,s){const base=Math.round(total*100/(100+s.iva));return {base,tax:total-base,exempt:0};}
export async function deliverySettings(request,env){
 const u=new URL(request.url);if(u.hostname!==HOST||u.pathname.replace(/\/$/,"")!==SETTINGS)return null;
 if(!await isAdmin(request,env))return page("Acceso reservado",'<p>Solo administradores.</p><a class="btn" href="/admin/">Entrar al panel</a>',401);
 if(request.method==="POST"){
  if(request.headers.get("Origin")!==ORIGIN||Number(request.headers.get("Content-Length")||0)>8000)return page("Solicitud no autorizada","",403);
  try{
   const f=await request.formData();if(f.get("test")!=="yes")throw Error("Confirma modo TEST");
   const config=fromForm(f),current=await readSettings(env.DB);
   if(f.get("revision")!==current.revision)return page("Configuración modificada",'<p>Otro administrador guardó cambios. Vuelve a abrir el panel.</p><a href="'+SETTINGS+'">Volver</a>',409);
   await env.DB.prepare(schema).run();
   const revision=crypto.randomUUID(),at=new Date().toISOString(),json=JSON.stringify(config);
   const r=await env.DB.prepare("INSERT INTO "+TABLE+" (id,revision,config,updated_at) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,config=excluded.config,updated_at=excluded.updated_at WHERE revision=?").bind(revision,json,at,current.revision).run();
   if(r.meta?.changes!==1)return page("Configuración modificada",'<a href="'+SETTINGS+'">Volver</a>',409);
   return new Response(null,{status:303,headers:{Location:SETTINGS+"?guardado=1","Cache-Control":"no-store"}});
  }catch{return page("No se guardaron los cambios",'<p>Revisa los montos, las zonas (orden ascendente) y los plazos. Un importe vacío significa cotización; cero significa gratis.</p><a href="'+SETTINGS+'">Volver</a>',400);}
 }
 if(request.method!=="GET")return page("Método no permitido","",405);
 try{
  const s=await readSettings(env.DB),num=(name,value,min,max)=>'<input name="'+name+'" type="number" required min="'+min+'" max="'+max+'" value="'+esc(value)+'" style="width:100%;padding:9px;border:1px solid #c7bcae;border-radius:6px">',price=(name,fee)=>'<input name="'+name+'" type="number" min="0" max="9999.99" step=".01" value="'+esc(dollars(fee))+'" placeholder="Por cotizar" style="width:100%;padding:9px;border:1px solid #c7bcae;border-radius:6px">';
  const city=Object.keys(cities).map(k=>'<fieldset style="margin-block:14px;border:1px solid #d9d1c5;border-radius:8px"><legend>'+cities[k]+'</legend><label>Modalidad<select name="'+k+'-mode" style="display:block;width:100%;padding:10px">'+["quote","fixed",...(k==="cuenca"?["zones"]:[])].map(m=>'<option value="'+m+'"'+(s.cities[k].mode===m?' selected':'')+'>'+({quote:"Cotización individual",fixed:"Tarifa fija (0 = gratis)",zones:"Zonas por distancia"})[m]+'</option>').join("")+'</select></label><label>Tarifa fija USD '+price(k+"-fee",s.cities[k].fee)+'</label></fieldset>').join("");
  const zones=s.zones.map((z,i)=>'<fieldset style="border:1px solid #d9d1c5;border-radius:8px"><legend>Zona '+(i+1)+'</legend><label>Hasta km '+num("z"+(i+1)+"max",z.max,1,250)+'</label><label>Tarifa USD '+price("z"+(i+1)+"fee",z.fee)+'</label></fieldset>').join("");
  const body=(u.searchParams.get("guardado")==="1"?'<p style="color:#176448;font-weight:700">Configuración guardada. Se aplica a nuevas pruebas.</p>':"")+'<p>Define reglas de entrega sin cambiar código. Las tarifas son exclusivamente TEST. Los pedidos y cotizaciones ya registrados conservan sus importes.</p><form method="post" action="'+SETTINGS+'"><input type="hidden" name="revision" value="'+esc(s.revision)+'"><h2>Política de envío online</h2><label><input type="checkbox" name="freeShipping" value="yes"'+(s.freeShipping?' checked':'')+'> Envío gratis para compras en línea.</label><p>Al activarla, el flete de todas las ciudades es $0. Las tarifas inferiores quedan guardadas pero no se cobran. Los servicios adicionales pueden cotizarse por separado; no se modifica ninguna cotización anterior.</p><h2>Entrega por ciudad</h2><p>Retiro en Turi sin costo. Si desactivas el envío gratis, puedes elegir tarifa fija, por zonas o cotización individual.</p>'+city+'<h2>Zonas de Cuenca</h2><p>Distancia en línea recta desde Turi; no rutas de conducción. Solo aplica con modalidad Zonas.</p>'+zones+'<h2>Servicios y plazos</h2><label>Entrega al interior '+price("inside",s.inside)+'</label><label>Armado o instalación '+price("assembly",s.assembly)+'</label><p>Escaleras y maniobras especiales siempre requieren cotización.</p><label>Fabricación (días orientativos) '+num("production",s.production,0,180)+'</label><label>Entrega (días orientativos) '+num("transit",s.transit,1,90)+'</label><label>Condiciones de entrega<textarea maxlength="500" name="terms" rows="4" style="width:100%;padding:9px">'+esc(s.terms)+'</textarea></label><h2>IVA de simulación</h2><label>Porcentaje incluido en los importes TEST '+num("iva",s.iva,0,25)+'</label><p>No es una validación tributaria. Confirma el tratamiento real con Milton antes de producción.</p><label><input type="checkbox" name="test" value="yes" required> Guardar únicamente para pruebas.</label><button>Guardar configuración TEST</button></form><p><a href="/admin/">Volver al panel</a> · <a href="/api/admin/pedidos-prueba">Pedidos TEST</a> · <a href="/pedido/prueba-milton/checkout">Abrir checkout</a></p>';
  return page("Configuración de entrega",body);
 }catch{return page("Configuración no disponible",'<p>No se pudo leer la configuración. No se modificaron pedidos.</p>',503);}
}
