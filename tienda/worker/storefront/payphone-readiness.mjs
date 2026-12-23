import {isAdmin,page} from "./payphone-probe.mjs";
import {loadCatalog,catalogReadiness} from "./payphone-catalog.mjs";
import {readSettings} from "./payphone-settings.mjs";
export const READY_ADMIN="/api/admin/preparacion-produccion";
const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev",ORIGIN="https://"+HOST;
const TABLE="payphone_commercial_preparation";
const schema="CREATE TABLE IF NOT EXISTS "+TABLE+" (id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL, data_json TEXT NOT NULL, updated_at TEXT NOT NULL)";
const fields=[
 ["delivery","Cobertura y plazos de entrega","Describe cobertura, plazos reales por destino, restricciones y responsable de coordinación."],
 ["additional","Servicios adicionales","Indica qué incluye el envío gratis y si armado, maniobras o instalación se cotizan aparte; sus valores deben validarse."],
 ["warranty","Garantía","Define alcance, vigencia, exclusiones y canal de atención; pendiente de revisión comercial y normativa."],
 ["returns","Cambios, cancelaciones y devoluciones","Define condiciones, proceso, plazos y responsable; no se presupone política comercial."],
 ["billing","Facturación y tratamiento tributario","Confirma precios con IVA, datos necesarios para factura y responsable de emisión; validar con contabilidad."],
 ["privacy","Protección de datos","Define finalidad, contacto, acceso, conservación/eliminación y procedimiento de derechos; validar antes de publicar."],
 ["support","Atención al cliente","Indica contacto oficial, horario y responsable del seguimiento de compras online."]
];
const blank=Object.fromEntries(fields.map(([k])=>[k,""]));
export const DEFAULT_POLICY={revision:"initial",...blank,commercialConfirmed:false,privacyConfirmed:false};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const field='style="width:100%;padding:10px;border:1px solid #c7bcae;border-radius:6px"';
export async function readPolicy(db){try{const row=await db.prepare("SELECT revision,data_json FROM "+TABLE+" WHERE id=1").first();return row?{...DEFAULT_POLICY,...JSON.parse(row.data_json),revision:row.revision}:{...DEFAULT_POLICY};}catch(e){if(/no such table/i.test(String(e)))return {...DEFAULT_POLICY};throw e;}}
export function policySnapshot(policy){return {revision:policy.revision,...Object.fromEntries(fields.map(([key])=>[key,policy[key]||""])),commercialConfirmed:policy.commercialConfirmed===true,privacyConfirmed:policy.privacyConfirmed===true};}
export function policyHTML(snapshot){if(!snapshot)return "";const known=fields.filter(([k])=>snapshot[k]);return '<section style="border:1px solid #d9d1c5;border-radius:8px;padding:12px;margin:16px 0"><h2>Condiciones de compra TEST</h2><p>Documento de preparación, no condiciones vigentes para ventas reales.</p>'+known.map(([k,l])=>'<h3>'+esc(l)+'</h3><p style="white-space:pre-wrap">'+esc(snapshot[k])+'</p>').join("")+(known.length?"":"<p>Envío gratis según la configuración de prueba. Garantía, devoluciones, facturación y privacidad están pendientes de confirmación comercial.</p>")+'</section>';}
function formData(f){const s={};for(const [key] of fields){let val=f.get(key);if(typeof val!=="string"||val.length>1500)throw Error("Campo inválido");s[key]=val.trim();}
 s.commercialConfirmed=f.get("commercialConfirmed")==="yes";s.privacyConfirmed=f.get("privacyConfirmed")==="yes";
 if(s.commercialConfirmed&&fields.filter(([k])=>k!=="privacy").some(([k])=>s[k].length<10))throw Error("Completa las condiciones comerciales antes de confirmar");
 if(s.privacyConfirmed&&s.privacy.length<10)throw Error("Completa aviso de privacidad antes de confirmar");
 return s;
}
export function readinessReport(catalog,settings,policy,env){
 const c=catalogReadiness(catalog);const activeSpecs=catalog.flatMap(p=>p.items).filter(v=>v.sellable===true&&v.availability!=="AGOTADO"),specsConfirmed=activeSpecs.filter(v=>v.specs?.confirmed===true).length;
 const entries=[
  {name:"Catálogo activo confirmado",ok:c.active>0&&c.verified===c.active,detail:c.verified+" de "+c.active+" variantes activas verificadas"},
  {name:"Fichas de medidas, acabado, contenido y plazos",ok:activeSpecs.length>0&&specsConfirmed===activeSpecs.length,detail:specsConfirmed+" de "+activeSpecs.length+" fichas activas confirmadas"},
  {name:"Envío gratis online",ok:settings.freeShipping===true,detail:settings.freeShipping?"Política activa en pruebas":"Pendiente"},
  {name:"Condiciones comerciales y tributarias revisadas",ok:policy.commercialConfirmed===true,detail:policy.commercialConfirmed?"Confirmadas por administrador para preparación":"Milton debe confirmar condiciones y facturación"},
  {name:"Aviso de privacidad revisado",ok:policy.privacyConfirmed===true,detail:policy.privacyConfirmed?"Confirmado por administrador":"Pendiente de revisión y publicación"},
  {name:"Clave independiente de protección de datos",ok:!!env.CUSTOMER_DATA_KEY,detail:env.CUSTOMER_DATA_KEY?"Configurada; requiere validar en entorno separado":"No configurada"},
  {name:"Credenciales PayPhone de producción separadas",ok:!!env.PAYPHONE_LIVE_TOKEN&&!!env.PAYPHONE_LIVE_STORE_ID,detail:env.PAYPHONE_LIVE_TOKEN&&env.PAYPHONE_LIVE_STORE_ID?"Configuradas; requiere validación del comercio":"No configuradas; no se solicitan aquí"},
  {name:"Flujo de producción y base de pedidos reales",ok:false,detail:"Falta desplegar y auditar una ruta de venta real separada de TEST; ninguna habilitada"},
  {name:"Autorización formal de salida",ok:false,detail:"Requiere aprobación explícita después de revisar pruebas y condiciones"}
 ];
 return {entries,catalog:c,ready:false};
}
export async function readinessAdmin(req,env,getBase){
 const u=new URL(req.url);if(u.hostname!==HOST||u.pathname.replace(/\/$/,"")!==READY_ADMIN)return null;
 if(!await isAdmin(req,env))return page("Acceso reservado","<p>Solo administradores.</p>",401);
 const extra={"Referrer-Policy":"same-origin"};
 if(req.method==="POST"){
  if(req.headers.get("Origin")!==ORIGIN||Number(req.headers.get("Content-Length")||0)>20000)return page("Solicitud no autorizada","",403,extra);
  try{const f=await req.formData();if(f.get("draft")!=="yes")throw Error("Confirma borrador");const next=formData(f),current=await readPolicy(env.DB);if(f.get("revision")!==current.revision)return page("Documento actualizado por otro administrador",'<a href="'+READY_ADMIN+'">Reabrir</a>',409,extra);
   await env.DB.prepare(schema).run();const r=await env.DB.prepare("INSERT INTO "+TABLE+" (id,revision,data_json,updated_at) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data_json=excluded.data_json,updated_at=excluded.updated_at WHERE revision=?").bind(crypto.randomUUID(),JSON.stringify(next),new Date().toISOString(),current.revision).run();if(r.meta?.changes!==1)return page("Documento actualizado",'<a href="'+READY_ADMIN+'">Reabrir</a>',409,extra);
   return new Response(null,{status:303,headers:{Location:READY_ADMIN+"?guardado=1","Cache-Control":"no-store","Referrer-Policy":"same-origin"}});
  }catch{return page("No se guardó el borrador",'<p>Completa todos los campos antes de confirmar una revisión. Ningún cobro fue habilitado.</p><a href="'+READY_ADMIN+'">Volver</a>',400,extra);}
 }
 if(req.method!=="GET")return page("Método no permitido","",405,extra);
 try{
  const policy=await readPolicy(env.DB),catalog=await loadCatalog(env.DB,await getBase()),settings=await readSettings(env.DB),r=readinessReport(catalog,settings,policy,env);
  const checks=r.entries.map(x=>'<li style="padding:8px;border-bottom:1px solid #ddd"><strong style="color:'+(x.ok?'#176448':'#95631f')+'">'+(x.ok?'✓ ':'○ ')+esc(x.name)+'</strong><br>'+esc(x.detail)+'</li>').join("");
  const textarea=fields.map(([key,label,description])=>'<label><strong>'+esc(label)+'</strong><p style="font-size:13px">'+esc(description)+'</p><textarea '+field+' name="'+key+'" maxlength="1500" rows="5" placeholder="Pendiente de confirmar">'+esc(policy[key])+'</textarea></label>').join("");
  return page("Preparación para producción",'<p style="background:#fff1d7;padding:12px;border-radius:8px"><strong>Salida bloqueada.</strong> No se activará producción desde este panel. PayPhone continúa en TEST.</p>'+(u.searchParams.has("guardado")?'<p style="color:#176448">Borrador guardado.</p>':"")+'<h2>Lista de salida</h2><ul style="padding-left:18px">'+checks+'</ul><p>Las condiciones, fichas comerciales y disponibilidad deben estar confirmadas, y las credenciales y datos reales deben seguir separados de TEST.</p><p><a class="btn" href="/api/admin/catalogo-preparacion">Administrar catálogo</a></p><p><a href="/api/admin/configuracion-entrega">Configurar envío y plazos</a> · <a href="/api/admin/datos-cliente-preparacion">Vista previa de datos del comprador</a></p><h2>Condiciones comerciales y protección de datos</h2><p>Guarda el texto que confirme Milton. El borrador no se publica como política definitiva ni reemplaza la revisión contable, comercial o legal.</p><form method="post" action="'+READY_ADMIN+'"><input type="hidden" name="revision" value="'+esc(policy.revision)+'">'+textarea+'<label><input type="checkbox" name="commercialConfirmed" value="yes"> Confirmo de nuevo que los textos comerciales y tributarios de esta revisión fueron revisados.</label><label><input type="checkbox" name="privacyConfirmed" value="yes"> Confirmo de nuevo que el aviso de privacidad de esta revisión fue revisado.</label><label><input type="checkbox" name="draft" value="yes" required> Guardar como preparación, sin habilitar cobros reales.</label><button>Guardar borrador</button></form><p><a href="/admin/">Volver al panel</a></p>',200,extra);
 }catch{return page("Preparación no disponible","No se modificaron datos.",503,extra);}
}
