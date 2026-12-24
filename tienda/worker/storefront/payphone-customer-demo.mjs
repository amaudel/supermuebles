import {HOST} from "./payphone-cart.mjs";
import {itemSellable,itemQtyAllowed} from "./payphone-catalog.mjs";
import {readSettings,configuredDelivery,taxSplit} from "./payphone-settings.mjs";
import {readPolicy} from "./payphone-readiness.mjs";
import {fixtureDelivery} from "./payphone-fulfillment.mjs";
export const DEMO="/pedido/compra-demo", DEMO_API="/api/compra-demo";
const origin="https://"+HOST;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>new Intl.NumberFormat("es-EC",{style:"currency",currency:"USD"}).format(n/100);
const cities={cuenca:"Cuenca",quito:"Quito",guayaquil:"Guayaquil",otro:"Otra ciudad",retiro:"Retiro en fábrica de Turi"};
const services={puerta:"Hasta la puerta",interior:"Dentro del domicilio",armado:"Con armado o instalación"};
const policies=[["delivery","Cobertura y plazos"],["additional","Servicios adicionales"],["warranty","Garantía"],["returns","Cambios y devoluciones"],["billing","Facturación"],["privacy","Privacidad"],["support","Atención al cliente"]];
export function cartLines(catalog,items){
 if(!Array.isArray(items)||!items.length||items.length>30)throw Error("Agrega al menos una pieza al carrito.");
 const seen=new Set();let total=0;
 const lines=items.map(row=>{
  if(!Array.isArray(row)||row.length!==2||typeof row[0]!=="string"||!/^(?:0|[1-9]\d{0,2})-(?:0|[1-9]\d{0,2})$/.test(row[0])||seen.has(row[0]))throw Error("Carrito inválido.");
  const [sku,qty]=row,[i,j]=sku.split("-").map(Number),p=catalog[i],v=p?.items?.[j];seen.add(sku);
  if(!itemSellable(v,sku)||!itemQtyAllowed(v,qty))throw Error("Una pieza ya no está disponible para esta prueba. Actualiza el carrito.");
  const unit=Math.round(Number(v.price)*100);if(!Number.isSafeInteger(unit)||unit<=0)throw Error("Precio por confirmar.");
  total+=unit*qty;return {sku,model:p.name,variant:v.name,qty,unit,line:unit*qty,revision:v.revision||"initial",availability:v.availability||"POR_CONFIRMAR",verified:v.verified===true,specs:v.specs||null};
 });
 if(!Number.isSafeInteger(total)||total>1000000)throw Error("Importe fuera del límite de prueba.");
 return {lines,merchandise:total};
}
export async function demoQuote(catalog,settings,policy,payload){
 if(!payload||typeof payload!=="object"||Array.isArray(payload)||Object.keys(payload).some(k=>!["items","city","service","access","profile","address","custom","consent","action","quote"].includes(k)))throw Error("Usa solo los datos ficticios del formulario.");
 const {lines,merchandise}=cartLines(catalog,payload.items);
 if(!Object.hasOwn(cities,payload.city)||!Object.hasOwn(services,payload.service)||!["planta","ascensor","escaleras","no-se"].includes(payload.access)||typeof payload.custom!=="boolean")throw Error("Elige la modalidad y ubicación.");
 const mode=payload.city==="retiro"?"retiro":"envio",service=mode==="retiro"?"puerta":payload.service;
 const fixture=fixtureDelivery(payload.profile,payload.city,payload.address);
 const delivery=configuredDelivery({mode,city:payload.city,service,special:mode==="envio"&&payload.access!=="planta",custom:payload.custom},settings);
 const shipping=mode==="retiro"||settings.freeShipping?0:delivery.available?delivery.cents:null;
 const extras=delivery.available?delivery.services:null;
 const total=delivery.available?merchandise+delivery.cents+delivery.services:null;
 if(total!==null&&(!Number.isSafeInteger(total)||total>1000000))throw Error("El total supera el límite de prueba.");
 const snapshot={lines,merchandise,shipping,extras,total,mode,city:cities[payload.city],service:services[service],access:payload.access,custom:payload.custom,fixture,available:delivery.available,reason:delivery.available?"":delivery.reason,settingsRevision:settings.revision,policy:{revision:policy.revision,commercialConfirmed:policy.commercialConfirmed===true,privacyConfirmed:policy.privacyConfirmed===true},etaConfirmed:lines.every(l=>l.verified&&l.specs?.confirmed===true&&l.specs?.leadTime),tax:total===null?null:taxSplit(total,settings)};
 const raw=new TextEncoder().encode(JSON.stringify(snapshot)),hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",raw)),b=>b.toString(16).padStart(2,"0")).join("");
 return {...snapshot,quote:hash};
}
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin"}});}
// La política de envío de la simulación es independiente del proveedor privado.
export async function demoSettings(db){
 const settings=await readSettings(db);
 return {...settings,freeShipping:true};
}
export async function customerDemo(req,env,getCatalog){
 const u=new URL(req.url),path=u.pathname.replace(/\/$/,"");
 if(u.hostname!==HOST||![DEMO,DEMO_API].includes(path))return null;
 try{
 if(path===DEMO){
  if(req.method!=="GET")return reply({error:"Método no permitido"},405);
  const [catalog,settings,policy]=await Promise.all([getCatalog(),demoSettings(env.DB),readPolicy(env.DB)]);
  return await renderDemo(catalog,settings,policy);
 }
 if(req.method!=="POST")return reply({error:"Método no permitido"},405);
 if(req.headers.get("Origin")!==origin||!req.headers.get("Content-Type")?.includes("application/json"))return reply({error:"Solicitud no autorizada"},403);
 if(Number(req.headers.get("Content-Length")||0)>8000)return reply({error:"Solicitud demasiado grande"},413);
 if(env.LIMITE_PEDIDOS&&!(await env.LIMITE_PEDIDOS.limit({key:"checkout-demo:"+(req.headers.get("CF-Connecting-IP")||"local")})).success)return reply({error:"Espera un momento y vuelve a intentarlo."},429);
 const raw=await req.text();if(raw.length>8000)return reply({error:"Solicitud demasiado grande"},413);
 let payload;try{payload=JSON.parse(raw);}catch{return reply({error:"Solicitud inválida"},400);}
 if(!["quote","simulate"].includes(payload?.action))return reply({error:"Acción de demostración inválida"},400);
 const q=await demoQuote(await getCatalog(),await demoSettings(env.DB),await readPolicy(env.DB),payload);
 if(payload.action==="quote")return reply(q);
 if(!q.available||q.total===null||payload.consent!==true||payload.quote!==q.quote)return reply({error:"El total o las condiciones cambiaron. Revisa de nuevo antes de simular."},409);
 // No DB mutation, no provider call, no external communication. This is not a payment.
 return reply({...q,receipt:"DEMO-"+crypto.randomUUID().slice(0,12).toUpperCase(),status:"SIMULACION_COMPLETADA",providerConfirmed:false,emailSent:false});
 }catch(e){return reply({error:/^(Agrega|Carrito|Una pieza|Precio|Importe|Elige|Usa solo|El total)/.test(e?.message||"")?e.message:"No pudimos validar la demostración. Revisa el carrito y vuelve a intentar."},400);}
}
async function renderDemo(catalog,settings,policy){
 const data=catalog.flatMap((p,i)=>p.items.map((v,j)=>({sku:i+"-"+j,model:p.name,variant:v.name||"Variante pendiente",price:Math.round(Number(v.price)*100)||0,available:itemSellable(v,i+"-"+j),max:v.availability==="DISPONIBLE"?Math.min(v.stock,99):99,availability:v.availability||"POR_CONFIRMAR",verified:v.verified===true,specs:v.verified===true?v.specs||null:null,image:/^\/img\/catalogo\/[a-z0-9-]+\.webp$/.test(p.image||"")?p.image:""})));
 const s=JSON.stringify({data,free:settings.freeShipping===true}).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
 const policyContent=policies.map(([k,l])=>'<details><summary>'+esc(l)+(k==="privacy"?(policy.privacyConfirmed?"":" · pendiente"):(policy.commercialConfirmed?"":" · pendiente"))+'</summary><p>'+esc((k==="privacy"?policy.privacyConfirmed:policy.commercialConfirmed)?policy[k]||"Por confirmar":"Condición comercial pendiente de aprobación. No constituye una política vigente.")+'</p></details>').join("");
 const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Compra online · Supermuebles</title><style>'+CSS+'</style></head><body><header><a class="brand" href="/" aria-label="Inicio de Supermuebles"><svg aria-hidden="true" viewBox="0 0 1704 498"><use href="/img/logo.svg#logo"/></svg></a><a href="/catalogo">Volver al catálogo</a></header><div class="test">AMBIENTE DE DESARROLLO · Simulación sin cobros, pedidos reales ni datos personales</div><main><div class="eyebrow">COMPRA DIRECTA</div><h1>Completa tu compra</h1><div class="intro">Compra como invitado, sin crear una cuenta. '+(settings.freeShipping?'Envío estándar gratis.':'Tarifa de entrega por confirmar.')+'</div><nav aria-label="Progreso" class="step"><span id="step1" aria-current="step">01 · Datos y entrega</span><span id="step2">02 · Revisa tu pedido</span><span id="step3">03 · Pago y comprobante</span></nav><div class="layout"><section class="card"><div id="stage1"><h2>Tu pedido</h2><div id="cart"></div><label for="additem">Agregar una pieza al carrito</label><div class="add"><select id="additem"><option value="">Selecciona una variante</option>'+data.filter(v=>v.available).map(v=>'<option value="'+esc(v.sku)+'">'+esc(v.model+" · "+v.variant+" · "+fmt(v.price)+" / unidad")+'</option>').join("")+'</select><button type="button" id="add">Agregar</button></div><p class="note">Las fotos muestran ambientes completos. Cada precio corresponde únicamente a la pieza seleccionada; medidas, acabado y composición exacta deben confirmarse con fábrica.</p><hr><h2>Datos de contacto</h2><p class="note">Perfil ficticio para probar el proceso. No se escribe ni guarda información personal real.</p><label for="profile">Selecciona perfil de prueba</label><select id="profile"><option value="demo1">Cliente de prueba 01</option><option value="demo2">Cliente de prueba 02</option></select><div class="fields"><label>Nombre<input id="name" readonly></label><label>Correo<input id="email" readonly></label><label>Teléfono<input id="phone" readonly></label></div><h2>Entrega</h2><label for="city">Destino o modalidad</label><select id="city"><option value="">Selecciona ciudad o retiro</option>'+Object.entries(cities).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join("")+'</select><div id="delivery"><label for="address">Dirección de ejemplo</label><select id="address"><option value="domicilio1">Domicilio ficticio A</option><option value="domicilio2">Domicilio ficticio B</option></select><div class="fields"><label>Tipo de entrega<select id="service">'+Object.entries(services).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join("")+'</select></label><label>Acceso<select id="access"><option value="planta">Planta baja / acceso directo</option><option value="ascensor">Ascensor por revisar</option><option value="escaleras">Escaleras</option><option value="no-se">Por confirmar</option></select></label></div></div><label class="check"><input id="custom" type="checkbox"> Quiero cotizar el juego completo o personalizar alguna pieza.</label><p class="note">Fecha de entrega: se confirmará al validar disponibilidad y condiciones. No se promete una fecha en esta demostración.</p><button id="review" class="primary">Revisar pedido</button></div><div id="stage2" hidden><h2>Revisa antes de pagar</h2><div id="reviewbody"></div><h3>Condiciones de compra</h3><div class="conditions">'+policyContent+'</div><div id="acceptrow"><label class="check"><input id="accept" type="checkbox"> Acepto el importe mostrado y que esta es una simulación sin cobro real.</label><button id="pay" class="primary" disabled>Continuar al pago TEST</button></div><button class="secondary" id="edit">Editar datos o carrito</button></div><div id="stage3" hidden><h2 id="receiptTitle">Pago de demostración</h2><div id="payment"><p id="payment-total" class="badge" aria-live="polite"></p><div class="private-test"><h3>Paga con PayPhone TEST</h3><p id="invite-help">Sin volver a elegir tus muebles. Si ya abriste una invitación privada, deja el código vacío. Si no, pega el enlace privado o el código que te entregó Supermuebles.</p><form id="payphone-form" autocomplete="off"><label for="invite-code">Enlace o código de invitación (si hace falta)</label><input id="invite-code" type="password" maxlength="240" autocomplete="off" aria-describedby="invite-help"><button type="submit" id="payphone-test" class="primary">Pagar con PayPhone TEST</button></form><p class="note">Solo compradores invitados · sin cobros reales. <a href="/pedido/invitado-prueba">Consultar mi prueba privada</a></p></div><p>Si no tienes invitación, puedes probar sin tarjeta ni PayPhone.</p><button id="simulate" class="secondary">Confirmar simulación de pago</button><button id="cancel" class="secondary">Volver a revisar el pedido</button></div><div id="receipt" hidden></div></div><p id="error" role="alert" class="error" hidden></p></section><aside class="card summary"><div class="eyebrow">RESUMEN</div><h2>Tu compra</h2><div id="lines"></div><dl><div><dt>Muebles (IVA incluido)</dt><dd id="subtotal">—</dd></div><div><dt>Envío</dt><dd id="shipping">'+(settings.freeShipping?'Gratis · $0,00':'Por confirmar')+'</dd></div><div><dt>Servicios adicionales</dt><dd id="services">Por confirmar</dd></div><div class="total"><dt>Total</dt><dd id="total">Por confirmar</dd></div></dl><p class="note">Sin recargos ocultos. Si hacen falta servicios especiales, no se habilita el pago hasta contar con cotización.</p><a id="privacy-open" href="/privacidad" aria-haspopup="dialog">Aviso de privacidad del sitio</a><dialog id="privacy-dialog" aria-labelledby="privacy-title"><div class="privacy-head"><h2 id="privacy-title">Aviso de privacidad</h2><button type="button" id="privacy-close" aria-label="Cerrar aviso de privacidad" autofocus>×</button></div><div id="privacy-body" aria-live="polite"></div><button type="button" id="privacy-back" class="primary">Volver a mi compra</button></dialog></aside></div><footer>Demostración de compra · Sin ventas reales. <a href="/pedido/invitado-prueba/entrar">Tengo un código de prueba privado de PayPhone</a></footer></main><script>'+CLIENT.replace("/*data*/",()=>s)+'</script></body></html>';
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1],digest=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script)))));
 return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'none'; script-src 'sha256-"+digest+"'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}
