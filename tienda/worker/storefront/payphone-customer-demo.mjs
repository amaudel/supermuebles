import {receiptPDF} from "./receipt-pdf.mjs";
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
const destinations={loja:"Loja",ambato:"Ambato",manta:"Manta",azogues:"Azogues",machala:"Machala",riobamba:"Riobamba"};
const accessLabels={planta:"Planta baja",escaleras:"Escaleras",ascensor:"Ascensor por revisar","no-se":"Acceso por confirmar"};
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
 if(!payload||typeof payload!=="object"||Array.isArray(payload)||Object.keys(payload).some(k=>!["items","city","service","access","profile","address","destination","custom","consent","action","quote"].includes(k)))throw Error("Usa solo los datos ficticios del formulario.");
 const {lines,merchandise}=cartLines(catalog,payload.items);
 if(typeof payload.city!=="string"||typeof payload.service!=="string"||typeof payload.profile!=="string"||!Object.hasOwn(cities,payload.city)||!Object.hasOwn(services,payload.service)||!["planta","ascensor","escaleras","no-se"].includes(payload.access)||typeof payload.custom!=="boolean")throw Error("Elige la modalidad y ubicación.");
 const mode=payload.city==="retiro"?"retiro":"envio",service=mode==="retiro"?"puerta":payload.service;
 const fixture=fixtureDelivery(payload.profile,payload.city,payload.address);
 const outside=payload.city==="otro";
 if(outside){
  if(typeof payload.destination!=="string"||!Object.hasOwn(destinations,payload.destination))throw Error("Elige una ciudad de prueba para revisar la cobertura.");
  fixture.address=fixture.address.replace("Otra ciudad",destinations[payload.destination]);
 }else if(payload.destination!==undefined)throw Error("Elige la ciudad de entrega.");
 const delivery=outside?{available:false,reason:"La fábrica debe confirmar la cobertura."}:
  configuredDelivery({mode,city:payload.city,service,special:mode==="envio"&&payload.access!=="planta",custom:payload.custom},settings);
 const shipping=outside?null:mode==="retiro"||settings.freeShipping?0:delivery.available?delivery.cents:null;
 const extras=delivery.available?delivery.services:null;
 const total=delivery.available?merchandise+delivery.cents+delivery.services:null;
 if(total!==null&&(!Number.isSafeInteger(total)||total>1000000))throw Error("El total supera el límite de prueba.");
 const snapshot={lines,merchandise,shipping,extras,total,mode,city:outside?destinations[payload.destination]:cities[payload.city],service:mode==="retiro"?"Retiro en fábrica":services[service],access:mode==="retiro"?null:payload.access,accessLabel:mode==="retiro"?"":accessLabels[payload.access],custom:payload.custom,fixture,available:delivery.available,reason:delivery.available?"":delivery.reason,settingsRevision:settings.revision,policy:{revision:policy.revision,commercialConfirmed:policy.commercialConfirmed===true,privacyConfirmed:policy.privacyConfirmed===true},etaConfirmed:lines.every(l=>l.verified&&l.specs?.confirmed===true&&l.specs?.leadTime),tax:total===null?null:taxSplit(total,settings)};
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
 const receipt="DEMO-"+crypto.randomUUID().slice(0,12).toUpperCase();
 const pdf=btoa(receiptPDF({...q,ref:receipt,date:new Date().toISOString(),address:q.fixture.address,stage:0}));
 return reply({...q,receipt,pdf,status:"SIMULACION_COMPLETADA",providerConfirmed:false,emailSent:false});
 }catch(e){return reply({error:/^(Agrega|Carrito|Una pieza|Precio|Importe|Elige|Usa solo|El total)/.test(e?.message||"")?e.message:"No pudimos validar la demostración. Revisa el carrito y vuelve a intentar."},400);}
}
async function renderDemo(catalog,settings,policy){
 const data=catalog.flatMap((p,i)=>p.items.map((v,j)=>({sku:i+"-"+j,model:p.name,variant:v.name||"Variante pendiente",price:Math.round(Number(v.price)*100)||0,available:itemSellable(v,i+"-"+j),max:v.availability==="DISPONIBLE"?Math.min(v.stock,99):99,availability:v.availability||"POR_CONFIRMAR",verified:v.verified===true,specs:v.verified===true?v.specs||null:null,image:/^\/img\/catalogo\/[a-z0-9-]+\.webp$/.test(p.image||"")?p.image:""})));
 const s=JSON.stringify({data,free:settings.freeShipping===true}).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
 const policyContent=policies.map(([k,l])=>'<details><summary>'+esc(l)+(k==="privacy"?(policy.privacyConfirmed?"":" · pendiente"):(policy.commercialConfirmed?"":" · pendiente"))+'</summary><p>'+esc((k==="privacy"?policy.privacyConfirmed:policy.commercialConfirmed)?policy[k]||"Por confirmar":"Condición comercial pendiente de aprobación. No constituye una política vigente.")+'</p></details>').join("");
 const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Compra online · Supermuebles</title><style>'+CSS+'</style></head><body><header><a class="brand" href="/" aria-label="Inicio de Supermuebles"><svg aria-hidden="true" viewBox="0 0 1704 498"><use href="/img/logo.svg#logo"/></svg></a><a href="/catalogo">Volver al catálogo</a></header><div class="test">MODO TEST · Sin cobros ni pedidos reales</div><main><div class="eyebrow">COMPRA DIRECTA</div><h1>Completa tu compra</h1><div class="intro">Compra como invitado, sin crear una cuenta. <span id="shipping-intro">'+(settings.freeShipping?'Envío estándar gratis.':'Tarifa de entrega por confirmar.')+'</span></div><nav aria-label="Etapas de compra" class="step"><button type="button" id="step1" aria-current="step" aria-controls="stage1">01 · Carrito</button><button type="button" id="step2" aria-controls="stage2">02 · Entrega</button><button type="button" id="step3" aria-controls="stage3">03 · Revisar y pagar</button></nav><p id="error" role="alert" class="error" hidden></p><div class="layout"><section class="card"><div id="stage1"><h2>Tu carrito</h2><div id="cart"></div><p class="note">Precio por pieza. Las imágenes muestran ambientes de referencia.</p><p id="cart-total" class="badge" aria-live="polite"></p><button id="cart-next" class="primary" disabled>Continuar a entrega</button><a id="continue-shopping" class="subtle-link" href="/catalogo">← Seguir comprando en el catálogo</a></div><div id="stage2" hidden><h2>¿Dónde entregamos tu pedido?</h2><p class="note">Compra como invitado. Para esta prueba usamos datos ficticios.</p><details id="contact-options"><summary>Contacto · Cliente de prueba</summary><label for="profile">Perfil de prueba</label><select id="profile"><option value="demo1">Cliente de prueba 01</option><option value="demo2">Cliente de prueba 02</option></select><div class="fields"><label>Nombre<input id="name" readonly></label><label>Correo<input id="email" readonly></label><label>Teléfono<input id="phone" readonly></label></div></details><label for="city">Ciudad o retiro en fábrica</label><select id="city"><option value="">Selecciona ciudad o retiro</option>'+Object.entries(cities).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join("")+'</select><div id="outside" hidden><label for="destination">Ciudad de prueba</label><select id="destination"><option value="">Elige un destino de ejemplo</option>'+Object.entries(destinations).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select><p class="note">Confirmaremos la cobertura antes del pago.</p></div><div id="pickup" class="standard-delivery" hidden><strong>Retiro sin costo en Turi</strong><span>Sector San Pedro, Cuenca</span><small>Lunes a viernes de 8:00 a 12:00 y de 13:30 a 17:00. Sábados de 8:00 a 14:00. Coordina la fecha antes de ir.</small><a href="/visitanos#ubicacion" target="_blank" rel="noopener">Ver ubicación de la fábrica</a></div><div id="delivery"><div class="standard-delivery"><strong id="delivery-label">Entrega estándar hasta la puerta</strong><span id="delivery-fee">Gratis · $0,00</span><small>Dirección de prueba. Puedes cambiarla a continuación.</small></div><details><summary>Cambiar dirección de prueba</summary><label for="address">Dirección</label><select id="address"><option value="domicilio1">Domicilio ficticio A</option><option value="domicilio2">Domicilio ficticio B</option></select></details><details id="extra-options"><summary>Opciones adicionales · armado, escaleras u otros</summary><div class="fields"><label>Tipo de entrega<select id="service">'+Object.entries(services).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join("")+'</select></label><label>Acceso<select id="access"><option value="planta">Planta baja / acceso directo</option><option value="ascensor">Ascensor por revisar</option><option value="escaleras">Escaleras</option><option value="no-se">Por confirmar</option></select></label></div></details></div><details><summary>¿Necesitas personalizar o cotizar un juego completo?</summary><label class="check"><input id="custom" type="checkbox"> Solicitar cotización en lugar de compra directa.</label></details><p id="date-label" aria-live="polite" class="note">Fecha de entrega por confirmar.</p><button id="review" class="primary">Revisar y pagar</button><button id="back-cart" class="secondary">Volver al carrito</button></div><div id="stage3" hidden><h2 id="receiptTitle">Revisa y paga</h2><div id="payment"><div id="reviewbody"></div><div id="review-totals" class="mobile-totals"></div><details class="conditions"><summary>Condiciones de compra y privacidad</summary>'+policyContent+'</details><p id="payment-total" class="badge" aria-live="polite"></p><div id="acceptrow"><label class="check"><input id="accept" type="checkbox"> Confirmo el pedido y acepto las condiciones de prueba.</label><form id="payphone-form"><button type="submit" id="payphone-test" class="primary" disabled>Pagar con PayPhone TEST</button></form><p class="note">Pago seguro en PayPhone · modo TEST. No uses una tarjeta real.</p><details class="tools-test"><summary>Herramientas de prueba</summary><button id="simulate" class="secondary" disabled>Confirmar simulación de pago</button></details></div><div id="quote-needed" hidden><p>Guardaremos estas piezas y los datos ficticios en el panel de pruebas. Revisa el valor en este navegador antes de que venza la sesión de 24 horas. No se iniciará un pago.</p><button type="button" id="request-quote" class="primary">Solicitar cotización TEST</button></div><div class="edit-actions"><button id="edit" class="secondary">Editar entrega</button><button id="cancel" class="secondary">Editar carrito</button></div></div><div id="receipt" hidden></div></div><a class="subtle-link" id="check-status" href="/pedido/invitado-prueba">Consultar estado de mi pago o cotización</a></section><aside class="card summary"><div class="eyebrow">RESUMEN</div><h2>Tu compra</h2><div id="lines"></div><dl><div><dt>Muebles (IVA incluido)</dt><dd id="subtotal">—</dd></div><div><dt id="shipping-title">Envío</dt><dd id="shipping">'+(settings.freeShipping?'Gratis · $0,00':'Por confirmar')+'</dd></div><div><dt>Servicios adicionales</dt><dd id="services">Por confirmar</dd></div><div class="total"><dt>Total</dt><dd id="total">Por confirmar</dd></div></dl><p class="note">Sin recargos ocultos. Si hacen falta servicios especiales, no se habilita el pago hasta contar con cotización.</p></aside></div><footer>Demostración de compra · Sin ventas reales. <a id="privacy-open" href="/privacidad" aria-haspopup="dialog">Aviso de privacidad del sitio</a><dialog id="privacy-dialog" aria-labelledby="privacy-title"><div class="privacy-head"><h2 id="privacy-title">Aviso de privacidad</h2><button type="button" id="privacy-close" aria-label="Cerrar aviso de privacidad" autofocus>×</button></div><div id="privacy-body" aria-live="polite"></div><button type="button" id="privacy-back" class="primary">Volver a mi compra</button></dialog></footer></main><script>'+CLIENT.replace("/*data*/",()=>s)+'</script></body></html>';
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1],digest=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script)))));
 return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"origin","Content-Security-Policy":"default-src 'none'; script-src 'sha256-"+digest+"'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}
