import {isAdmin,page} from "./payphone-probe.mjs";
export const SPECS_ADMIN="/api/admin/fichas-comerciales";
const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev", ORIGIN="https://"+HOST;
const TABLE="payphone_test_variant_specs";
const schema="CREATE TABLE IF NOT EXISTS "+TABLE+" (sku TEXT PRIMARY KEY, revision TEXT NOT NULL, catalog_revision TEXT NOT NULL, details TEXT NOT NULL, confirmed INTEGER NOT NULL CHECK(confirmed IN(0,1)), updated_at TEXT NOT NULL)";
const fields=[["dimensions","Medidas (ancho, fondo, alto y unidad)"],["finish","Material / acabado"],["includes","Qué incluye exactamente esta variante"],["leadTime","Plazo de fabricación/entrega confirmado"]];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export async function readSpecs(db){try{const r=await db.prepare("SELECT * FROM "+TABLE).all();return Object.fromEntries((r.results||[]).map(x=>[x.sku,x]));}catch(e){if(/no such table/i.test(String(e)))return {};throw e;}}
export async function specsAdmin(req,env,getCatalog){
 const u=new URL(req.url);if(u.hostname!==HOST||u.pathname.replace(/\/$/,"")!==SPECS_ADMIN)return null;
 if(!await isAdmin(req,env))return page("Acceso reservado","<p>Solo administradores.</p>",401);
 const headers={"Referrer-Policy":"same-origin"};
 try{
 const catalog=await getCatalog(),records=await readSpecs(env.DB);
 if(req.method==="POST"){
  if(req.headers.get("Origin")!==ORIGIN||Number(req.headers.get("Content-Length")||0)>5000)return page("Solicitud no autorizada","",403,headers);
  const f=await req.formData(),sku=f.get("sku");if(!/^\d{1,3}-\d{1,3}$/.test(sku||"")||f.get("test")!=="yes")throw Error();
  const [i,j]=sku.split("-").map(Number),v=catalog[i]?.items?.[j],old=records[sku];if(!v||f.get("revision")!==(old?.revision||"initial")||f.get("catalogRevision")!==v.revision)return page("Ficha cambió","<p>Recarga y revisa los datos vigentes.</p>",409,headers);
  const details={};for(const [k] of fields){const val=f.get(k);if(typeof val!=="string"||val.length>350)throw Error();details[k]=val.trim();}
  const confirmed=f.get("confirmed")==="yes";if(confirmed&&fields.some(([k])=>details[k].length<3))throw Error();
  await env.DB.prepare(schema).run();
  const r=await env.DB.prepare("INSERT INTO "+TABLE+" (sku,revision,catalog_revision,details,confirmed,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET revision=excluded.revision,catalog_revision=excluded.catalog_revision,details=excluded.details,confirmed=excluded.confirmed,updated_at=excluded.updated_at WHERE revision=?").bind(sku,crypto.randomUUID(),v.revision,JSON.stringify(details),confirmed?1:0,new Date().toISOString(),old?.revision||"initial").run();
  if(r.meta?.changes!==1)return page("Ficha cambió","<p>Recarga y revisa los datos vigentes.</p>",409,headers);
  return new Response(null,{status:303,headers:{Location:SPECS_ADMIN+"?guardado="+encodeURIComponent(sku),"Cache-Control":"no-store",...headers}});
 }
 if(req.method!=="GET")return page("Método no permitido","",405,headers);
 const saved=u.searchParams.get("guardado");const cards=catalog.map((p,i)=>"<details"+(saved?.startsWith(i+"-")?" open":"")+"><summary><strong>"+esc(p.name)+"</strong></summary>"+p.items.map((v,j)=>{const sku=i+"-"+j,r=records[sku],d=r?JSON.parse(r.details):{},good=r?.confirmed===1&&r.catalog_revision===v.revision;return '<form method="post" style="padding:12px 0;border-top:1px solid #ddd"><input type="hidden" name="sku" value="'+sku+'"><input type="hidden" name="revision" value="'+esc(r?.revision||"initial")+'"><input type="hidden" name="catalogRevision" value="'+esc(v.revision)+'"><h3>'+esc(v.name||"Variante pendiente")+' · '+sku+'</h3><p>'+ (good?"Ficha confirmada":"Datos por confirmar")+'</p>'+fields.map(([k,l])=>'<label>'+esc(l)+'<textarea name="'+k+'" rows="2" maxlength="350" style="width:100%;padding:9px">'+esc(d[k]||"")+'</textarea></label>').join("")+'<label><input type="checkbox" name="confirmed" value="yes"> Confirmo todos los datos para la revisión comercial actual</label><label><input type="checkbox" name="test" value="yes" required> Guardar exclusivamente en preparación TEST</label><button>Guardar ficha</button>'+(saved===sku?'<p>Ficha guardada.</p>':'')+'</form>'}).join("")+"</details>").join("");
 return page("Fichas comerciales por variante","<p>Completa medidas, acabado, contenido y plazos reales. No inventamos datos. Un cambio en precio o disponibilidad invalida la confirmación anterior.</p>"+cards+'<p><a href="/api/admin/catalogo-preparacion">Volver a catálogo administrable</a> · <a href="/pedido/compra-demo">Ver compra de demostración</a></p>',200,headers);
 }catch{return page("Ficha no guardada","<p>Completa los campos y vuelve a intentar. Ningún pedido ni precio cambió.</p>",400,headers);}
}