const CSS=`
@media(max-width:760px){main:has(#stage3:not([hidden])) .summary{grid-row:2}}
#payment-total{font-weight:750;font-size:1.12rem}
.private-test{border-top:1px solid var(--line);margin-top:16px;padding:16px 0 8px}
.private-test h3{font-size:1.08rem;margin:0}
#payphone-test{display:block;width:100%;text-align:center;border-radius:10px;padding:12px}
#payphone-test:hover{background:#833724;color:white}

body:has(#privacy-dialog[open]){overflow:hidden}
#privacy-dialog{width:min(92vw,640px);max-height:82dvh;overflow:auto;overscroll-behavior:contain;border:0;border-radius:16px;background:white;color:var(--ink);padding:0 20px 20px;margin:auto;text-align:left}
#privacy-dialog::backdrop{background:rgba(17,30,40,.64)}
#privacy-dialog .privacy-head{position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;background:white;border-bottom:1px solid var(--line)}
#privacy-dialog h2{font-size:1.16rem;line-height:1.25;margin:1.2em 0 .5em}
#privacy-dialog #privacy-title{margin:0}
#privacy-close{flex:0 0 46px;height:46px;padding:0;background:var(--paper);border:0;border-radius:50%;font-size:30px;line-height:1;color:var(--ink);cursor:pointer}
#privacy-dialog p{font-size:1rem;font-weight:400;line-height:1.55}

#receipt .print-receipt{display:flex;align-items:center;justify-content:center;gap:.55rem}
.print-receipt svg{flex:none}

@font-face{font-family:Archivo;src:url(/fonts/archivo-latin.woff2) format("woff2");font-weight:100 900;font-display:swap}
:focus-visible{outline:3px solid #293e4f;outline-offset:4px;box-shadow:0 0 0 3px white}

:root{--ink:#293e4f;--rust:#a94633;--paper:#efeee9;--line:#ded8ce;--accent:#18654f}*{box-sizing:border-box}body{margin:0;background:var(--paper);font:16px/1.5 Archivo,system-ui,sans-serif;color:var(--ink)}header{display:flex;justify-content:space-between;align-items:center;padding:14px max(5vw,18px);background:#fffdfa;border-bottom:1px solid var(--line)}a{color:#934632;font-weight:650;text-decoration:underline}.brand{font-weight:900;font-size:20px;line-height:1;text-decoration:none;color:var(--ink);letter-spacing:-1px}.brand svg{display:block;width:174px;height:auto}.brand span{margin-left:3px}.brand small{display:block;font-size:10px;letter-spacing:.14em;margin-top:5px}.test{background:var(--ink);color:white;text-align:center;padding:10px;font-size:13px;font-weight:650}main{max-width:1180px;margin:32px auto;padding:0 24px 50px}.eyebrow{font-size:12px;letter-spacing:.16em;font-weight:800;color:var(--rust)}h1{font-size:clamp(32px,5vw,56px);line-height:1;margin:8px 0 10px;letter-spacing:-.035em}h2{font-size:23px;margin:0 0 12px;line-height:1.2}h3{font-size:17px}.intro{color:#53616a}.step{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:26px 0 16px}.step span{padding:10px 12px;border-radius:8px;background:#e6e2d9;font-weight:650;font-size:14px}.step [aria-current]{background:var(--ink);color:white}.layout{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(280px,1fr);align-items:start;gap:20px}.card{background:#fffdfa;border:1px solid var(--line);border-radius:16px;padding:24px;min-width:0}.summary{position:sticky;top:14px}.note{font-size:14px;color:#52616a}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}label{display:block;font-weight:650;margin:12px 0 5px}input,select,button{font:inherit}input:not([type=checkbox]),select{width:100%;min-width:0;border:1px solid #a99f90;border-radius:8px;padding:12px;color:var(--ink);background:white}input[readonly]{background:#f4f0e9;color:#42515a}input[type=checkbox]{width:20px;height:20px;flex:none}.check{display:flex;align-items:start;gap:10px;padding:10px 0}button{cursor:pointer;padding:12px 16px;min-height:44px;border-radius:8px;border:1px solid #a99f90;background:white;color:var(--ink);font-weight:700}button:disabled{cursor:not-allowed;opacity:.5}.primary{display:block;background:var(--rust);color:white;border:0;width:100%;margin-top:18px}.secondary{width:100%;margin-top:10px}.add{display:flex;gap:8px}.item{display:grid;grid-template-columns:64px minmax(0,1fr) 78px;gap:12px;align-items:center;border-bottom:1px solid var(--line);padding:12px 0}.item img{width:64px;height:62px;object-fit:cover;border-radius:6px}.item p{margin:0}.item input{padding:8px;text-align:center}.qtylabel{font-size:12px;margin:0}.item .remove{padding:2px 5px;font-size:13px;min-height:30px}.line{display:flex;gap:10px;justify-content:space-between;border-bottom:1px solid var(--line);padding:10px 0}.line span{min-width:0;overflow-wrap:anywhere}.line strong{white-space:nowrap}dl>div{display:flex;justify-content:space-between;gap:12px;margin:12px 0}dd{margin:0;font-weight:700;text-align:right}.total{border-top:2px solid var(--line);padding-top:16px;font-size:20px;font-weight:750}.badge{background:#e5f1e9;color:var(--accent);padding:12px;border-radius:8px}.warning{background:#fff1d7;color:#705021;padding:12px;border-radius:8px}.error{color:#9f2d20;background:#f8e2db;padding:12px;border-radius:8px}hr{border:0;border-top:1px solid var(--line);margin:24px 0}details{padding:10px 0;border-bottom:1px solid var(--line)}summary{cursor:pointer;font-weight:700}footer{font-size:13px;margin-top:24px;color:#52616a}[hidden]{display:none!important}:focus-visible{outline:3px solid #10766c;outline-offset:3px}@media(max-width:760px){main{padding:0 14px 38px;margin-top:20px}.layout{grid-template-columns:1fr}.summary{position:static;grid-row:1;padding:16px}.card{padding:16px}.step span{font-size:12px;padding:7px}.fields{grid-template-columns:1fr}.item{grid-template-columns:54px minmax(0,1fr) 66px}.item img{width:54px}.total{font-size:18px}}@media print{header,.test,.step,footer,button,.summary,#payment{display:none!important}main{margin:0;padding:0}body{background:white}.layout{display:block}.card{border:0}}
`;
const CLIENT=`
"use strict";
const cfg=/*data*/, $=id=>document.getElementById(id), map=new Map(cfg.data.map(v=>[v.sku,v])), key="supermuebles:prueba-milton:carrito:v1", shared=key+":compartido", receiptKey="supermuebles:compra-demo:receipt:v1";
const money=n=>n===null?"Por confirmar":new Intl.NumberFormat("es-EC",{style:"currency",currency:"USD"}).format(n/100);
const notice=$("privacy-dialog"),opener=$("privacy-open"),noticeBody=$("privacy-body");
if(notice.showModal){
 opener.addEventListener("click",async e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  notice.showModal();notice.scrollTop=0;
  if(noticeBody.querySelector("section")||noticeBody.hasAttribute("aria-busy"))return;
  noticeBody.setAttribute("aria-busy","true");noticeBody.textContent="Cargando aviso…";
  try{
   const response=await fetch("/privacidad",{signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error();
   const doc=new DOMParser().parseFromString(await response.text(),"text/html");
   const legal=doc.querySelector("section.legal");
   if(!legal)throw Error();
   noticeBody.replaceChildren(legal);
  }catch{
   const link=node("a","Abrir el aviso en otra pestaña");
   link.href="/privacidad";link.target="_blank";link.rel="noopener noreferrer";
   noticeBody.replaceChildren(node("p","No se pudo cargar el aviso. Tu compra sigue aquí."),link);
  }finally{noticeBody.removeAttribute("aria-busy")}
 });
 for(const id of ["privacy-close","privacy-back"])$(id).onclick=()=>notice.close();
 notice.onclose=()=>opener.focus({preventScroll:true});
}
function node(tag,txt,cls){const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x}
function line(parent,label,value){const row=node("div",undefined,"line");row.append(node("span",label),node("strong",value));parent.append(row)}
let cart=new Map(),quote=null,pending=false,stage=1;
try{const raw=localStorage.getItem(shared)??sessionStorage.getItem(key)??"[]";for(const [sku,n] of JSON.parse(raw)){const v=map.get(sku);if(v?.available&&Number.isInteger(n)&&n>0&&n<=v.max)cart.set(sku,n)}}catch{}
const err=msg=>{$("error").textContent=msg;$("error").hidden=!msg;if(msg)$("error").scrollIntoView({block:"nearest"})};
function clearReceipt(){try{sessionStorage.removeItem(receiptKey)}catch{}}
function save(){err("");try{localStorage.setItem(shared,JSON.stringify([...cart]))}catch{try{sessionStorage.setItem(key,JSON.stringify([...cart]))}catch{}}clearReceipt();quote=null;}
function profile(){const p=$("profile").value==="demo2"?2:1;$("name").value="Cliente de prueba 0"+p;$("email").value="cliente0"+p+"@example.invalid";$("phone").value=p===1?"+1 202-555-0100":"+1 202-555-0101"}
function currentItems(){return [...cart].map(([sku,n])=>({...map.get(sku),n}))}
function summary(q){const items=currentItems();$("lines").replaceChildren();if(q){for(const v of q.lines)line($("lines"),v.qty+" × "+v.variant,money(v.line));}else for(const v of items)line($("lines"),v.n+" × "+v.variant,money(v.price*v.n));$("subtotal").textContent=money(q?q.merchandise:items.reduce((a,v)=>a+v.price*v.n,0));$("shipping").textContent=q?(q.shipping===0?"Gratis · "+money(0):money(q.shipping)):(cfg.free?"Gratis · "+money(0):"Por confirmar");$("services").textContent=q?money(q.extras):"Por confirmar";$("total").textContent=q?money(q.total):"Por confirmar"}
function renderCart(){const box=$("cart");box.replaceChildren();if(!cart.size)box.append(node("p","Tu carrito está vacío. Elige una pieza para probar la compra.","note"));for(const v of currentItems()){const row=node("article",undefined,"item"),thumb=node("img");if(v.image)thumb.src=v.image;thumb.alt="Ambiente referencial: "+v.model;const info=node("div");info.append(node("p",v.model,"note"),node("strong",v.variant),node("p",money(v.price)+" / unidad"));let available=v.availability==="DISPONIBLE"&&v.verified?"Disponible (validado para preparación)":v.availability==="BAJO_PEDIDO"&&v.verified?"Bajo pedido (validado para preparación)":"Disponibilidad pendiente de confirmación";info.append(node("p",available,"note"));const sp=v.specs;info.append(node("p",sp?.confirmed?"Medidas: "+sp.dimensions+" · Acabado: "+sp.finish+" · Incluye: "+sp.includes+" · Plazo: "+sp.leadTime:"Medidas, acabado, contenido exacto y plazo: por confirmar.","note"));const controls=node("div"),label=node("label","Cantidad","qtylabel");const qty=node("input");qty.type="number";qty.min="1";qty.max=String(v.max);qty.value=String(v.n);qty.setAttribute("aria-label","Cantidad de "+v.model+" "+v.variant);qty.addEventListener("change",()=>{let n=Number(qty.value);if(!Number.isInteger(n)||n<1||n>v.max){err("Cantidad inválida o no disponible.");qty.value=String(v.n);return}cart.set(v.sku,n);save();renderCart()});const remove=node("button","Quitar","remove");remove.type="button";remove.setAttribute("aria-label","Quitar "+v.variant);remove.addEventListener("click",()=>{cart.delete(v.sku);save();renderCart()});label.append(qty);controls.append(label,remove);row.append(thumb,info,controls);box.append(row)}$("review").disabled=!cart.size;summary(null)}
function setStage(n){stage=n;for(let i=1;i<=3;i++){$("stage"+i).hidden=i!==n;if(i===n)$("step"+i).setAttribute("aria-current","step");else $("step"+i).removeAttribute("aria-current")}window.scrollTo({top:0,behavior:"instant"});err("")}
function payload(action){return {action,items:[...cart],city:$("city").value,service:$("service").value,access:$("access").value,profile:$("profile").value,address:$("address").value,custom:$("custom").checked,...(action==="simulate"?{quote:quote?.quote,consent:$("accept").checked}: {})}}
async function call(action){const r=await fetch("/api/compra-demo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload(action))}).catch(()=>{throw Error("Se perdió la conexión. Tu carrito sigue aquí. Vuelve a intentarlo.")});const out=await r.json();if(!r.ok)throw Error(out.error||"No pudimos validar la prueba.");return out}
function renderReview(q){const b=$("reviewbody");b.replaceChildren();for(const v of q.lines)line(b,v.qty+" × "+v.model+" · "+v.variant,money(v.line));b.append(node("p","Destino: "+q.city+" · "+q.service),node("p","Dirección: "+q.fixture.address),node("p","Contacto: "+q.fixture.contact.name+" · "+q.fixture.contact.email,"note"));if(q.etaConfirmed)b.append(node("p","Plazos informados: "+q.lines.map(v=>v.specs.leadTime).join(" / "),"badge"));else b.append(node("p","Disponibilidad y fecha de entrega pendientes de verificación. Los precios son de preparación, no una oferta comercial vigente.","warning"));if(!q.available)b.append(node("p",(q.shipping===0?"Envío gratis. ":"")+"Falta cotizar servicios, acceso o personalización. Supermuebles deberá confirmar un único total antes del pago. No se envía una solicitud real en esta demostración.","warning"));else b.append(node("p","Total de la simulación: "+money(q.total),"badge"));$("acceptrow").hidden=!q.available;$("accept").checked=false;$("pay").disabled=true;summary(q)}
function receiptView(r){$("payment").hidden=true;$("receipt").hidden=false;$("receiptTitle").textContent="Comprobante de simulación";const b=$("receipt");b.replaceChildren();b.append(node("p","Simulación completada · SIN COBRO REAL","badge"),node("p","Referencia: "+r.receipt),node("p","Este comprobante no es una factura ni una confirmación de PayPhone."));for(const v of r.lines)line(b,v.qty+" × "+v.model+" · "+v.variant,money(v.line));line(b,"Envío",money(r.shipping));line(b,"Servicios",money(r.extras));line(b,"Total simulado",money(r.total));b.append(node("p","Vista del correo de confirmación (no enviado):","note"),node("p","Para: "+r.fixture.contact.email+" · Tu simulación por "+money(r.total)+" terminó. En una compra real recibirías confirmación y un acceso privado para consultar el estado."),node("h3","Seguimiento de ejemplo"),node("p","✓ Simulación finalizada · ○ Preparación · ○ "+(r.mode==="retiro"?"Listo para retiro":"En camino")+" · ○ "+(r.mode==="retiro"?"Retirado":"Entregado"),"note"));const print=node("button","Imprimir o guardar comprobante","primary print-receipt");
print.type="button";
print.insertAdjacentHTML("afterbegin",'<svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM17 11h1"/></svg>');
print.addEventListener("click",()=>window.print());const start=node("button","Volver al carrito","secondary");start.addEventListener("click",()=>{clearReceipt();quote=null;$("receipt").hidden=true;$("payment").hidden=false;$("receiptTitle").textContent="Pago de demostración";setStage(1);renderCart()});b.append(print,start);summary(r);setStage(3)}
$("add").addEventListener("click",()=>{const v=map.get($("additem").value);if(!v?.available)return err("Selecciona una pieza.");const n=(cart.get(v.sku)||0)+1;if(n>v.max)return err("Cantidad no disponible.");cart.set(v.sku,n);save();renderCart();err("")});
$("profile").addEventListener("change",()=>{profile();clearReceipt()});$("city").addEventListener("change",()=>{$("delivery").hidden=$("city").value==="retiro";clearReceipt()});
$("review").addEventListener("click",async()=>{if(pending)return;if(!$("city").value)return err("Selecciona la ciudad o retiro.");pending=true;$("review").disabled=true;err("");try{quote=await call("quote");setStage(2);renderReview(quote)}catch(e){err(e.message)}finally{pending=false;$("review").disabled=!cart.size}});
$("edit").addEventListener("click",()=>{setStage(1);summary(null);quote=null;clearReceipt()});$("accept").addEventListener("change",()=>{$("pay").disabled=!$("accept").checked});$("pay").addEventListener("click",()=>{if(!quote?.available||!$("accept").checked)return;setStage(3);$("payment").hidden=false;$("receipt").hidden=true;$("payment-total").textContent="Total a pagar en TEST: "+money(quote.total);summary(quote)});$("cancel").addEventListener("click",()=>{setStage(2);$("accept").checked=false;$("pay").disabled=true;summary(quote)});
$("payphone-form").addEventListener("submit",async e=>{
 e.preventDefault();if(pending||!quote?.available||!$("accept").checked)return;
 const button=$("payphone-test");let code=$("invite-code").value.trim();
 if(code&&!/^[0-9a-f]{64}$/.test(code)){try{const u=new URL(code);if(u.origin!==location.origin||u.pathname!=="/pedido/invitado-prueba/entrar"||u.search||u.username||u.password)throw Error();code=u.hash.slice(1);if(!/^[0-9a-f]{64}$/.test(code))throw Error()}catch{return err("Pega el enlace privado de Supermuebles o su código de 64 caracteres.")}}
 pending=true;button.disabled=true;$("simulate").disabled=true;$("cancel").disabled=true;err("");
 try{
  const r=await fetch("/api/compra-demo/payphone",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code,cart:payload("simulate")})});
  const out=await r.json();$("invite-code").value="";
  if(!r.ok){err(out.error||"No pudimos iniciar PayPhone TEST.");return}
  const next=new URL(out.next,location.origin);
  if((next.origin===location.origin&&next.pathname==="/pedido/invitado-prueba")||next.origin==="https://pay.payphonetodoesposible.com"&&!next.username&&!next.password){pending=false;location.assign(next.href);return}
  throw Error();
 }catch{err("La conexión se interrumpió. Consulta tu prueba privada antes de volver a intentar.")}
 finally{pending=false;button.disabled=false;$("simulate").disabled=false;$("cancel").disabled=false}
});
$("simulate").addEventListener("click",async()=>{if(pending||!quote?.available)return;pending=true;$("simulate").disabled=true;try{const r=await call("simulate");try{sessionStorage.setItem(receiptKey,JSON.stringify(r))}catch{}receiptView(r);(window.dataLayer??=[]).push({event:"purchase_demo_completed",environment:"demo"})}catch(e){setStage(2);$("accept").checked=false;$("pay").disabled=true;err(e.message+" Edita y vuelve a revisar.")}finally{pending=false;$("simulate").disabled=false}});
if(cart.size)(window.dataLayer??=[]).push({event:"begin_checkout",environment:"demo"});
profile();renderCart();
if(new URLSearchParams(location.search).has("invitado")){clearReceipt();history.replaceState(null,"",location.pathname)}
try{const r=JSON.parse(sessionStorage.getItem(receiptKey)||"null");if(r?.status==="SIMULACION_COMPLETADA"&&r.providerConfirmed===false&&r.emailSent===false&&Array.isArray(r.lines)&&r.lines.length===cart.size&&r.lines.every(v=>cart.get(v.sku)===v.qty)&&r.fixture?.contact)receiptView(r)}catch{}
`;
export async function preCheckoutUX(html,settings){
 const old=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];if(!old)throw Error("Interfaz no disponible");
 let script=old.replace('const go=path=>window.location.href=base+"/"+path;','const go=path=>window.location.href=path==="checkout"?"/pedido/compra-demo":base+"/"+path;');
 script=script.replace('link("2. Carrito","carrito","step-link")','link("2. Carrito","carrito","step-link")');
 if(settings.freeShipping)script=script.replace('$("summary-delivery").textContent=ok?(field("delivery-mode")==="retiro"&&stage!==3?"Sin costo":money(d.cents)):"Por confirmar";','$("summary-delivery").textContent="Gratis · "+money(0);');
 const digest=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script)))));
 return html.replace(/script-src 'sha256-[^']+'/, "script-src 'sha256-"+digest+"'").replace("<script>"+old+"</script>",()=>"<script>"+script+"</script>").replace("Vista de prueba para Milton.","Demostración de compra.").replace("No guarda pedidos ni procesa pagos. No ingreses datos personales.","No se procesan pagos ni pedidos reales. No ingreses datos personales.").replace("El subtotal de los productos conserva el IVA. El pago se habilita cuando se confirma la entrega y el total.","IVA incluido. "+(settings.freeShipping?"Envío estándar gratis. ":"")+"Los servicios especiales se cotizan por separado.").replace("4. Cotizar o pagar","4. Pago de demostración");
}
export function publicPriceMap(catalog){return Object.fromEntries(catalog.map((p,i)=>{const vs=p.items.filter((v,j)=>itemSellable(v,i+"-"+j));return [p.name.toLowerCase().replaceAll(" ","-"),vs.length?fmt(Math.min(...vs.map(v=>Math.round(v.price*100)))):null]}));}