const CSS=`
#pickup[hidden],#outside[hidden],#delivery[hidden],#quote-needed[hidden]{display:none}
#check-status{margin-top:16px;border-top:1px solid #ded8ce;padding-top:12px}
#quote-needed{border-left:3px solid #a07949;padding-left:14px;margin:12px 0}
#delivery.coverage .standard-delivery{color:#684319;background:#fff6e6;border-color:#dfc390}
#destination[aria-invalid=true]{border:2px solid #9f2d20}

.mobile-totals{display:none}@media(max-width:760px){.mobile-totals{display:block;margin-top:12px}}main:has(#stage3:not([hidden])) #lines{display:none}
.tools-test,#extra-options,#contact-options{margin-top:10px}.standard-delivery{display:grid;gap:3px;background:#e8f1e9;border:1px solid #c7decf;border-radius:10px;padding:14px;margin-top:14px;color:#19583f}.standard-delivery span{font-weight:750}.standard-delivery small{color:#42515a}.subtle-link{display:flex;align-items:center;justify-content:center;min-height:44px;text-align:center;margin-top:10px;padding:10px;border:1px solid #a99f90;border-radius:8px;text-decoration:none;background:white}.subtle-link:hover{background:#f4f0e9}.quote-button{display:block;text-align:center;padding:13px;border:1px solid #934632;border-radius:8px;margin:12px 0}.edit-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.edit-actions button{font-size:14px}
@media(max-width:760px){main .layout .summary{display:none;grid-row:2}header{padding:10px 14px}.brand svg{width:145px}main{margin-top:12px}.test{padding:7px;font-size:12px}main>.eyebrow{display:none}main h1{font-size:30px;margin:4px 0 6px}.intro{font-size:14px}.step{margin:14px 0 10px}.step button{min-height:38px}.summary #lines{display:none}.summary h2{font-size:18px}.summary .eyebrow{display:none}.summary dl{margin:0}.summary .note{margin-bottom:6px}.card{padding:16px}.step button{min-height:48px;display:grid;align-items:center}}

@media(max-width:760px){main:has(#stage3:not([hidden])) .summary{grid-row:2}}
#city[aria-invalid="true"]{border:2px solid #9f2d20;background:#fff8f5}
#payment-total{font-weight:750;font-size:1.12rem}
.private-test{border-top:1px solid var(--line);margin-top:16px;padding:16px 0 8px}
.private-test h3{font-size:1.08rem;margin:0}
/* Payphone orange 500 / 600, from payphone.app. Dark text maintains AA contrast. */
#payphone-test{display:block;width:100%;text-align:center;border-radius:10px;padding:12px;background:#fe541d;color:#14100d}
#payphone-test:hover:not(:disabled){background:#f03406;color:#14100d}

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

:root{--ink:#293e4f;--rust:#a94633;--paper:#efeee9;--line:#ded8ce;--accent:#18654f}*{box-sizing:border-box}body{margin:0;background:var(--paper);font:16px/1.5 Archivo,system-ui,sans-serif;color:var(--ink)}header{display:flex;justify-content:space-between;align-items:center;padding:14px max(5vw,18px);background:#fffdfa;border-bottom:1px solid var(--line)}a{color:#934632;font-weight:650;text-decoration:underline}.brand{font-weight:900;font-size:20px;line-height:1;text-decoration:none;color:var(--ink);letter-spacing:-1px}.brand svg{display:block;width:174px;height:auto}.brand span{margin-left:3px}.brand small{display:block;font-size:10px;letter-spacing:.14em;margin-top:5px}.test{background:var(--ink);color:white;text-align:center;padding:10px;font-size:13px;font-weight:650}main{max-width:1180px;margin:32px auto;padding:0 24px 50px}.eyebrow{font-size:12px;letter-spacing:.16em;font-weight:800;color:var(--rust)}h1{font-size:clamp(32px,5vw,56px);line-height:1;margin:8px 0 10px;letter-spacing:-.035em}h2{font-size:23px;margin:0 0 12px;line-height:1.2}h3{font-size:17px}.intro{color:#53616a}.step{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:26px 0 16px}.step button{padding:10px 12px;border:1px solid transparent;border-radius:8px;background:#e6e2d9;font-weight:650;font-size:14px;text-align:left;min-width:0;overflow-wrap:break-word}.step button:hover:not([aria-current]){border-color:#934632;background:#f5eee6}.step button[data-complete]{border-color:#c7decf;background:#e8f1e9;color:#19583f}.step button[aria-current]{border-color:var(--ink)}.step [aria-current]{background:var(--ink);color:white}.layout{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(280px,1fr);align-items:start;gap:20px}.card{background:#fffdfa;border:1px solid var(--line);border-radius:16px;padding:24px;min-width:0}.summary{position:sticky;top:14px}.note{font-size:14px;color:#52616a}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}label{display:block;font-weight:650;margin:12px 0 5px}input,select,button{font:inherit}input:not([type=checkbox]),select{width:100%;min-width:0;border:1px solid #a99f90;border-radius:8px;padding:12px;color:var(--ink);background:white}input[readonly]{background:#f4f0e9;color:#42515a}input[type=checkbox]{width:20px;height:20px;flex:none}.check{display:flex;align-items:start;gap:10px;padding:10px 0}button{cursor:pointer;padding:12px 16px;min-height:44px;border-radius:8px;border:1px solid #a99f90;background:white;color:var(--ink);font-weight:700}button:disabled{cursor:not-allowed;opacity:.5}.primary{display:block;background:var(--rust);color:white;border:0;width:100%;margin-top:18px}.secondary{width:100%;margin-top:10px}.item{display:grid;grid-template-columns:64px minmax(0,1fr) 78px;gap:12px;align-items:center;border-bottom:1px solid var(--line);padding:12px 0}.item img{width:64px;height:62px;object-fit:cover;border-radius:6px}.item p{margin:0}.item input{padding:8px;text-align:center}.qtylabel{font-size:12px;margin:0}.item .remove{padding:2px 5px;font-size:13px;min-height:30px}.line{display:flex;gap:10px;justify-content:space-between;border-bottom:1px solid var(--line);padding:10px 0}.line span{min-width:0;overflow-wrap:anywhere}.line strong{white-space:nowrap}dl>div{display:flex;justify-content:space-between;gap:12px;margin:12px 0}dd{margin:0;font-weight:700;text-align:right}.total{border-top:2px solid var(--line);padding-top:16px;font-size:20px;font-weight:750}.badge{background:#e5f1e9;color:var(--accent);padding:12px;border-radius:8px}.warning{background:#fff1d7;color:#705021;padding:12px;border-radius:8px}.error{color:#9f2d20;background:#f8e2db;padding:12px;border-radius:8px}hr{border:0;border-top:1px solid var(--line);margin:24px 0}details{padding:10px 0;border-bottom:1px solid var(--line)}summary{cursor:pointer;font-weight:700}footer{font-size:13px;margin-top:24px;color:#52616a}[hidden]{display:none!important}:focus-visible{outline:3px solid #10766c;outline-offset:3px}@media(max-width:760px){main{padding:0 14px 38px;margin-top:20px}.layout{grid-template-columns:1fr}.summary{position:static;grid-row:1;padding:16px}.card{padding:16px}.step button{font-size:12px;padding:7px}.fields{grid-template-columns:1fr}.item{grid-template-columns:54px minmax(0,1fr) 66px}.item img{width:54px}.total{font-size:18px}}.layout>*{min-width:0}.line>span{min-width:0;overflow-wrap:anywhere}#check-status{text-align:center}@media print{#check-status{display:none!important}header,.test,.step,footer,button,.summary,#payment{display:none!important}main{margin:0;padding:0}body{background:white}.layout{display:block}.card{border:0}}
/* Quantity controls: keep the actual buttons mounted to preserve focus. */
#cart .item{grid-template-columns:64px minmax(0,1fr) 148px}
#cart .qty-controls{min-width:0}
#cart .qty-control{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;gap:4px;align-items:center;margin:4px 0}
#cart .qty-control button{width:40px;min-width:40px;min-height:44px;padding:0;font-size:20px;line-height:1}
#cart .qty-control button[aria-disabled="true"]{opacity:.5;cursor:not-allowed}
#cart .qty-control input{min-height:44px;padding:4px 2px;appearance:textfield}
#cart .qty-control input::-webkit-inner-spin-button,#cart .qty-control input::-webkit-outer-spin-button{appearance:none;margin:0}
#receipt .receipt-steps{list-style:none;margin:12px 0 20px;padding:0}
#receipt .receipt-steps li{display:flex;align-items:center;gap:10px;min-height:36px;color:#52616a}
#receipt .receipt-steps li[data-done]{color:var(--accent);font-weight:700}
#receipt .receipt-steps .step-marker{display:grid;place-items:center;flex:0 0 24px;height:24px;border:1px solid var(--line);border-radius:50%;font-size:14px}
#receipt .receipt-steps [data-done] .step-marker{background:#e5f1e9;border-color:#a4c6b7}
#receipt .receipt-steps .step-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media(max-width:760px){#cart .item{grid-template-columns:54px minmax(0,1fr)}#cart .qty-controls{grid-column:2;width:148px;max-width:100%}}

#receipt .receipt-actions{display:grid;grid-template-columns:1.4fr 1fr;gap:10px;margin:14px 0}
#receipt .receipt-actions>*{display:flex;align-items:center;justify-content:center;gap:8px;padding:12px;min-height:48px;border:1px solid #b9b5ac;border-radius:8px;text-decoration:none;font-weight:650}
#receipt .receipt-actions .save-receipt{background:#15583f;color:white;border-color:#15583f}
#receipt .receipt-total{color:#15583f;font-size:1.14rem;border-bottom:0;font-weight:700}
@media(max-width:540px){#receipt .receipt-actions{grid-template-columns:1fr}}
@media print{
 @page{size:A4;margin:14mm}
 #receipt .receipt-actions,#receipt .receipt-email,#receipt button{display:none!important}
 #receipt .line{padding:5px 0;break-inside:avoid}
 #receipt .receipt-steps{display:flex;break-inside:avoid}
 #receipt .receipt-steps li{flex:1;flex-direction:column;text-align:center;font-size:9pt}
 #receipt h3{break-after:avoid}
}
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
let cart=new Map(),quote=null,pending=false,stage=1,paymentAttempt=null;
try{const raw=localStorage.getItem(shared)??sessionStorage.getItem(key)??"[]";for(const [sku,n] of JSON.parse(raw)){const v=map.get(sku);if(v?.available&&Number.isInteger(n)&&n>0&&n<=v.max)cart.set(sku,n)}}catch{}
const err=msg=>{$("error").textContent=msg;$("error").hidden=!msg;if(msg)$("error").scrollIntoView({block:"nearest"});else{for(const id of ["city","destination"]){$(id).removeAttribute("aria-invalid");$(id).removeAttribute("aria-describedby")}}};
function clearReceipt(){try{sessionStorage.removeItem(receiptKey)}catch{}}
function save(){err("");try{localStorage.setItem(shared,JSON.stringify([...cart]))}catch{try{sessionStorage.setItem(key,JSON.stringify([...cart]))}catch{}}clearReceipt();quote=null;rememberDelivery();}
function profile(){const p=$("profile").value==="demo2"?2:1;$("name").value="Cliente de prueba 0"+p;$("email").value="cliente0"+p+"@example.invalid";$("phone").value=p===1?"+1 202-555-0100":"+1 202-555-0101"}
function currentItems(){return [...cart].map(([sku,n])=>({...map.get(sku),n}))}
function summary(q){const items=currentItems();$("lines").replaceChildren();if(q){for(const v of q.lines)line($("lines"),v.qty+" × "+v.variant,money(v.line));}else for(const v of items)line($("lines"),v.n+" × "+v.variant,money(v.price*v.n));$("subtotal").textContent=money(q?q.merchandise:items.reduce((a,v)=>a+v.price*v.n,0));const pickup=q?q.mode==="retiro":$("city").value==="retiro";
 $("shipping-title").textContent=pickup?"Retiro en Turi":"Envío";
 $("shipping").textContent=pickup?"Sin costo":$("city").value==="otro"||q?.shipping===null?"Por cotizar":q?q.shipping===0?"Gratis · "+money(0):money(q.shipping):cfg.free?"Gratis · "+money(0):"Por confirmar";
 $("services").textContent=q?money(q.extras):pickup?"No aplica":"Por confirmar";
 $("total").textContent=q?money(q.total):"Por confirmar"
}
function renderCart(){const box=$("cart");box.replaceChildren();if(!cart.size)box.append(node("p","Tu carrito está vacío. Ve al catálogo para elegir tus muebles.","note"));for(const v of currentItems()){const row=node("article",undefined,"item"),thumb=node("img");if(v.image)thumb.src=v.image;thumb.alt="Ambiente referencial: "+v.model;const info=node("div");info.append(node("p",v.model,"note"),node("strong",v.variant),node("p",money(v.price)+" / unidad"));let available=v.availability==="DISPONIBLE"&&v.verified?"Disponible":v.availability==="BAJO_PEDIDO"&&v.verified?"Bajo pedido":"Disponibilidad por confirmar";info.append(node("p",available,"note"));const sp=v.specs;if(sp?.confirmed){const detail=node("details");detail.append(node("summary","Detalles"),node("p","Medidas: "+sp.dimensions+" · Acabado: "+sp.finish+" · Incluye: "+sp.includes+" · Plazo: "+sp.leadTime,"note"));info.append(detail)}const controls=node("div",undefined,"qty-controls"),label=node("label","Cantidad","qtylabel"),group=node("div",undefined,"qty-control");
const qty=node("input"),minus=node("button","−"),plus=node("button","+");
qty.type="number";qty.id="qty-"+v.sku;label.htmlFor=qty.id;qty.min="1";qty.max=String(v.max);qty.step="1";qty.value=String(v.n);qty.setAttribute("aria-label","Cantidad de "+v.model+" "+v.variant);
minus.type=plus.type="button";minus.setAttribute("aria-label","Disminuir cantidad de "+v.model+" "+v.variant);plus.setAttribute("aria-label","Aumentar cantidad de "+v.model+" "+v.variant);
function syncButtons(){const n=cart.get(v.sku);minus.setAttribute("aria-disabled",String(n<=1));plus.setAttribute("aria-disabled",String(n>=v.max))}
function updateQty(n){if(!Number.isInteger(n)||n<1||n>v.max)return false;if(cart.get(v.sku)!==n){cart.set(v.sku,n);save();updateCartTotals()}syncButtons();return true}
qty.addEventListener("input",()=>{updateQty(Number(qty.value))});
qty.addEventListener("change",()=>{if(!updateQty(Number(qty.value))){err("Cantidad inválida o no disponible.");qty.value=String(cart.get(v.sku))}});
for(const [button,delta] of [[minus,-1],[plus,1]])button.addEventListener("click",()=>{if(button.getAttribute("aria-disabled")!=="true"){const n=cart.get(v.sku)+delta;if(updateQty(n))qty.value=String(n)}button.focus({preventScroll:true})});
syncButtons();group.append(minus,qty,plus);const remove=node("button","Quitar","remove");remove.type="button";remove.setAttribute("aria-label","Quitar "+v.variant);remove.addEventListener("click",()=>{cart.delete(v.sku);save();renderCart()});controls.append(label,group,remove);row.append(thumb,info,controls);box.append(row)}updateCartTotals()}
function updateCartTotals(){$("cart-next").disabled=!cart.size;$("review").disabled=!cart.size;$("cart-total").textContent="Subtotal (IVA incluido): "+money(currentItems().reduce((a,v)=>a+v.price*v.n,0));summary(null)}
function setStage(n){stage=n;for(let i=1;i<=3;i++){$("stage"+i).hidden=i!==n;if(i===n)$("step"+i).setAttribute("aria-current","step");else $("step"+i).removeAttribute("aria-current");$("step"+i).toggleAttribute("data-complete",i<n)}window.scrollTo({top:0,behavior:"instant"});err("")}
function payload(action){return {action,items:[...cart],city:$("city").value,...($("city").value==="otro"?{destination:$("destination").value}:{}),service:$("service").value,access:$("access").value,profile:$("profile").value,address:$("address").value,custom:$("custom").checked,...(action==="simulate"?{quote:quote?.quote,consent:$("accept").checked}: {})}}
async function call(action){const r=await fetch("/api/compra-demo",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload(action))}).catch(()=>{throw Error("Se perdió la conexión. Tu carrito sigue aquí. Vuelve a intentarlo.")});const out=await r.json();if(!r.ok)throw Error(out.error||"No pudimos validar la prueba.");return out}
function renderReview(q){const b=$("reviewbody");b.replaceChildren();for(const v of q.lines)line(b,v.qty+" × "+v.model+" · "+v.variant,money(v.line));const pickup=q.mode==="retiro";
 $("step3").textContent=q.available?"03 · Revisar y pagar":"03 · Cotización";
 $("receiptTitle").textContent=q.available?"Revisa y paga":"Revisa tu cotización";
 b.append(node("p",pickup?"Retiro sin costo · Fábrica de Turi, sector San Pedro. Fecha por confirmar.":"Entrega: "+q.fixture.address+" · "+q.service+" · "+q.accessLabel),node("p","Contacto: "+q.fixture.contact.name,"note"));
 if(q.custom)b.append(node("p","Personalización o juego completo por cotizar."));
 if(q.etaConfirmed)b.append(node("p","Plazos informados: "+q.lines.map(v=>v.specs.leadTime).join(" / "),"badge"));else b.append(node("p","Precios TEST. Disponibilidad y plazos pendientes de validación.","warning"));if(!q.available)b.append(node("p",(!pickup&&q.shipping===0?"Envío gratis. ":"")+"Tu solicitud necesita cotización antes de pagar.","warning"));const rt=$("review-totals");rt.replaceChildren();line(rt,"Muebles (IVA incluido)",money(q.merchandise));line(rt,pickup?"Retiro en Turi":"Envío",pickup?"Sin costo":q.shipping===null?"Por cotizar":q.shipping===0?"Gratis":money(q.shipping));if(q.extras!==0)line(rt,"Servicios adicionales",money(q.extras));$("acceptrow").hidden=!q.available;$("quote-needed").hidden=q.available;$("accept").checked=false;$("payphone-test").disabled=true;$("simulate").disabled=true;$("payment-total").textContent=q.available?"Total a pagar en TEST: "+money(q.total):"Total por cotizar";summary(q)}
function receiptView(r){$("payment").hidden=true;$("receipt").hidden=false;$("receiptTitle").textContent="Comprobante de simulación";const b=$("receipt");b.replaceChildren();b.append(node("p","Simulación completada · SIN COBRO REAL","badge"),node("p","Referencia: "+r.receipt),node("p","Este comprobante no es una factura ni una confirmación de PayPhone."));for(const v of r.lines)line(b,v.qty+" × "+v.model+" · "+v.variant,money(v.line));line(b,r.mode==="retiro"?"Retiro en Turi":"Envío",money(r.shipping));line(b,"Servicios",money(r.extras));line(b,"Total simulado",money(r.total));if(b.lastElementChild)b.lastElementChild.className="line receipt-total";const email=node("div",undefined,"receipt-email");email.append(node("p","Vista del correo de confirmación (no enviado)","note"),node("p","Para "+r.fixture.contact.email+" · Tu simulación por "+money(r.total)+" terminó. En una compra real recibirías confirmación y un acceso privado para consultar el estado."));b.append(email,node("h3","Seguimiento de ejemplo"));const steps=node("ol",undefined,"receipt-steps");for(const [i,name] of ["Simulación finalizada","Fabricación","Control de calidad",r.mode==="retiro"?"Listo para retiro":"Entrega programada",r.mode==="retiro"?"Retirado":"Entregado"].entries()){const item=node("li"),marker=node("span",i===0?"✓":"○","step-marker");marker.setAttribute("aria-hidden","true");if(i===0)item.setAttribute("data-done","");item.append(marker,node("span",i===0?"Hecha: ":"Pendiente: ","step-status"),node("span",name));steps.append(item)}b.append(steps);
 const actions=node("div",undefined,"receipt-actions");
 if(typeof r.pdf==="string"&&r.pdf.startsWith("JVBERi0")&&/^[A-Za-z0-9+/]+=*$/.test(r.pdf)){
  const save=node("a","Guardar como PDF","save-receipt");
  save.href="data:application/pdf;base64,"+r.pdf;
  save.download="Supermuebles-"+r.receipt+".pdf";
  save.insertAdjacentHTML("afterbegin",'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>');
  actions.append(save);
 }
 const print=node("button","Imprimir","print-receipt");
print.type="button";
print.insertAdjacentHTML("afterbegin",'<svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM17 11h1"/></svg>');
print.addEventListener("click",()=>window.print());const start=node("button","Volver al carrito","secondary");start.addEventListener("click",()=>navigateStage(1));actions.append(print);b.append(actions,start);summary(r);setStage(3)}
const deliveryKey="supermuebles:checkout:delivery:v2";
const choices=["profile","city","destination","address","service","access"];
function rememberDelivery(){
 try{sessionStorage.setItem(deliveryKey,JSON.stringify({items:[...cart],custom:$("custom").checked,
  ...Object.fromEntries(choices.map(id=>[id,$(id).value]))}))}catch{}
}
function restoreDelivery(){
 try{
  const d=JSON.parse(sessionStorage.getItem(deliveryKey));
  if(!cart.size||JSON.stringify(d?.items)!==JSON.stringify([...cart]))return;
  for(const id of choices)if([...$(id).options].some(o=>o.value===d[id]))$(id).value=d[id];
  $("custom").checked=d.custom===true;
 }catch{}
}
function deliveryLabel(){
 const pickup=$("city").value==="retiro",outside=$("city").value==="otro";
 const special=!pickup&&($("service").value!=="puerta"||$("access").value!=="planta");
 $("delivery").hidden=pickup;$("pickup").hidden=!pickup;$("outside").hidden=!outside;
 $("shipping-intro").hidden=pickup||outside;
 $("delivery").classList.toggle("coverage",outside);
 $("date-label").textContent=pickup?"Fecha de retiro por confirmar.":"Fecha de entrega por confirmar.";
 $("delivery-label").textContent=outside?"Cobertura por confirmar":special?"Entrega con servicios adicionales":"Entrega estándar hasta la puerta";
 $("delivery-fee").textContent=outside?"Destino sujeto a cotización":special?"Envío gratis · Servicios por cotizar/confirmar":"Gratis · "+money(0);
 const needsQuote=outside||$("custom").checked||(!pickup&&$("access").value!=="planta");
 $("review").textContent=needsQuote?"Revisar cotización":special?"Revisar entrega":"Revisar y pagar";
 $("step3").textContent=needsQuote?"03 · Cotización":"03 · Revisar y pagar";
 if(!pickup&&special)$("extra-options").open=true;
 if($("custom").checked)$("custom").closest("details").open=true;
 if(!quote)summary(null);
}
for(const id of [...choices,"custom"])$(id).addEventListener("change",()=>{
 profile();clearReceipt();quote=null;deliveryLabel();rememberDelivery();err("");
});
async function navigateStage(n){
 if(pending)return err("Espera a que termine la operación antes de cambiar de etapa.");
 if(n===stage)return;
 if(n<stage){editStep(n);return}
 if(!cart.size){setStage(1);err("Agrega al menos un mueble desde el catálogo antes de continuar.");return}
 if(n===2){setStage(2);return}
 // Never enter review until the cart and delivery pass the same server validation.
 if(stage!==2)setStage(2);
 if(!$("city").value){err("Antes de avanzar, selecciona la ciudad de entrega o el retiro en fábrica.");$("city").setAttribute("aria-invalid","true");$("city").setAttribute("aria-describedby","error");$("city").focus({preventScroll:true});return}
 if($("city").value==="otro"&&!$("destination").value){
  err("Elige una ciudad de prueba para revisar la cobertura.");$("destination").setAttribute("aria-invalid","true");$("destination").setAttribute("aria-describedby","error");$("destination").focus();return
 }
 rememberDelivery();pending=true;$("review").disabled=true;err("");
 const inputs=[...$("stage2").querySelectorAll("select,input")];inputs.forEach(x=>x.disabled=true);
 try{quote=await call("quote");$("payment").hidden=false;$("receipt").hidden=true;$("receiptTitle").textContent="Revisa y paga";setStage(3);renderReview(quote)}catch(e){err(e.message)}finally{pending=false;inputs.forEach(x=>x.disabled=false);$("review").disabled=!cart.size}
}
for(let i=1;i<=3;i++)$("step"+i).addEventListener("click",()=>navigateStage(i));
$("cart-next").addEventListener("click",()=>navigateStage(2));$("back-cart").addEventListener("click",()=>navigateStage(1));
$("review").addEventListener("click",()=>navigateStage(3));
function editStep(n){quote=null;clearReceipt();$("receipt").hidden=true;$("payment").hidden=false;$("receiptTitle").textContent="Revisa y paga";$("accept").checked=false;$("payphone-test").disabled=true;$("simulate").disabled=true;setStage(n);deliveryLabel()}
$("edit").addEventListener("click",()=>navigateStage(2));$("cancel").addEventListener("click",()=>navigateStage(1));
$("accept").addEventListener("change",()=>{const enabled=$("accept").checked&&quote?.available;$("payphone-test").disabled=!enabled;$("simulate").disabled=!enabled});
$("payphone-form").addEventListener("submit",e=>{e.preventDefault();return submitCheckout(false)});
$("request-quote").addEventListener("click",()=>submitCheckout(true));
async function submitCheckout(requestQuote){
 if(pending||!quote||requestQuote===quote.available||(!requestQuote&&!$("accept").checked))return;
 const button=$("payphone-test"),attemptKey="supermuebles:checkout:attempt:v1";
 let attempt=paymentAttempt?.quote===quote.quote?paymentAttempt.id:null;
 try{const saved=JSON.parse(sessionStorage.getItem(attemptKey)||"null");if(saved?.quote===quote.quote)attempt=saved.id}catch{}
 if(!attempt)attempt=crypto.randomUUID();paymentAttempt={quote:quote.quote,id:attempt};try{sessionStorage.setItem(attemptKey,JSON.stringify(paymentAttempt))}catch{}
 pending=true;$("request-quote").disabled=true;button.disabled=true;$("simulate").disabled=true;$("cancel").disabled=true;$("edit").disabled=true;$("accept").disabled=true;err("");
 try{
  const cartData=payload("simulate");
  if(requestQuote){cartData.action="request";cartData.consent=true}
  const r=await fetch(requestQuote?"/api/compra-demo/cotizacion":"/api/compra-demo/payphone",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({attempt,cart:cartData})});
  const out=await r.json();
  if(!r.ok){
   if(out.next==="/pedido/invitado-prueba"){location.assign(out.next);return}
   err(out.error||"No pudimos continuar. Revisa tu selección.");return
  }
  if(requestQuote&&out.next!=="/pedido/invitado-prueba")throw Error();
  const next=new URL(out.next,location.origin);
  if((next.origin===location.origin&&next.pathname==="/pedido/invitado-prueba")||next.origin==="https://pay.payphonetodoesposible.com"&&!next.username&&!next.password){if(typeof out.orderId==="string")try{sessionStorage.setItem("supermuebles:paid-cart:v1",JSON.stringify({id:out.orderId,items:[...cart]}))}catch{}pending=false;location.assign(next.href);return}
  throw Error();
 }catch{err("La conexión se interrumpió. Consulta el estado de tu pago o cotización antes de volver a intentar.")}
 finally{pending=false;$("request-quote").disabled=false;button.disabled=!$("accept").checked;$("simulate").disabled=!$("accept").checked;$("cancel").disabled=false;$("edit").disabled=false;$("accept").disabled=false}
}
$("simulate").addEventListener("click",async()=>{if(pending||!quote?.available||!$("accept").checked)return;pending=true;$("simulate").disabled=true;try{const r=await call("simulate");try{sessionStorage.setItem(receiptKey,JSON.stringify(r))}catch{}receiptView(r);(window.dataLayer??=[]).push({event:"purchase_demo_completed",environment:"demo"})}catch(e){editStep(2);err(e.message+" Edita y vuelve a revisar.")}finally{pending=false;$("simulate").disabled=!$("accept").checked}});
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
if(cart.size)(window.dataLayer??=[]).push({event:"begin_checkout",environment:"demo"});
restoreDelivery();profile();renderCart();deliveryLabel();
if(new URLSearchParams(location.search).get("paso")==="entrega"&&cart.size)setStage(2);
if(["invitado","nuevo"].some(k=>new URLSearchParams(location.search).has(k))){clearReceipt();try{sessionStorage.removeItem("supermuebles:checkout:attempt:v1")}catch{}history.replaceState(null,"",location.pathname)}
try{const r=JSON.parse(sessionStorage.getItem(receiptKey)||"null");if(r?.status==="SIMULACION_COMPLETADA"&&r.providerConfirmed===false&&r.emailSent===false&&Array.isArray(r.lines)&&r.lines.length===cart.size&&r.lines.every(v=>cart.get(v.sku)===v.qty)&&r.fixture?.contact)receiptView(r)}catch{}
`;
export async function preCheckoutUX(html,settings){
 const old=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];if(!old)throw Error("Interfaz no disponible");
 let script=old.replace('const go=path=>window.location.href=base+"/"+path;','const go=path=>window.location.href=path==="checkout"?"/pedido/compra-demo":base+"/"+path;');
 script=script.replace('link("2. Carrito","carrito","step-link")','link("2. Carrito","carrito","step-link")');
 if(settings.freeShipping)script=script.replace('$("summary-delivery").textContent=ok?(field("delivery-mode")==="retiro"&&stage!==3?"Sin costo":money(d.cents)):"Por confirmar";','$("summary-delivery").textContent="Gratis · "+money(0);');
 const digest=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script)))));
 return html.replace('href="/pedido/compra-demo">Continuar a la entrega','href="/pedido/compra-demo?paso=entrega">Continuar a la entrega').replace(/script-src 'sha256-[^']+'/, "script-src 'sha256-"+digest+"'").replace("<script>"+old+"</script>",()=>"<script>"+script+"</script>").replace("Vista de prueba para Milton.","Demostración de compra.").replace("No guarda pedidos ni procesa pagos. No ingreses datos personales.","No se procesan pagos ni pedidos reales. No ingreses datos personales.").replace("El subtotal de los productos conserva el IVA. El pago se habilita cuando se confirma la entrega y el total.","IVA incluido. "+(settings.freeShipping?"Envío estándar gratis. ":"")+"Los servicios especiales se cotizan por separado.").replace("4. Cotizar o pagar","4. Pago de demostración");
}
export function publicPriceMap(catalog){return Object.fromEntries(catalog.map((p,i)=>{const vs=p.items.filter((v,j)=>itemSellable(v,i+"-"+j));return [p.name.toLowerCase().replaceAll(" ","-"),vs.length?fmt(Math.min(...vs.map(v=>Math.round(v.price*100)))):null]}));}
