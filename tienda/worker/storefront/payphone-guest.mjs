import {receiptPDF,localDate} from "./receipt-pdf.mjs";
import {readPolicy,policySnapshot,policyHTML} from "./payphone-readiness.mjs";
import {validateFixtureInputs} from "./payphone-customer.mjs";
import {itemSellable,itemQtyAllowed} from "./payphone-catalog.mjs";
import {fixtureDelivery,readTracking,readRecentTracking,advanceTracking,contactDetails,trackingView,fulfillmentLabel} from "./payphone-fulfillment.mjs";
import {isAdmin,page,mac,eq} from "./payphone-probe.mjs";
import {readSettings,configuredDelivery,taxSplit} from "./payphone-settings.mjs";
import {calculateCart} from "./payphone-cart.mjs";
import {prepareTest,confirmTest} from "./payphone.mjs";
import {DEMO,demoQuote} from "./payphone-customer-demo.mjs";
const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev",ORIGIN="https://"+HOST;
export const GUEST="/pedido/invitado-prueba",ADMIN_GUEST="/api/admin/compras-invitado";
export const INTEGRATED="/api/compra-demo/payphone";
export const QUOTE_REQUEST="/api/compra-demo/cotizacion";
const testEnabled=env=>!["LIVE","PRODUCTION"].includes(env.COMMERCE_MODE)&&!["LIVE","PRODUCTION"].includes(env.PAYPHONE_MODE)&&!!env.PAYPHONE_TOKEN&&!!env.PAYPHONE_STORE_ID;
const ENTRY=GUEST+"/entrar",RETURN="/pago/resultado",COOKIE="sm_guest_test",TTL=86400;
const table="payphone_guest_test";
const schema="CREATE TABLE IF NOT EXISTS "+table+" (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('INVITADO','SOLICITADO','COTIZADO','PAGO_SOLICITADO','PAGO_NO_INICIADO','PAGO_CONFIRMADO','PAGO_CANCELADO','REVOCADO')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, lines_json TEXT, delivery_json TEXT, merchandise_cents INTEGER, shipping_cents INTEGER, services_cents INTEGER, total_cents INTEGER, base_cents INTEGER, tax_cents INTEGER, terms TEXT, production_days INTEGER, transit_days INTEGER, config_revision TEXT, payment_reference TEXT UNIQUE, provider_id INTEGER, interrupted_at TEXT)";
const validToken=t=>typeof t==="string"&&/^[0-9a-f]{64}$/.test(t);
const now=()=>Math.floor(Date.now()/1000),iso=()=>new Date().toISOString();
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>"$"+(n/100).toFixed(2), token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const hash=async t=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t))),b=>b.toString(16).padStart(2,"0")).join("");
const guestCookie=req=>(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1)||"";
const securePage=(title,body,status=200,extra={})=>page(title,'<style>main{min-width:0;overflow-wrap:anywhere}button,a.btn{max-width:100%}</style>'+body,status,{"Referrer-Policy":"same-origin",...extra});
const RETRY_WAIT=15*60*1000;
const RESUME_COOKIE="sm_resume_test",RESUME_SECONDS=600;
// Only reuse the original PayPhone form. Never accept a URL from the submitted form.
function paymentForm(url){
 const u=new URL(url);
 return u.origin==="https://pay.payphonetodoesposible.com"&&!u.username&&!u.password&&!u.hash&&
  /^\/(Anonymous|PayPhone)\/Index$/i.test(u.pathname)&&[...u.searchParams].length===1&&!!u.searchParams.get("paymentId");
}
const resumeProof=(env,row,value)=>mac(env.PAYPHONE_TOKEN,["sm-resume-v1",row.id,row.payment_reference,row.total_cents,value].join("."));
async function resumeCookie(env,row,url){
 const issued=now(),ttl=Math.min(RESUME_SECONDS,row.expires_at-issued);
 if(ttl<=0||url.length>1800||!paymentForm(url))return "";
 const value=(issued+ttl)+"."+btoa(url);
 return RESUME_COOKIE+"="+value+"."+await resumeProof(env,row,value)+"; Path="+GUEST+"; Secure; HttpOnly; SameSite=Lax; Max-Age="+ttl;
}
async function resumeTarget(req,env,row){
 if(!testEnabled(env)||row.status!=="PAGO_SOLICITADO"||row.provider_id!==null||!row.payment_reference||row.expires_at<=now())return null;
 const cookie=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(RESUME_COOKIE+"="));
 if(!cookie||cookie.length>2600)return null;
 const [expiry,encoded,proof,...rest]=cookie.slice(RESUME_COOKIE.length+1).split(".");
 if(rest.length||!validToken(proof)||!encoded||!/^\d+$/.test(expiry)||Number(expiry)<=now()||Number(expiry)>row.expires_at)return null;
 if(!eq(proof,await resumeProof(env,row,expiry+"."+encoded)))return null;
 const url=atob(encoded);
 return paymentForm(url)?{url,expiry:Number(expiry)}:null;
}
const unusedQuote=row=>row.status==="COTIZADO"&&!row.payment_reference;
const unverifiedAuto=row=>row.id.startsWith("AUTO-TEST-")&&row.status==="PAGO_SOLICITADO"&&row.provider_id===null;
const expiredAuto=row=>unverifiedAuto(row)&&Date.now()-Date.parse(row.updated_at)>=RETRY_WAIT;
const retryForm='<form method="post" action="'+GUEST+'"><input type="hidden" name="action" value="new-test"><label><input type="checkbox" name="no_payment" value="yes" required> No completé el pago ni recibí confirmación.</label><button type="submit">Volver a mi compra</button></form>';
const newTestForm='<form method="post" action="'+GUEST+'"><input type="hidden" name="action" value="new-test"><button type="submit">Iniciar otra compra TEST</button></form>';
const confirmDelay=30000;
const confirmForm=(id="")=>'<form method="post" action="'+(id?ADMIN_GUEST:GUEST)+'"><input type="hidden" name="action" value="reconcile">'+(id?'<input type="hidden" name="id" value="'+esc(id)+'">':'')+'<button type="submit">Volver a verificar con PayPhone TEST</button></form>';
const guestBack='<p><a class="btn" href="'+GUEST+'">Ver mi compra de prueba</a></p>';
const adminBack='<p><a class="btn" href="'+ADMIN_GUEST+'">Invitaciones y solicitudes TEST</a></p><p><a href="/admin/">Volver al panel</a></p>';
const fail=(title,body,status=400)=>securePage(title,'<p>'+body+'</p>'+guestBack,status);
const redirect=(loc,headers={})=>new Response(null,{status:303,headers:{Location:loc,"Cache-Control":"no-store","Referrer-Policy":"no-referrer",...headers}});
const apiEnv=env=>({PAYPHONE_MODE:"TEST",PAYPHONE_TOKEN:env.PAYPHONE_TOKEN,PAYPHONE_STORE_ID:env.PAYPHONE_STORE_ID});
const money=v=>{if(typeof v!=="string"||!/^\d{1,4}(?:\.\d{1,2})?$/.test(v))throw Error("Monto inválido");return Math.round(Number(v)*100);};
const label=x=>({retiro:"Retiro en fábrica de Turi",cuenca:"Cuenca",quito:"Quito",guayaquil:"Guayaquil",otro:"Otra ciudad",puerta:"Hasta la puerta",interior:"Dentro del domicilio",armado:"Armado o instalación"})[x]||"Por confirmar";
async function init(db){await db.prepare(schema).run();}
async function byToken(db,t){if(!validToken(t))return null;try{return await db.prepare("SELECT * FROM "+table+" WHERE token_hash=? AND (expires_at>? OR (status='PAGO_CONFIRMADO' AND expires_at+2505600>?)) AND status<>'REVOCADO'").bind(await hash(t),now(),now()).first();}catch(e){if(/no such table/i.test(String(e)))return null;throw e;}}
async function byID(db,id){return await db.prepare("SELECT * FROM "+table+" WHERE id=?").bind(id).first();}
function listItems(lines){return '<ul>'+lines.map(x=>'<li>'+x.qty+' × '+esc(x.model)+' · '+esc(x.variant)+' — '+fmt(x.line_cents)+'</li>').join("")+'</ul>';}
const isPickup=row=>JSON.parse(row.delivery_json).mode==="retiro";
const deliveryCost=row=>(isPickup(row)?"Retiro en Turi sin costo":"Envío: "+fmt(row.shipping_cents));
const timing=row=>isPickup(row)?"Retiro en Turi · Sector San Pedro. Coordina la fecha antes de ir.":"Fabricación orientativa: "+row.production_days+" días · Entrega orientativa: "+row.transit_days+" días.";
function totals(row){return '<p>Muebles con IVA: '+fmt(row.merchandise_cents)+'<br>'+deliveryCost(row)+'<br>Servicios: '+fmt(row.services_cents)+'</p><h2>Total '+fmt(row.total_cents)+' USD</h2><p>Base: '+fmt(row.base_cents)+' · IVA: '+fmt(row.tax_cents)+'</p>';}
function summary(row){
 const d=JSON.parse(row.delivery_json);
 const details=d.mode==="retiro"?["Retiro en fábrica de Turi"]:[d.destination||label(d.city),label(d.service),d.accessLabel||(d.special?"Maniobras especiales":"")];
 if(d.custom)details.push("Personalización o juego completo");
 return '<p style="overflow-wrap:anywhere">Solicitud <strong>'+esc(row.id)+'</strong> · '+details.filter(Boolean).map(esc).join(" · ")+'</p>'+listItems(JSON.parse(row.lines_json));
}
const qStyles='style="width:100%;padding:10px;border:1px solid #c7bcae;border-radius:6px"';
function guestCatalog(catalog,settings){return (settings?.freeShipping?'<p style="background:#e8f3eb;color:#176448;padding:12px;border-radius:8px;font-weight:700">Envío gratis en compras online. Servicios adicionales por separado.</p>':"")+'<p>Elige las piezas y la modalidad. Solo referencias de prueba; no ingreses datos personales. Las piezas que requieren confirmar precio y los juegos a medida quedan fuera de esta simulación.</p><form method="post" action="'+GUEST+'"><input type="hidden" name="action" value="request">'+catalog.map((p,i)=>'<details style="border:1px solid #d9d1c5;border-radius:8px;margin:14px 0;padding:12px"><summary style="cursor:pointer;font-weight:700">'+esc(p.name)+'</summary>'+(/^\/img\/catalogo\/[a-z0-9-]+\.webp$/.test(p.image||"")?'<img src="'+esc(p.image)+'" alt="'+esc(p.name)+'" style="width:100%;border-radius:8px;margin-top:12px">':'')+p.items.map((v,j)=>itemSellable(v,i+"-"+j)?'<label>'+esc(v.name)+' · '+fmt(Math.round(v.price*100))+' por unidad<input '+qStyles+' type="number" min="0" max="'+(v.availability==="DISPONIBLE"?Math.min(v.stock,99):99)+'" step="1" value="0" name="q_'+i+'-'+j+'"></label>':'<p>'+esc(v.name||"Variante pendiente de identificar")+' — requiere confirmar precio.</p>').join("")+'</details>').join("")+'<h2>Entrega</h2><label>Destino<select '+qStyles+' name="city"><option value="retiro">Retiro en Turi (sin costo)</option><option value="cuenca">Cuenca</option><option value="quito">Quito</option><option value="guayaquil">Guayaquil</option><option value="otro">Otra ciudad</option></select></label><label>Servicio<select '+qStyles+' name="service"><option value="puerta">Hasta la puerta</option><option value="interior">Dentro del domicilio</option><option value="armado">Con armado</option></select></label><label><input type="checkbox" name="special" value="yes"> Acceso especial, escaleras o maniobras</label><h2>Datos de contacto y entrega (ficticios)</h2><p>Selecciona un perfil de prueba. Nunca se enviará un mensaje ni se registrarán datos de una persona real.</p><label>Comprador de prueba<select '+qStyles+' name="profile" required><option value="demo1">Cliente de prueba 01 · cliente01@example.invalid · +1 202-555-0100</option><option value="demo2">Cliente de prueba 02 · cliente02@example.invalid · +1 202-555-0101</option></select></label><label>Dirección de entrega ficticia<select '+qStyles+' name="address" required><option value="domicilio1">Domicilio ficticio A</option><option value="domicilio2">Domicilio ficticio B</option></select></label><p>Para retiro, el destino siempre será la fábrica en Turi.</p><label><input type="checkbox" name="test" value="yes" required> Confirmo que es una compra de prueba sin cargo real.</label><button>Continuar con mi compra TEST</button></form>';}
async function entryPage(){
 // El fragmento nunca se envía al servidor ni aparece en un query de acceso.
 const script='(()=>{const code=location.hash.slice(1);if(/^[0-9a-f]{64}$/.test(code)){history.replaceState(null,"",location.pathname);document.getElementById("invite-token").value=code;document.getElementById("invite-form").requestSubmit();}})();';
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script));
 const b64=btoa(String.fromCharCode(...new Uint8Array(digest)));
 return securePage("Compra como invitado",'<p>Este acceso es exclusivo para compradores de prueba invitados. Abre el enlace privado que te entregó Supermuebles o pega su código de prueba.</p><form id="invite-form" method="post" action="'+GUEST+'"><input type="hidden" name="action" value="enter"><label>Código de invitación <input id="invite-token" name="token" type="password" autocomplete="off" '+qStyles+' required></label><button>Iniciar compra TEST</button></form><script>'+script+'</script>',200,{"Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-"+b64+"'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
}
const receiptCSS=`
body{color:#28332e;background:#f4f2ec}
main{max-width:680px;width:100%;padding:clamp(20px,5vw,38px);display:flex;flex-direction:column;border-top:4px solid #a94633}
main>small,main>b.badge{display:none}
.receipt-brand{display:flex;order:-1;align-items:center;justify-content:space-between;border-bottom:1px solid #dedbd4;padding-bottom:16px}
.receipt-brand svg{width:min(48%,148px);height:auto}
.receipt-brand b{background:#f7f1eb;color:#8e3928;font-size:11px;letter-spacing:.06em;padding:5px 10px;border-radius:5px}
h1{font:normal clamp(26px,5vw,36px)/1.2 Georgia,serif;margin:20px 0 4px}
h2{font-size:1.08rem;margin:16px 0 10px}
.receipt-date,.receipt-note,.receipt-id{font-size:.875rem;color:#515d57;margin:4px 0 12px}
.receipt-id{overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.receipt-total{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 14px;background:#e8f3ed;color:#13553d;border-radius:10px;padding:14px 16px;margin:6px 0 14px;line-height:1.35}
.receipt-total strong{font-size:1.5rem;letter-spacing:-.03em}
.receipt-actions{display:grid;grid-template-columns:1.4fr 1fr;gap:10px;margin:0 0 12px}
.receipt-actions a,.receipt-actions button,.receipt-next button{display:flex;justify-content:center;align-items:center;gap:8px;padding:12px 10px;min-height:48px;border:1px solid #b9b5ac;background:white;color:#28332e;text-decoration:none;border-radius:8px;font-weight:650}
.receipt-actions a{color:white;background:#15583f;border-color:#15583f}
.receipt-actions svg{flex:none}
.receipt-items{border-collapse:collapse;width:100%;font-size:.94rem;font-variant-numeric:tabular-nums}
.receipt-items th,.receipt-items td{padding:9px 6px;text-align:left;border-bottom:1px solid #dedbd4}
.receipt-items th{font-size:.8rem;background:#f7f5f0}
.receipt-items tr>*:last-child{text-align:right;white-space:nowrap}
.receipt-items small{font-size:.85rem;color:#515d57;display:block;letter-spacing:normal}
.receipt-breakdown{margin:12px 0;font-variant-numeric:tabular-nums}
.receipt-breakdown div{display:flex;justify-content:space-between;gap:10px;margin:3px 0}
.receipt-breakdown dd{margin:0}
.receipt-breakdown div:last-child{border-top:1px solid #dedbd4;padding-top:8px;margin-top:8px;color:#13553d;font-weight:700}
.receipt-info summary{cursor:pointer;font-weight:600}
.receipt-track{border-block:1px solid #dedbd4;padding:14px 0;margin:12px 0}
.receipt-track h2{margin:0}
.receipt-track p,.receipt-info p{margin:5px 0;font-size:.91rem}
.receipt-track ol{list-style:none;margin:10px 0;padding:0}
.receipt-track li{display:flex;align-items:center;gap:8px;padding:5px 0;font-size:.88rem}
.receipt-track li span{display:grid;place-items:center;background:#f5f3ee;border:1px solid #cccac4;border-radius:50%;width:24px;height:24px;flex:none}
.receipt-track li.done{color:#13553d;font-weight:700}
.receipt-track .done span{background:#15583f;color:white;border-color:#15583f}
.receipt-track time{margin-left:auto;font-size:.8rem;font-weight:400}
.receipt-next{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
#cart-result:empty{display:none}
@media(max-width:520px){body{padding:10px}main{padding:18px}.receipt-actions{grid-template-columns:1fr}.receipt-total strong{width:100%}.receipt-track li{flex-wrap:wrap}.receipt-track time{width:100%;margin-left:32px}}
@page{size:A4;margin:14mm}
@media print{
 body,main{display:block;background:white;margin:0;padding:0;max-width:none;min-height:0;border:0;font:10pt/1.3 Arial,sans-serif}
 main{border-top:3px solid #a94633;padding-top:12pt}
 .receipt-brand{padding-bottom:10pt}.receipt-brand svg{width:100pt}
 main>h1,.receipt-actions,.receipt-next,#cart-result,.receipt-info details{display:none!important}
 .receipt-print-title{display:block!important;font:22pt Georgia,serif;margin:14pt 0 4pt}
 .receipt-total{border:1px solid #cedfd5;margin:10pt 0;padding:12pt;display:flex;flex-wrap:nowrap}
 .receipt-total strong{width:auto;font-size:17pt}
 .receipt-items{font-size:10pt}.receipt-items td,.receipt-items th{padding:5pt}
 .receipt-track,.receipt-info,.receipt-breakdown,.receipt-items tr{break-inside:avoid}
 .receipt-track ol{display:flex;justify-content:space-between;align-items:flex-start}
 .receipt-track li{display:flex;flex-direction:column;text-align:center;flex:1;font-size:9pt;gap:4pt}
 .receipt-track li span,.receipt-track .done span{border:1px solid currentColor;color:inherit}
 .receipt-track time{font-size:8pt;margin:0;width:auto}
 .receipt-track{padding:9pt 0}.receipt-track p,.receipt-info p,.receipt-note,.receipt-date,.receipt-id{font-size:9pt}
}
`;
function confirmedReceipt(row,events){
 const d=JSON.parse(row.delivery_json);
 const lines=JSON.parse(row.lines_json).map(x=>({model:x.model,variant:x.variant,unit:x.unit_cents,qty:x.qty,line:x.line_cents}));
 return {provider:row.provider_id,ref:row.payment_reference,date:row.updated_at,lines,mode:d.mode,
  address:d.address,service:[label(d.service),d.accessLabel].filter(Boolean).join(" · "),
  total:row.total_cents,merchandise:row.merchandise_cents,shipping:row.shipping_cents,extras:row.services_cents,
  tax:{base:row.base_cents,tax:row.tax_cents},stage:events.length};
}
const receiptKey=row=>hash("receipt."+row.id+"."+row.payment_reference);
async function downloadReceipt(env,row,key){
 if(!row||row.status!=="PAGO_CONFIRMADO"||!row.provider_id||key!==await receiptKey(row))
  return fail("Comprobante no disponible","Consulta tu compra desde el navegador donde completaste la prueba.",404);
 const events=await readTracking(env.DB,row.id);
 return new Response(receiptPDF(confirmedReceipt(row,events)),{headers:{
  "Content-Type":"application/pdf","Content-Disposition":'attachment; filename="Supermuebles-TEST-'+row.provider_id+'.pdf"',
  "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"
 }});
}
function receiptTracking(row,events){
 const stages=["PAGO_CONFIRMADO","EN_PREPARACION",...(isPickup(row)?["LISTO_RETIRO","RETIRADO"]:["EN_RUTA","ENTREGADO"])];
 return '<section class="receipt-track"><h2>Seguimiento de prueba</h2><p>Estado actual: <strong>'+esc(fulfillmentLabel(stages[events.length]))+'</strong></p><ol>'+
  stages.map((s,i)=>{
   const event=events[i-1],done=i<=events.length;
   return '<li class="'+(done?"done":"")+'"'+(i===events.length?' aria-current="step"':'')+'><span aria-hidden="true">'+(done?"✓":i+1)+'</span>'+esc(fulfillmentLabel(s))+(event?'<time>'+esc(localDate(event.created_at))+'</time>':'')+'</li>';
  }).join("")+'</ol></section>';
}
// Only payment verification can reach this receipt. Clear the original cart once,
// and never remove a cart that has been edited in another tab.
async function confirmedPage(row,events){
 const order={id:row.id,items:JSON.parse(row.lines_json).map(x=>[x.sku,x.qty])};
 const data=JSON.stringify(order).replace(/</g,"\\u003c");
 const script='(()=>{const order='+data+';const shared="supermuebles:prueba-milton:carrito:v1:compartido",key="supermuebles:prueba-milton:carrito:v1",paid="supermuebles:paid-cart:v1";const norm=a=>Array.isArray(a)?JSON.stringify(a.map(x=>[String(x[0]),Number(x[1])]).sort((a,b)=>a[0].localeCompare(b[0]))):"";try{const saved=JSON.parse(sessionStorage.getItem(paid)||"null");if(saved?.id===order.id&&norm(saved.items)===norm(order.items)){let raw;try{raw=localStorage.getItem(shared)}catch{}const current=JSON.parse(raw??sessionStorage.getItem(key)??"[]");if(norm(current)===norm(order.items)){try{localStorage.setItem(shared,"[]")}catch(e){if(raw!==null&&raw!==undefined)throw e}sessionStorage.setItem(key,"[]");document.getElementById("cart-result").textContent="Tu carrito se actualizó automáticamente."}else{document.getElementById("cart-result").textContent="Conservamos el carrito porque cambió después de iniciar el pago."}sessionStorage.removeItem(paid)}}catch{}document.getElementById("print-confirmed").addEventListener("click",()=>print())})()';
 const digest=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script)))));
 const r=confirmedReceipt(row,events);
 const rows=r.lines.map(item=>'<tr><td>'+item.qty+'</td><td><b>'+esc(item.model)+'</b><small>'+esc(item.variant)+' · '+fmt(item.unit)+' c/u</small></td><td>'+fmt(item.line)+'</td></tr>').join("");
 const breakdown=[["Muebles con IVA",fmt(r.merchandise)],[isPickup(row)?"Retiro en Turi sin costo":"Envío",fmt(r.shipping)],["Servicios",fmt(r.extras)],["Total USD",fmt(r.total)]];
 const href=GUEST+"?comprobante="+await receiptKey(row);
 const body=`<style>${receiptCSS}</style>
 <div class="receipt-brand"><svg role="img" aria-label="Supermuebles Cuenca" viewBox="0 0 1704 498"><use href="/img/logo.svg#logo"/></svg><b>MODO PRUEBA</b></div>
 <strong hidden class="receipt-print-title">Comprobante de pago</strong>
 <p class="receipt-date">${esc(localDate(r.date))} · Cuenca, Ecuador</p>
 <div class="receipt-total"><b>✓ Pago TEST confirmado</b><strong>${fmt(r.total)} USD</strong></div>
 <div class="receipt-actions">
  <a href="${href}" download="Supermuebles-TEST-${r.provider}.pdf"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" fill="none"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>Guardar como PDF</a>
  <button type="button" id="print-confirmed"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM17 11h1"/></svg>Imprimir</button>
 </div>
 <p class="receipt-id">PayPhone · Transacción <b>${esc(r.provider)}</b><br>Referencia ${esc(r.ref)}</p>
 <table class="receipt-items"><thead><tr><th>Cant.</th><th>Producto</th><th>Importe</th></tr></thead><tbody>${rows}</tbody></table>
 <dl class="receipt-breakdown">${breakdown.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join("")}</dl>
 <div class="receipt-info"><p>Base ${fmt(r.tax.base)} · IVA ${fmt(r.tax.tax)}</p>
 <p>${isPickup(row)?"Retiro en fábrica de Turi · Sector San Pedro":esc([r.address,r.service].filter(Boolean).join(" · "))}</p>
 <details><summary>Datos de entrega de prueba</summary>${contactDetails(row)}<p>${timing(row)}</p></details></div>
 ${receiptTracking(row,events)}
 <p class="receipt-note">Documento de prueba. Sin cobro ni pedido real. Sin validez tributaria.</p>
 <p class="receipt-note" id="cart-result" role="status"></p><div class="receipt-next">${newTestForm}<a href="/catalogo">Seguir viendo muebles</a></div>
 <script>${script}</script>`;
 return securePage("Compra TEST confirmada",body,200,{"Content-Security-Policy":"default-src 'none'; script-src 'sha256-"+digest+"'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
}
// The clock only controls the display. The server rechecks every POST.
async function paymentState(req,env,row){
 if(!row||row.status!=="PAGO_SOLICITADO")return {phase:"closed"};
 const remaining=ms=>Math.max(0,Math.ceil((Date.parse(row.updated_at)+ms-Date.now())/1000));
 if(!testEnabled(env))return {phase:"unavailable"};
 if(row.provider_id){
  const seconds=remaining(confirmDelay);
  return {phase:seconds?"checking":"verify",seconds};
 }
 const target=await resumeTarget(req,env,row);
 if(target)return {phase:"resume",seconds:Math.max(1,target.expiry-now())};
 if(!unverifiedAuto(row))return {phase:"support"};
 const seconds=remaining(RETRY_WAIT);
 return {phase:seconds?"waiting":"retry",seconds};
}
const paymentScript=`(()=>{
 const box=document.getElementById("payment-state"),note=document.getElementById("status-note"),
 clock=document.getElementById("remaining"),link=document.getElementById("check-state");
 const phase=box.dataset.phase,endpoint=link.pathname;
 const deadline=seconds=>Number(seconds)>0?Date.now()+Number(seconds)*1000:0;
 let until=deadline(box.dataset.seconds),busy=false,sending=false;
 let next=Date.now()+20000,limit=Date.now()+16*60*1000;
 async function check(manual=false){
  if(busy||sending||document.hidden)return;
  busy=true;
  if(manual)note.textContent="Consultando tu compra…";
  try{
   const r=await fetch(endpoint+"?estado=1",{cache:"no-store",signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error();
   const state=await r.json();
   if(sending)return;
   if(state.phase!==phase){location.replace(endpoint);return}
   until=deadline(state.seconds);
   if(phase==="resume")box.querySelector("form").hidden=false;
   note.textContent=manual?"Estado actualizado. Aún no recibimos la confirmación.":"";
  }catch{
   if(clock&&!until)clock.textContent="unos instantes";
   note.textContent="No pudimos actualizar el estado. Revisa tu conexión y vuelve a consultar antes de pagar.";
  }finally{busy=false;next=Date.now()+20000}
 }
 function tick(){
  if(document.hidden||sending)return;
  const seconds=Math.max(0,Math.ceil((until-Date.now())/1000));
  if(clock&&until)clock.textContent=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
  if(until&&seconds===0){
   until=0;
   if(clock)clock.textContent="Actualizando…";
   if(phase==="resume")box.querySelector("form").hidden=true;
   return check();
  }else if(Date.now()>=next&&Date.now()<limit)return check();
 }
 if(!window.fetch||!window.AbortSignal||!AbortSignal.timeout)return;
 const automatic=document.getElementById("auto-note");
 if(automatic)automatic.hidden=false;
 link.addEventListener("click",e=>{if(!e.ctrlKey&&!e.metaKey){e.preventDefault();return check(true)}});
 box.addEventListener("submit",e=>{
  if(sending){e.preventDefault();return}
  sending=true;
  const button=e.target.querySelector("button");
  button.disabled=true;
  button.textContent=phase==="verify"?"Verificando…":"Continuando…";
 });
 window.addEventListener("pageshow",e=>{if(e.persisted)location.replace(endpoint)});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden){tick();check()}});
 tick();setInterval(tick,1000);
})();`;
const paymentStyle='<style>#payment-state[data-phase=verify] #check-state{display:none}#payment-state button,#check-state{width:100%;text-align:center;min-height:48px;line-height:1.35}#payment-state button:disabled{opacity:.72}#check-state{background:white;color:#594431;border:1px solid #cfc3b4;margin-top:10px}#payment-state .total{font-size:1.2rem;font-weight:700;margin:14px 0 8px}#remaining{font-variant-numeric:tabular-nums}#payment-state label{display:flex;align-items:flex-start;gap:10px;cursor:pointer}#payment-state input[type=checkbox]{flex:none;width:21px;height:21px;margin:2px 0}#status-note:empty{display:none}#status-note{background:#f6f3ef;padding:10px;border-radius:8px}details{border-top:1px solid #e3ded7;padding-top:12px;margin-top:16px}summary{cursor:pointer;font-weight:600;padding:6px 0}#payment-state a:not(.btn){display:inline-block;padding:10px 0}</style>';
async function pendingPage(row,common,state){
 const {phase,seconds=0}=state;
 const timer='<strong id="remaining" role="timer">'+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,"0")+'</strong>';
 let title="Confirmación de pago pendiente",body="";
 if(phase==="resume"){
  title="Continúa con PayPhone";
  body='<p>Si saliste sin pagar, puedes volver ahora al mismo formulario. Tu carrito sigue guardado.</p>'+
   '<form method="post" action="'+GUEST+'"><input type="hidden" name="action" value="resume"><input type="hidden" name="reference" value="'+esc(row.payment_reference)+'"><button type="submit">Retomar pago con PayPhone TEST</button></form>';
 }else if(phase==="checking"||phase==="verify"){
  title="Verifica tu pago";
  body='<p>Recibimos la referencia de PayPhone. No vuelvas a pagar.</p>'+(phase==="checking"?
   '<p>Podrás volver a verificar en '+timer+'.</p><noscript>Cuando pase ese tiempo, consulta el estado.</noscript>':confirmForm());
 }else if(phase==="retry"){
  title="Intentar nuevamente";
  body='<p>Tu carrito sigue guardado. Si saliste sin pagar, puedes revisar tu compra y generar otro enlace. El intento anterior sigue sin confirmar.</p>'+retryForm;
 }else if(phase==="waiting"){
  title="Tu carrito sigue guardado";
  body='<p>El enlace anterior ya no está disponible. Para evitar un pago duplicado, podrás volver a intentarlo en '+timer+'.</p><noscript>Cuando pase ese tiempo, consulta el estado.</noscript>';
 }else{
  if(row.interrupted_at)title="Saliste de PayPhone sin confirmar";
  body='<p>No hay un enlace disponible. Si necesitas ayuda, comparte con Supermuebles el número de solicitud que aparece en el detalle.</p>';
 }
 if(!row.provider_id)body+='<p><strong>¿Ya pagaste?</strong> No repitas el pago. Consulta si llegó la confirmación.</p>';
 if(phase==="waiting"||phase==="checking")body+='<p id="auto-note" hidden>Esta página se actualiza sola.</p>';
 const html=paymentStyle+'<section id="payment-state" data-phase="'+phase+'" data-seconds="'+seconds+'"><p class="total">Total '+fmt(row.total_cents)+' USD</p>'+body+
  '<a class="btn" id="check-state" href="'+GUEST+'">Consultar estado de mi pago</a><p id="status-note" role="status"></p>'+
  '<a href="/catalogo" target="_blank" rel="noopener">Seguir viendo muebles en otra pestaña</a></section>'+
  '<details><summary>Ver detalle de mi compra</summary>'+common+'</details><script>'+paymentScript+'</script>';
 const digest=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(paymentScript)))));
 return securePage(title,html,200,{"Referrer-Policy":"origin","Content-Security-Policy":"default-src 'none'; script-src 'sha256-"+digest+"'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self' https://pay.payphonetodoesposible.com; base-uri 'none'; frame-ancestors 'none'"});
}
function viewGuest(row,catalog,events=[],settings,state){
 if(row.status==="INVITADO")return securePage("Elige tus muebles",guestCatalog(catalog,settings),200,{"Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
 if(row.status==="SOLICITADO")return securePage("Solicitud recibida",summary(row)+contactDetails(row)+'<p>Subtotal con IVA: '+fmt(row.merchandise_cents)+'</p><p>La fábrica revisará tu solicitud TEST antes de habilitar el pago. Conserva este navegador y actualiza aquí para ver la cotización durante la vigencia de tu sesión.</p><p><a class="btn" href="'+GUEST+'">Actualizar cotización</a></p>'+newTestForm.replace("Iniciar otra compra TEST","Descartar esta solicitud y volver"));
 const common=summary(row)+contactDetails(row)+totals(row)+'<p>'+timing(row)+'</p>'+(row.terms?'<p>Condiciones TEST: '+esc(row.terms)+'</p>':'');
 if(row.status==="COTIZADO")return securePage("Tu cotización está lista",common+policyHTML(JSON.parse(row.delivery_json).policy)+'<p>Importe fijado en el servidor. No puedes modificarlo desde este enlace. No se harán cargos reales.</p><form method="post" action="'+GUEST+'"><input type="hidden" name="action" value="pay"><label><input type="checkbox" name="test" value="yes" required> Acepto el total y las condiciones TEST. Confirmo que es una prueba.</label><button>Aceptar e ir a PayPhone TEST</button></form>'+newTestForm+guestBack,200,{"Referrer-Policy":"origin"});
 if(row.status==="PAGO_CONFIRMADO")return confirmedPage(row,events);
 if(row.status==="PAGO_CANCELADO")return securePage("Pago TEST cancelado",'<p>PayPhone confirmó la cancelación. Puedes volver a tu carrito ahora.</p>'+newTestForm+'<details><summary>Ver detalle de mi compra</summary>'+common+'</details>');
 if(row.status==="PAGO_NO_INICIADO")return securePage("Pago no iniciado",'<p>No se abrió PayPhone. Tu carrito sigue guardado y puedes intentarlo de nuevo.</p>'+newTestForm+'<details><summary>Ver detalle de mi compra</summary>'+common+'</details>');
 return pendingPage(row,common,state);
}
async function createRequest(db,row,f,catalog,settings){
 if(f.get("test")!=="yes")throw Error("Confirma TEST");
 const items=[];for(const [key,val] of f.entries()){if(!key.startsWith("q_"))continue;if(!/^q_\d{1,3}-\d{1,3}$/.test(key)||typeof val!=="string"||!/^(0|[1-9]\d?)$/.test(val))throw Error("Cantidad inválida");if(+val)items.push([key.slice(2),+val]);}
 const lines=items.map(([id,qty])=>{const [i,j]=id.split("-").map(Number),p=catalog[i],v=p?.items?.[j];if(!itemSellable(v,id)||!itemQtyAllowed(v,qty))throw Error("Variante sin confirmar");const cents=Math.round(Number(v.price)*100);return {sku:id,model:p.name,variant:v.name,qty,unit_cents:cents,line_cents:cents*qty};});
 const subtotal=lines.reduce((n,x)=>n+x.line_cents,0);
 calculateCart(catalog,{mode:"retiro",purchaseType:"piezas",items,total:subtotal,revision:settings.revision},settings);
 const city=f.get("city"),service=f.get("service");if(!["retiro","cuenca","quito","guayaquil","otro"].includes(city)||!["puerta","interior","armado"].includes(service))throw Error("Entrega inválida");
 validateFixtureInputs(f,f.get("profile"));
 const d={mode:city==="retiro"?"retiro":"envio",city,service:city==="retiro"?"puerta":service,special:city!=="retiro"&&f.get("special")==="yes",...fixtureDelivery(f.get("profile"),city,f.get("address")),policy:policySnapshot(await readPolicy(db))};
 const rule=city==="otro"?{available:false}:configuredDelivery(d,settings);
 let status="SOLICITADO",shipping=null,services=null,total=null,base=null,tax=null;
 if(rule.available){shipping=rule.cents;services=rule.services;total=subtotal+shipping+services;if(!Number.isSafeInteger(total)||total>1000000)throw Error("Total fuera de límite");({base,tax}=taxSplit(total,settings));status="COTIZADO";}
 const r=await db.prepare("UPDATE "+table+" SET status=?,lines_json=?,delivery_json=?,merchandise_cents=?,shipping_cents=?,services_cents=?,total_cents=?,base_cents=?,tax_cents=?,terms=?,production_days=?,transit_days=?,config_revision=?,updated_at=? WHERE id=? AND status='INVITADO' AND expires_at>?").bind(status,JSON.stringify(lines),JSON.stringify(d),subtotal,shipping,services,total,base,tax,settings.terms,settings.production,settings.transit,settings.revision,iso(),row.id,now()).run();
 if(r.meta?.changes!==1)throw Error("Solicitud ya procesada");
}
async function approve(db,row,f,catalog,settings){
 if(!row||row.status!=="SOLICITADO"||row.expires_at<=now()||f.get("test")!=="yes")throw Error("Solicitud no disponible");
 const d=JSON.parse(row.delivery_json);
 if(d.destination&&(settings.revision!==row.config_revision||d.policy?.revision!==(await readPolicy(db)).revision))throw Error("Condiciones actualizadas");
 const lines=JSON.parse(row.lines_json);
 calculateCart(catalog,{mode:"retiro",purchaseType:"piezas",items:lines.map(x=>[x.sku,x.qty]),total:row.merchandise_cents,revision:settings.revision},settings);
 // Reject changed individual item prices even if sum happens to match.
 for(const x of lines){const [i,j]=x.sku.split("-").map(Number),p=catalog[i],v=p.items[j];if(Math.round(Number(v.price)*100)!==x.unit_cents||p.name!==x.model||v.name!==x.variant)throw Error("Catálogo cambió");}
 const shipping=money(f.get("shipping")),services=money(f.get("services"));if(settings.freeShipping&&shipping!==0)throw Error("La compra online tiene envío gratis");const total=row.merchandise_cents+shipping+services;
 if(total>1000000)throw Error("Importe fuera de límite");
 const rule=configuredDelivery(d,settings);
 if(rule.available&&(shipping!==rule.cents||services!==rule.services))throw Error("Usa la tarifa configurada");
 const {base,tax}=taxSplit(total,settings);
 const r=await db.prepare("UPDATE "+table+" SET status='COTIZADO',shipping_cents=?,services_cents=?,total_cents=?,base_cents=?,tax_cents=?,terms=?,production_days=?,transit_days=?,config_revision=?,updated_at=? WHERE id=? AND status='SOLICITADO' AND expires_at>?").bind(shipping,services,total,base,tax,settings.terms,settings.production,settings.transit,settings.revision,iso(),row.id,now()).run();
 if(r.meta?.changes!==1)throw Error("Solicitud ya procesada");
}
async function adminGuest(req,env,getCatalog,fetcher){
 if(!await isAdmin(req,env))return securePage("Acceso reservado","<p>Solo administradores.</p>",401);
 if(req.method==="POST"){
  if(req.headers.get("Origin")!==ORIGIN||Number(req.headers.get("Content-Length")||0)>8000)return securePage("Solicitud no autorizada","",403);
  try{
   const f=await req.formData(),action=f.get("action");
   if(action==="invite"&&f.get("test")==="yes"){
    await init(env.DB);const code=token(),id="INV-"+crypto.randomUUID().toUpperCase();
    await env.DB.prepare("INSERT INTO "+table+" (id,token_hash,expires_at,status,created_at,updated_at) VALUES (?,?,?,'INVITADO',?,?)").bind(id,await hash(code),now()+TTL,iso(),iso()).run();
    const link=ORIGIN+ENTRY+"#"+code;
    return securePage("Invitación TEST creada",'<p>Enlace privado válido por 24 horas para comprar. Después de un pago confirmado, puedes consultar el seguimiento durante 30 días desde la invitación. Compártelo solo con la persona que probará la compra. No concede acceso al panel.</p><p style="overflow-wrap:anywhere"><a class="btn" href="'+link+'">Abrir como comprador invitado</a></p><label>Copiar enlace <textarea readonly rows="4" '+qStyles+'>'+esc(link)+'</textarea></label>'+adminBack);
   }
   if(action==="reconcile"){
    const row=await byID(env.DB,f.get("id"));
    if(!row||row.status!=="PAGO_SOLICITADO"||!row.provider_id||!testEnabled(env))throw Error("No hay confirmación disponible");
    const response=await verifyPayment(env,row,row.provider_id,fetcher);
    return redirect(ADMIN_GUEST+(response.status===303?"?verificado=1":"?pendiente=1"));
   }
   if(action==="track"){if(f.get("test")!=="yes")throw Error("Confirma TEST");await advanceTracking(env.DB,await byID(env.DB,f.get("id")),f.get("stage"),f.get("expected"));return redirect(ADMIN_GUEST+"?seguimiento=1");}
   if(action==="approve"){await approve(env.DB,await byID(env.DB,f.get("id")),f,await getCatalog(),await readSettings(env.DB));return redirect(ADMIN_GUEST+"?aprobado=1");}
   if(action==="revoke"&&f.get("test")==="yes"){const r=await env.DB.prepare("UPDATE "+table+" SET status='REVOCADO',updated_at=? WHERE id=? AND status IN ('INVITADO','SOLICITADO','COTIZADO')").bind(iso(),f.get("id")).run();if(r.meta?.changes!==1)throw Error("No puedes revocar un pago iniciado");return redirect(ADMIN_GUEST+"?revocado=1");}
   throw Error("Acción inválida");
  }catch{return securePage("No se guardó la acción",'<p>Verifica la invitación, el estado y los importes. No se inició ningún pago.</p>'+adminBack,400);}
 }
 if(req.method!=="GET")return securePage("Método no permitido","",405);
 try{
  let rows=[];try{rows=(await env.DB.prepare("SELECT * FROM "+table+" ORDER BY created_at DESC LIMIT 50").all()).results||[];}catch(e){if(!/no such table/i.test(String(e)))throw e;}
  const tracking=await readRecentTracking(env.DB),settings=await readSettings(env.DB);const u=new URL(req.url),notice=u.searchParams.has("seguimiento")?'<p style="color:#176448">Seguimiento TEST actualizado.</p>':u.searchParams.has("aprobado")?'<p style="color:#176448">Cotización aprobada. El invitado puede verla al actualizar su enlace.</p>':u.searchParams.has("revocado")?'<p>Invitación revocada.</p>':"";
  const pending=rows.filter(r=>r.status==="PAGO_SOLICITADO");
  const alert=(u.searchParams.has("verificado")?"<p>Resultado de PayPhone verificado.</p>":u.searchParams.has("pendiente")?"<p>La operación sigue pendiente. Espera 30 segundos antes de otra consulta.</p>":"")+
   (pending.length?'<p role="alert" style="padding:12px;background:#fff1d7">Pagos por verificar en esta lista: '+pending.length+'. Sin identificador de PayPhone: '+pending.filter(r=>!r.provider_id).length+'. Contrasta las referencias en el panel del proveedor. No despaches pedidos pendientes.</p>':"");
  const items=rows.map(r=>{const exp=r.expires_at<=now(),revocable=!exp&&["INVITADO","SOLICITADO","COTIZADO"].includes(r.status);return '<article style="border-top:1px solid #d9d1c5;padding:16px 0"><small>'+esc(r.id)+'</small><p><strong>'+esc(r.status==="PAGO_SOLICITADO"?(r.interrupted_at?"SALIDA DE PAYPHONE · NO CONFIRMADO":"PAGO SOLICITADO · CONFIRMACIÓN PENDIENTE"):r.status.replaceAll("_"," "))+'</strong>'+(exp?" · Vencida":"")+'</p>'+(r.lines_json?summary(r)+contactDetails(r):"")+(r.total_cents!==null?totals(r):r.merchandise_cents?'<p>Muebles: '+fmt(r.merchandise_cents)+'</p>':"")+(r.status==="SOLICITADO"&&!exp?'<form method="post" action="'+ADMIN_GUEST+'"><input type="hidden" name="action" value="approve"><input type="hidden" name="id" value="'+esc(r.id)+'"><label>Flete USD <input name="shipping" type="number" required min="0" max="9999.99" step=".01" '+qStyles+(settings.freeShipping?' value="0" readonly':'')+'></label><label>Servicios USD <input name="services" type="number" required min="0" max="9999.99" step=".01" value="0" '+qStyles+'></label><label><input type="checkbox" name="test" value="yes" required> Apruebo el importe TEST.</label><button>Aprobar cotización</button></form>':"")+(r.payment_reference?'<p>Referencia: '+esc(r.payment_reference)+(r.provider_id?' · Transacción: '+esc(r.provider_id):'')+'</p>':"")+trackingView(r,tracking[r.id]||[],true)+(r.provider_id&&r.status==="PAGO_SOLICITADO"?confirmForm(r.id):"")+(revocable?'<form method="post" action="'+ADMIN_GUEST+'"><input type="hidden" name="action" value="revoke"><input type="hidden" name="id" value="'+esc(r.id)+'"><input type="hidden" name="test" value="yes"><button>Revocar invitación</button></form>':"")+'</article>';}).join("");
  return securePage("Compras de invitado TEST",'<p>Flujo aislado de los pedidos reales. Las compras de prueba crean su sesión automáticamente desde el checkout (máximo 10 nuevas en 24 horas). Los enlaces privados anteriores siguen disponibles. Si el comprador usa una invitación anterior, usa el carrito de la tienda; si la entrega requiere cotización, la apruebas aquí. No se revelan códigos ya emitidos.</p>'+notice+alert+'<form method="post" action="'+ADMIN_GUEST+'"><input type="hidden" name="action" value="invite"><label><input type="checkbox" name="test" value="yes" required> PayPhone sigue en ambiente TEST.</label><button>Crear enlace de prueba</button></form><h2>Solicitudes recientes ('+rows.length+')</h2>'+items+'<p><a href="/admin/">Volver al panel</a> · <a href="/api/admin/pedidos-prueba">Pedidos TEST anteriores</a></p>');
 }catch{return securePage("Invitaciones no disponibles",adminBack,503);}
}
async function guestPay(req,env,row,f,fetcher){
 if(!testEnabled(env)||row.status!=="COTIZADO"||f.get("test")!=="yes"||f.has("total")||!env.PAYPHONE_TOKEN||!env.PAYPHONE_STORE_ID)return fail("Pago no iniciado","La cotización no está disponible o ya se procesó.",409);
 const tx="GUEST"+crypto.randomUUID().replace(/-/g,"").slice(0,24);
 const r=await env.DB.prepare("UPDATE "+table+" SET status='PAGO_SOLICITADO',payment_reference=?,updated_at=? WHERE id=? AND status='COTIZADO' AND payment_reference IS NULL AND expires_at>?").bind(tx,iso(),row.id,now()).run();
 if(r.meta?.changes!==1)return fail("Pago ya solicitado","Consulta tu compra. No repitas el pago.",409);
 try{
  const cancelProof=await mac(env.PAYPHONE_TOKEN,"sm-guest-cancel-v1."+tx);
  const p=await prepareTest(apiEnv(env),{id:tx,total:row.total_cents,base:row.tax_cents===0?0:row.base_cents,tax:row.tax_cents,exempt:row.tax_cents===0?row.total_cents:0,cancelProof},fetcher);
  const url=p.card||p.phone;
  // A missing resume cookie must never make a successful Prepare look like a failure.
  const cookie=await resumeCookie(env,{...row,payment_reference:tx},url).catch(()=>"");
  return redirect(url,{"Referrer-Policy":"origin",...(cookie?{"Set-Cookie":cookie}:{})});
 }catch{await env.DB.prepare("UPDATE "+table+" SET status='PAGO_NO_INICIADO',updated_at=? WHERE id=? AND payment_reference=? AND status='PAGO_SOLICITADO'").bind(iso(),row.id,tx).run().catch(()=>{});return fail("Pago no iniciado","No se pudo abrir PayPhone TEST. Consulta a Supermuebles.",502);}
}
async function guestReturn(req,env,row,fetcher){
 if(req.method!=="GET")return fail("Método no permitido","No se confirmó ningún pago.",405);
 const u=new URL(req.url),tx=u.searchParams.get("clientTransactionId")||"",id=u.searchParams.get("id")||"";
 if(!row||!row.payment_reference||!testEnabled(env))return fail("Pago no confirmado","No existe una compra de prueba válida en este navegador.");
 if(u.searchParams.get("guestCancel")==="1"&&(!id||id==="0")){
  const ref=u.searchParams.get("ref")||"",proof=u.searchParams.get("proof")||"";
  if(ref!==row.payment_reference||(tx&&tx!==ref)||!eq(proof,await mac(env.PAYPHONE_TOKEN,"sm-guest-cancel-v1."+ref)))return fail("Pago no confirmado","La referencia no coincide.");
  await env.DB.prepare("UPDATE "+table+" SET interrupted_at=? WHERE id=? AND status='PAGO_SOLICITADO' AND payment_reference=? AND provider_id IS NULL AND interrupted_at IS NULL").bind(iso(),row.id,ref).run();return redirect(GUEST);
 }
 if(tx!==row.payment_reference||!/^\d{1,15}$/.test(id)||Number(id)<=0||u.searchParams.getAll("id").length!==1||u.searchParams.getAll("clientTransactionId").length!==1)return fail("Pago no confirmado","La referencia no coincide.");
 const provider=Number(id);
 if(["PAGO_CONFIRMADO","PAGO_CANCELADO"].includes(row.status)&&row.provider_id===provider)return redirect(GUEST);
 return verifyPayment(env,row,provider,fetcher);
}
// A failed confirmation is never a new payment. Serialize the initial callback
// and later checks by reference, provider ID and a 30 s lease (2 x 10 s timeout).
async function verifyPayment(env,row,provider,fetcher){
 const tx=row.payment_reference;
 if(!testEnabled(env)||!tx||row.status!=="PAGO_SOLICITADO"||!Number.isSafeInteger(provider)||provider<=0||
    (row.provider_id!==null&&row.provider_id!==provider))return fail("Pago no confirmado","No hay una operación verificable.",409);
 const stamp=iso(),cutoff=new Date(Date.now()-confirmDelay).toISOString();
 const lock=await env.DB.prepare("UPDATE "+table+" SET provider_id=?,updated_at=? WHERE id=? AND payment_reference=? AND status='PAGO_SOLICITADO' AND (provider_id IS NULL OR (provider_id=? AND updated_at<=?))").bind(provider,stamp,row.id,tx,provider,cutoff).run();
 if(lock.meta?.changes!==1)return fail("Confirmación pendiente","La verificación está en curso. Vuelve a tu compra para ver cuánto falta. No repitas el pago.",409);
 try{
  const verify=()=>confirmTest(apiEnv(env),{id:tx,total:row.total_cents},{id:provider,clientTxId:tx},fetcher);
  // One automatic retry for a transport failure only. Never retry Prepare.
  let out;
  try{out=await verify()}catch(e){if(e?.code!=="PAYPHONE_NETWORK")throw e;out=await verify()}
  const status=out.status==="approved"?"PAGO_CONFIRMADO":"PAGO_CANCELADO";
  const r=await env.DB.prepare("UPDATE "+table+" SET status=?,updated_at=? WHERE id=? AND payment_reference=? AND provider_id=? AND status='PAGO_SOLICITADO' AND updated_at=?").bind(status,iso(),row.id,tx,provider,stamp).run();
  if(r.meta?.changes!==1)throw Error("Registro pendiente");
  return redirect(GUEST);
 }catch{return fail("Confirmación pendiente","Aún no recibimos el resultado. Vuelve a tu compra para consultar el estado. No repitas el pago.",502);}
}
// Integración TEST: conserva el carrito y revalida la misma cotización antes de iniciar PayPhone.
function integratedReply(body,status=200,cookie){
 const h={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin"};
 if(cookie)h["Set-Cookie"]=cookie;
 return new Response(JSON.stringify(body),{status,headers:h});
}
const AUTO_LIMIT=10,attemptOK=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
async function autoSession(db,code){
 // SQLite's single atomic INSERT enforces the global rolling limit across concurrent requests.
 await init(db);
 const created=iso(),cutoff=new Date(Date.now()-TTL*1000).toISOString(),id="AUTO-TEST-"+crypto.randomUUID().toUpperCase();
 await db.prepare("INSERT INTO "+table+" (id,token_hash,expires_at,status,created_at,updated_at) SELECT ?,?,?,'INVITADO',?,? WHERE (SELECT count(*) FROM "+table+" WHERE id LIKE 'AUTO-TEST-%' AND created_at>=?)<? ON CONFLICT(token_hash) DO NOTHING").bind(id,await hash(code),now()+TTL,created,created,cutoff,AUTO_LIMIT).run();
 return await byToken(db,code);
}
const sessionCookie=(code,row)=>COOKIE+"="+code+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+Math.max(0,row.expires_at+(row.status==="PAGO_CONFIRMADO"?2505600:0)-now());
async function integratedCheckout(req,env,getCatalog,fetcher,requestQuote){

 const response=(error,status)=>integratedReply({error},status);
 if(req.method!=="POST")return response("Método no permitido.",405);
 if(req.headers.get("Origin")!==ORIGIN||!req.headers.get("Content-Type")?.includes("application/json"))return response("Solicitud no autorizada.",403);
 if(Number(req.headers.get("Content-Length")||0)>8000)return response("Solicitud demasiado grande.",413);
 if(env.LIMITE_PEDIDOS&&!(await env.LIMITE_PEDIDOS.limit({key:"guest-test:"+(req.headers.get("CF-Connecting-IP")||"local")})).success)return response("Espera un momento y vuelve a consultar.",429);
 let cookie;
 try{
  const raw=await req.text();if(raw.length>8000)return response("Solicitud demasiado grande.",413);
  const input=JSON.parse(raw);
  if(!input||typeof input!=="object"||Array.isArray(input)||("code" in input&&(typeof input.code!=="string"||input.code.length>64))||("attempt" in input&&!attemptOK(input.attempt))||!input.cart||Object.keys(input).some(k=>!["code","attempt","cart"].includes(k)))return response("Datos de prueba inválidos.",400);
  if(!testEnabled(env))return response("PayPhone TEST no está disponible. Consulta a Supermuebles.",503);
  // Old invitations keep working. New buyers use an automatic, opaque TEST session.
  let code=input.code||guestCookie(req),row=await byToken(env.DB,code),sameAttempt=false;
  if(input.code&&!row)return response("La invitación anterior ya no es válida.",401);
  if(!input.code&&attemptOK(input.attempt)){
   const autoCode=await mac(env.PAYPHONE_TOKEN,"sm-auto-test-v1."+input.attempt),attempted=await byToken(env.DB,autoCode);
   // When an old unpaid quotation is left in the cookie, a newly reviewed cart
   // starts a separate TEST attempt. Replays of the same attempt always resume.
   if(attempted){code=autoCode;row=attempted;sameAttempt=true;}
   else if(!row||unusedQuote(row)){code=autoCode;row=null;}
  }else if(!row)return response("Actualiza el checkout para iniciar la prueba sin invitación.",400);

  if(row){
   cookie=sessionCookie(code,row);
   if(row.status!=="INVITADO")return integratedReply({next:GUEST,resumed:true,...(sameAttempt?{orderId:row.id}:{})},200,cookie);
  }
  const payload=input.cart;
  if(payload.action!==(requestQuote?"request":"simulate")||payload.consent!==true||typeof payload.quote!=="string"||!validToken(payload.quote))return response("Revisa y acepta el importe de la prueba.",400);
  const [catalog,settings,policy]=await Promise.all([getCatalog(),readSettings(env.DB),readPolicy(env.DB)]);
  // Mismo cálculo que el checkout público. La configuración privada también debe autorizar el envío gratis.
  const q=await demoQuote(catalog,{...settings,freeShipping:true},policy,payload);
  if(q.available===requestQuote||(!requestQuote&&q.total===null)||q.quote!==payload.quote)return response("El total o las condiciones cambiaron. Vuelve a revisar tu pedido.",409);
  const d={mode:q.mode,city:payload.city,destination:q.city,custom:q.custom,access:q.access,accessLabel:q.accessLabel,service:q.mode==="retiro"?"puerta":payload.service,special:q.mode==="envio"&&payload.access!=="planta",...q.fixture,policy:policySnapshot(policy)};
  const rule=configuredDelivery(d,settings);
  if(!requestQuote&&(!rule.available||rule.cents!==q.shipping||rule.services!==q.extras))return response("La configuración privada de entrega no coincide con el importe mostrado. Consulta a Supermuebles; no se inició ningún pago.",409);
  if(!row){
   row=await autoSession(env.DB,code);
   if(!row)return response("Se alcanzó el límite de 10 pruebas automáticas en 24 horas. Conservamos tu carrito. Vuelve más tarde.",429);
   cookie=sessionCookie(code,row);
   if(row.status!=="INVITADO")return integratedReply({next:GUEST,resumed:true},200,cookie);
  }
  const lines=q.lines.map(x=>({sku:x.sku,model:x.model,variant:x.variant,qty:x.qty,unit_cents:x.unit,line_cents:x.line}));
  if(requestQuote){
   // Same private TEST session, no payment reference or client-supplied prices.
   const saved=await env.DB.prepare("UPDATE "+table+" SET status='SOLICITADO',lines_json=?,delivery_json=?,merchandise_cents=?,config_revision=?,updated_at=? WHERE id=? AND status='INVITADO' AND expires_at>?")
    .bind(JSON.stringify(lines),JSON.stringify(d),q.merchandise,settings.revision,iso(),row.id,now()).run();
   return integratedReply({next:GUEST,resumed:saved.meta?.changes!==1,orderId:row.id},200,cookie);
  }
  const r=await env.DB.prepare("UPDATE "+table+" SET status='COTIZADO',lines_json=?,delivery_json=?,merchandise_cents=?,shipping_cents=?,services_cents=?,total_cents=?,base_cents=?,tax_cents=?,terms=?,production_days=?,transit_days=?,config_revision=?,updated_at=? WHERE id=? AND status='INVITADO' AND expires_at>?").bind(JSON.stringify(lines),JSON.stringify(d),q.merchandise,q.shipping,q.extras,q.total,q.tax.base,q.tax.tax,settings.terms,settings.production,settings.transit,settings.revision,iso(),row.id,now()).run();
  if(r.meta?.changes!==1)return integratedReply({next:GUEST,resumed:true},200,cookie);
  const locked=await byID(env.DB,row.id);
  const f=new URLSearchParams({test:"yes"});
  const payment=await guestPay(req,env,locked,f,fetcher);
  if(payment.status===303){
   const reply=integratedReply({next:payment.headers.get("Location"),resumed:false,orderId:row.id},200,cookie);
   const resume=payment.headers.get("Set-Cookie");
   if(resume)reply.headers.append("Set-Cookie",resume);
   return reply;
  }
  return integratedReply({error:"No se pudo iniciar PayPhone TEST. Consulta el estado de la compra antes de intentar de nuevo.",next:GUEST},payment.status,cookie);
 }catch{return integratedReply({error:"No pudimos validar la compra. Consulta el estado de la prueba antes de repetir el pago."},400,cookie);}
}
export async function guestCheckout(req,env,getCatalog,fetcher=fetch){
 const u=new URL(req.url),path=u.pathname.replace(/\/$/,""),isReturn=path===RETURN&&(u.searchParams.get("clientTransactionId")?.startsWith("GUEST")||u.searchParams.has("guestCancel"));
 if(u.hostname!==HOST||![GUEST,ENTRY,ADMIN_GUEST,INTEGRATED,QUOTE_REQUEST].includes(path)&&!isReturn)return null;
 if(path===INTEGRATED||path===QUOTE_REQUEST)return integratedCheckout(req,env,getCatalog,fetcher,path===QUOTE_REQUEST);
 if(path===ADMIN_GUEST)return adminGuest(req,env,getCatalog,fetcher);
 if(path===ENTRY)return req.method==="GET"?await entryPage():fail("Método no permitido","",405);
 try{
  let row=await byToken(env.DB,guestCookie(req));
  if(isReturn)return await guestReturn(req,env,row,fetcher);
  if(req.method==="GET"&&u.searchParams.has("comprobante"))return await downloadReceipt(env,row,u.searchParams.get("comprobante"));
  if(req.method==="GET"&&u.searchParams.get("estado")==="1")return integratedReply(await paymentState(req,env,row));
  if(req.method==="GET")return row?viewGuest(row,row.status==="INVITADO"?await getCatalog():null,row.status==="PAGO_CONFIRMADO"?await readTracking(env.DB,row.id):[],row.status==="INVITADO"?await readSettings(env.DB):undefined,await paymentState(req,env,row)):securePage("Consulta de compra TEST",'<p>Todavía no tienes una compra de prueba en este navegador. Puedes iniciar el checkout sin crear una cuenta ni introducir códigos.</p><p><a class="btn" href="'+DEMO+'">Ir al checkout</a></p><p><a href="'+ENTRY+'">Tengo una invitación anterior</a></p>');
  if(req.method!=="POST")return fail("Método no permitido","No se inició ningún pago.",405);
  if(req.headers.get("Origin")!==ORIGIN||Number(req.headers.get("Content-Length")||0)>8000)return fail("Solicitud no autorizada","No se inició ningún pago.",403);
  if(env.LIMITE_PEDIDOS&&!(await env.LIMITE_PEDIDOS.limit({key:"guest-test:"+(req.headers.get("CF-Connecting-IP")||"local")})).success)return fail("Espera un momento","Demasiadas solicitudes.",429);
  const f=await req.formData(),action=f.get("action");
  if(action==="enter"){const code=f.get("token");row=await byToken(env.DB,code);if(!row)return fail("Invitación inválida","El enlace expiró o fue revocado.",401);return redirect(row.status==="INVITADO"?DEMO+"?invitado=1":GUEST,{"Set-Cookie":sessionCookie(code,row)});}
  if(!row)return fail("Invitación requerida","Abre tu enlace privado de prueba.",401);
  if(action==="request"){if(row.status!=="INVITADO")return redirect(GUEST);await createRequest(env.DB,row,f,await getCatalog(),await readSettings(env.DB));return redirect(GUEST);}
  if(action==="resume"){
   const target=await resumeTarget(req,env,row);
   if(!target||f.get("reference")!==row.payment_reference)return fail("Enlace no disponible","Consulta el estado de la compra. No se inició otro pago.",409);
   return redirect(target.url,{"Referrer-Policy":"origin"});
  }
  if(action==="reconcile")return verifyPayment(env,row,row.provider_id,fetcher);
  if(action==="new-test"){
   if(env.COMMERCE_MODE==="PRODUCTION"||env.PAYPHONE_MODE==="PRODUCTION"||env.PAYPHONE_MODE==="LIVE")return fail("Prueba no disponible","No se inició ningún pago.",403);
   if(!["PAGO_CONFIRMADO","PAGO_CANCELADO","PAGO_NO_INICIADO","SOLICITADO"].includes(row.status)&&!unusedQuote(row)&&!(expiredAuto(row)&&f.get("no_payment")==="yes"))return fail("Compra pendiente","Consulta el estado de la compra. No repitas el pago.",409);
   if(row.status==="SOLICITADO"){
    const revoked=await env.DB.prepare("UPDATE "+table+" SET status='REVOCADO',updated_at=? WHERE id=? AND status='SOLICITADO' AND payment_reference IS NULL").bind(iso(),row.id).run();
    if(revoked.meta.changes!==1)return fail("Solicitud actualizada","Revisa el importe antes de continuar.",409);
   }
   return redirect(DEMO+"?nuevo=1&paso=entrega",{"Set-Cookie":COOKIE+"=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0"});
  }
  if(action==="pay"){
    const data=JSON.parse(row.delivery_json||"{}");
    if(data.destination){
     const settings=await readSettings(env.DB),policy=await readPolicy(env.DB);
     if(settings.revision!==row.config_revision||JSON.stringify(data.policy)!==JSON.stringify(policySnapshot(policy)))
      return fail("Condiciones actualizadas","Vuelve a revisar los datos de la cotización antes de continuar.",409);
     const catalog=await getCatalog(),lines=JSON.parse(row.lines_json);
     calculateCart(catalog,{mode:"retiro",purchaseType:"piezas",items:lines.map(x=>[x.sku,x.qty]),total:row.merchandise_cents,revision:settings.revision},settings);
     for(const x of lines){
      const [i,j]=x.sku.split("-").map(Number),p=catalog[i],v=p.items[j];
      if(Math.round(v.price*100)!==x.unit_cents||p.name!==x.model||v.name!==x.variant)throw Error("Catálogo actualizado");
     }
    }
    return await guestPay(req,env,row,f,fetcher);
   }
  return fail("Solicitud inválida","No se inició ningún pago.");
 }catch{return fail("No se pudo completar la solicitud","Revisa la selección o consulta a Supermuebles. No repitas un pago iniciado.",400);}
}
