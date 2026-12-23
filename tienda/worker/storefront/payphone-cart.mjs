import {itemSellable,itemQtyAllowed} from "./payphone-catalog.mjs";
import {DEFAULT,configuredDelivery,checkConfiguredQuote,taxSplit,readSettings} from "./payphone-settings.mjs";
import {registerTestOrder,claimTestPayment,markTestFailure,readTestPayment,beginTestConfirmation,finishTestPayment,noteTestInterruption,readApprovedQuote,ORDERS} from "./payphone-test-orders.mjs";
import {prepareTest,confirmTest} from "./payphone.mjs";
import {isAdmin,mac,eq,page} from "./payphone-probe.mjs";
export const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev";
const ORIGIN="https://"+HOST,START="/api/admin/payphone-carrito",RETURN="/pago/resultado";
const CHECKOUT="/pedido/prueba-milton/checkout?modo=admin",COOKIE="sm_pp_cart",TTL=20*60;
const now=()=>Math.floor(Date.now()/1000),fmt=n=>"$"+(n/100).toFixed(2);
export function extractCatalog(html){
 const hit=html.match(/(?:^|\n)const catalog = (\[[^\n]+\]);\s*(?:\n|$)/);
 if(!hit)throw Error("Catálogo de prueba no disponible");
 const result=JSON.parse(hit[1]);
 if(!Array.isArray(result)||!result.length||result.length>100)throw Error("Catálogo de prueba inválido");
 return result;
}
export function calculateCart(catalog,payload,settings=DEFAULT){
 if(settings.revision!=="initial"&&payload?.revision!==settings.revision)throw Error("Actualiza el checkout: cambiaron las condiciones.");
 if(!payload||payload.mode!=="retiro"||payload.purchaseType!=="piezas")throw Error("PayPhone TEST está disponible para retiro en Turi. Envíos o juegos deben cotizarse.");
 if(!Array.isArray(payload.items)||!payload.items.length||payload.items.length>30)throw Error("Carrito vacío o inválido");
 const seen=new Set();let total=0;
 for(const row of payload.items){
  if(!Array.isArray(row)||row.length!==2||typeof row[0]!=="string"||!/^(?:0|[1-9]\d{0,2})-(?:0|[1-9]\d{0,2})$/.test(row[0])||!Number.isInteger(row[1])||row[1]<1||row[1]>99||seen.has(row[0]))throw Error("Variante o cantidad inválida");
  const [i,j]=row[0].split("-").map(Number),product=catalog[i],item=product?.items?.[j];
  if(!itemSellable(item,row[0])||!itemQtyAllowed(item,row[1]))throw Error("Una variante requiere confirmar su precio por unidad. Solicita cotización.");
  const cent=Math.round(Number(item.price)*100);
  if(!Number.isSafeInteger(cent)||cent<=0)throw Error("Precio no disponible");
  seen.add(row[0]);total+=cent*row[1];
 }
 if(!Number.isSafeInteger(total)||total<=0||total>1000000)throw Error("El total supera el límite de prueba");
 if(payload.total!==total)throw Error("El importe no coincide. Revisa el carrito.");
 return {total,...taxSplit(total,settings)};
}
export function calculateQuote(catalog,payload,settings=DEFAULT){
 if(!payload||payload.mode!=="envio"||!["cuenca","quito","guayaquil","otro"].includes(payload.city))throw Error("Destino de envío inválido");
 const cart=calculateCart(catalog,{...payload,mode:"retiro",total:payload.merchandise},settings);
 if(settings.freeShipping&&payload.shipping!==0)throw Error("Las compras en línea tienen envío gratis.");
 if(settings.revision!=="initial"||payload.revision!==undefined)checkConfiguredQuote(payload,settings);
 for(const v of [payload.shipping,payload.services])if(!Number.isSafeInteger(v)||v<0||v>1000000)throw Error("Importe de entrega inválido");
 const total=cart.total+payload.shipping+payload.services;
 if(!Number.isSafeInteger(total)||total>1000000||payload.total!==total)throw Error("El total de la cotización no coincide");
 return {mode:"envio",city:payload.city,merchandise:cart.total,shipping:payload.shipping,services:payload.services,total,...taxSplit(total,settings)};
}
const cookie=req=>(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1)||"";
async function sign(env,fields){const raw=fields.join(".");return raw+"."+await mac(env.PAYPHONE_TOKEN,"sm-cart-test-v1."+raw);}
async function verify(env,req){
 if(!env.PAYPHONE_TOKEN)return null;
 const f=cookie(req).split(".");if(f.length!==7)return null;
 const sig=f.pop(),[exp,tx,amount,phase,id,status]=f;
 if(!/^\d{1,12}$/.test(exp)||Number(exp)<now()||!/^CART[a-f0-9]{24}$/.test(tx)||!/^\d{1,7}$/.test(amount)||Number(amount)<=0||Number(amount)>1000000||!eq(sig,await mac(env.PAYPHONE_TOKEN,"sm-cart-test-v1."+f.join("."))))return null;
 return {exp,tx,amount:Number(amount),phase,id,status};
}
function setCookie(value){return COOKIE+"="+value+"; Path=/; Max-Age="+TTL+"; Secure; HttpOnly; SameSite=Lax";}
const link='<p><a class="btn" href="'+CHECKOUT+'">Volver al carrito</a></p>';
const failure=(title,body,status=400)=>page(title,'<p>'+body+'</p>'+link,status);
const escape=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const apiEnv=env=>({PAYPHONE_MODE:"TEST",PAYPHONE_TOKEN:env.PAYPHONE_TOKEN,PAYPHONE_STORE_ID:env.PAYPHONE_STORE_ID});
export async function cartTest(request,env,getCatalog,fetcher=fetch){
 const u=new URL(request.url),path=u.pathname.replace(/\/$/,""),tx=u.searchParams.get("clientTransactionId")||"";
 if(u.hostname!==HOST)return null;
 if(path!==START&&!(path===RETURN&&(tx.startsWith("CART")||u.searchParams.get("cancelCart")==="1")))return null;
 if(path===START){
  if(!await isAdmin(request,env))return page("Acceso reservado",'<p>La conexión TEST requiere un usuario del panel de Supermuebles.</p><a class="btn" href="/admin/">Entrar al panel</a>'+link,401);
  if(request.method!=="POST")return failure("Método no permitido","Vuelve al carrito y selecciona PayPhone TEST.",405);
  if(request.headers.get("Origin")!==ORIGIN||Number(request.headers.get("Content-Length")||0)>8000)return failure("Solicitud no autorizada","No se inició una transacción.",403);
  if(!env.PAYPHONE_TOKEN||!env.PAYPHONE_STORE_ID)return failure("Credenciales pendientes","Falta la configuración de prueba.",503);
  let form,payload,price,catalog,approvedQuote;
  try{
   form=await request.formData();
   if(form.get("test")!=="yes")throw Error("Confirma que PayPhone está en PRUEBA.");
   if(form.has("orderId")){
    if(form.has("cart"))throw Error("No se admite modificar una cotización registrada");
    approvedQuote=await readApprovedQuote(env.DB,form.get("orderId"));
    if(!approvedQuote||approvedQuote.status!=="REGISTRADO"||approvedQuote.payment_reference)throw Error("Cotización inexistente o con pago ya solicitado");
    price={total:approvedQuote.total_cents,base:approvedQuote.base_cents,tax:approvedQuote.tax_cents,exempt:0};
   }else{
    const raw=form.get("cart");if(typeof raw!=="string"||raw.length>6000)throw Error("Carrito inválido.");
    payload=JSON.parse(raw);catalog=await getCatalog();price=calculateCart(catalog,payload,await readSettings(env.DB));
   }
  }catch(e){const message=e instanceof SyntaxError?"Datos de carrito inválidos.":e.message;return failure("No se inició el pago",escape(message));}
  if(env.LIMITE_PEDIDOS&&!(await env.LIMITE_PEDIDOS.limit({key:"payphone-cart:"+(request.headers.get("CF-Connecting-IP")||"local")})).success)return failure("Espera un momento","Demasiados intentos de prueba.",429);
  if((await verify(env,request))?.phase==="pending")return failure("Prueba en curso","Ya existe un intento pendiente en este navegador. Regresa a PayPhone o espera su vencimiento antes de reintentar.",409);
  let order,id,claimed=false;
  try{
   order=approvedQuote||await registerTestOrder(env.DB,catalog,payload,price);
   id="CART"+crypto.randomUUID().replace(/-/g,"").slice(0,24);
   await claimTestPayment(env.DB,order,id);claimed=true;
   const cancelProof=await mac(env.PAYPHONE_TOKEN,"sm-cart-cancel-v1."+id);
   const result=await prepareTest(apiEnv(env),{...price,...(price.tax===0?{base:0,exempt:price.total}:{}),id,cancelProof},fetcher);
   const val=await sign(env,[String(now()+TTL),id,String(price.total),"pending","0","none"]);
   return new Response(null,{status:303,headers:{"Location":result.card||result.phone,"Set-Cookie":setCookie(val),"Cache-Control":"no-store","Referrer-Policy":"origin"}});
  }catch(e){if(claimed)await markTestFailure(env.DB,order.id,id).catch(()=>{});const safe=/^PayPhone rechazó la solicitud \(HTTP [1-5]\d{2}( · código \d{1,6})?\)$/.test(e?.message||"")?e.message:"No se pudo iniciar la conexión con PayPhone.";return failure("PayPhone no inició el pago",safe,502);}
 }
 if(request.method!=="GET")return failure("Método no permitido","No se confirmó ningún pago.",405);
 const state=await verify(env,request),id=u.searchParams.get("id")||"";
 if(u.searchParams.get("cancelCart")==="1"&&(!id||id==="0")){
  const ref=u.searchParams.get("ref")||"",proof=u.searchParams.get("proof")||"";
  if(!state||state.tx!==ref||(tx&&tx!==ref)||u.searchParams.getAll("id").length>1||u.searchParams.getAll("clientTransactionId").length>1||u.searchParams.getAll("ref").length!==1||u.searchParams.getAll("proof").length!==1||!eq(proof,await mac(env.PAYPHONE_TOKEN,"sm-cart-cancel-v1."+ref)))return failure("Pago no confirmado","No existe una salida de prueba válida en este navegador.");
  try{
   const row=await noteTestInterruption(env.DB,ref,state.amount);
   if(!row||row.total_cents!==state.amount)return failure("Pago no confirmado","La referencia no coincide con un pedido.");
   if(row.status==="PAGO_CONFIRMADO"||row.status==="PAGO_CANCELADO")return page("Pedido TEST ya verificado","<p>Este pedido ya tiene un resultado definitivo. No se modificó su estado.</p><p><a class=\"btn\" href=\""+ORDERS+"\">Ver pedidos TEST</a></p>"+link);
   const out=page("Saliste de PayPhone sin confirmar el pago","<p>Registramos la salida de la pasarela para el pedido <strong>"+escape(row.id)+"</strong>. No se ha marcado como pagado ni como cancelado por PayPhone, porque no recibimos una confirmación.</p><p>En modo TEST puedes iniciar otra prueba, manteniendo la anterior en el historial.</p><p><a class=\"btn\" href=\""+ORDERS+"\">Ver pedidos TEST</a></p><p><a href=\""+CHECKOUT+"&nuevaPrueba=1\">Iniciar otra prueba con el carrito</a></p>");
   out.headers.append("Set-Cookie",setCookie(await sign(env,[state.exp,state.tx,String(state.amount),"interrupted","0","none"])));
   return out;
  }catch{return failure("Salida sin confirmar","No se pudo registrar la salida. El pedido no se marcó como pagado.",502);}
 }
 if(!state||state.tx!==tx||!/^\d{1,15}$/.test(id)||Number(id)<=0||u.searchParams.getAll("id").length!==1||u.searchParams.getAll("clientTransactionId").length!==1)return failure("Pago no confirmado","No existe una prueba válida del carrito en este navegador.");
 const providerID=Number(id);
 const resultPage=(status,order)=>page(status==="approved"?"Pago de carrito TEST aprobado":"Pago de carrito TEST cancelado",'<p>'+(status==="approved"?"PayPhone verificó el importe del carrito de <strong>"+fmt(state.amount)+" USD</strong>, incluido el IVA.":"PayPhone confirmó la cancelación.")+'</p>'+(order?'<p><strong>Pedido '+escape(order.id)+'</strong> actualizado a '+(status==="approved"?"Pago confirmado":"Pago cancelado")+'.</p>':'<p>Prueba anterior, sin pedido TEST asociado.</p>')+'<p>No hubo cobro ni pedido real.</p><p><a class="btn" href="'+ORDERS+'">Ver pedidos TEST</a></p>'+link);
 const waitPage=()=>page("Confirmación pendiente","<p>No se pudo verificar y registrar de forma concluyente el resultado. No repitas el pago. Consulta el registro de pruebas antes de reintentar.</p><a class=\"btn\" href=\""+ORDERS+"\">Ver pedidos TEST</a>"+link,502);
 async function finishedResponse(status,row){
  const out=resultPage(status,row);
  out.headers.append("Set-Cookie",setCookie(await sign(env,[state.exp,state.tx,String(state.amount),"finished",id,status])));
  return out;
 }
 let row;
 try{row=await readTestPayment(env.DB,state.tx);}catch{return waitPage();}
 if(!row){
  if(state.phase==="finished"&&state.id===id&&["approved","cancelled"].includes(state.status))return resultPage(state.status,null);
  return failure("Pago no confirmado","No existe un pedido TEST vinculado a esta referencia.");
 }
 if(row.total_cents!==state.amount||(row.provider_transaction_id!==null&&row.provider_transaction_id!==providerID))return failure("Pago no confirmado","La referencia o el importe no coincide con el pedido.");
 const finalStatus=row.status==="PAGO_CONFIRMADO"?"approved":row.status==="PAGO_CANCELADO"?"cancelled":null;
 if(finalStatus){
  if(row.provider_transaction_id!==providerID)return failure("Pago no confirmado","La transacción no coincide.");
  return finishedResponse(finalStatus,row);
 }
 if(row.status!=="PAGO_SOLICITADO")return failure("Pago no confirmado","El pedido todavía no tiene un pago solicitado.");
 if(state.phase==="verified"&&state.id===id&&["approved","cancelled"].includes(state.status)){
  try{return await finishedResponse(state.status,await finishTestPayment(env.DB,state.tx,state.amount,providerID,state.status));}catch{return waitPage();}
 }
 if(!["pending","interrupted"].includes(state.phase))return failure("Pago no confirmado","La referencia no coincide.");
 try{
  if(!await beginTestConfirmation(env.DB,state.tx,state.amount,providerID))return waitPage();
 }catch{return waitPage();}
 let result;
 try{result=await confirmTest(apiEnv(env),{id:state.tx,total:state.amount},{id:providerID,clientTxId:tx},fetcher);}catch{return waitPage();}
 // A verified provider response may safely be persisted again, without a second Confirm.
 try{return await finishedResponse(result.status,await finishTestPayment(env.DB,state.tx,state.amount,providerID,result.status));}
 catch{
  const out=page("Pago verificado; registro pendiente","<p>PayPhone respondió, pero falta guardar el estado del pedido. No vuelvas a pagar. Recarga esta página para finalizar el registro.</p>"+link,502);
  out.headers.append("Set-Cookie",setCookie(await sign(env,[state.exp,state.tx,String(state.amount),"verified",id,result.status])));
  return out;
 }
}
export async function enhanceCheckout(html,settings=DEFAULT){
 const oldScript=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
 if(!oldScript)throw Error("Script de checkout no encontrado");
 let script=oldScript;
 const safe=JSON.stringify(settings).replace(/</g,"\\u003c");
 script="const SERVER_SETTINGS="+safe+";const configuredDelivery="+configuredDelivery.toString()+";\n"+script;
 script=script.replace("const draftDelivery=()=>SM_DELIVERY.quote({","const draftDelivery=()=>configuredDelivery({").replace('zones:[1,2,3].map(n=>({max:field("r"+n+"-max"),fee:field("r"+n+"-fee")}))\n});','zones:SERVER_SETTINGS.zones\n},SERVER_SETTINGS);');
 script=script.replace('$("rate-panel").hidden=!local;','$("rate-panel").hidden=true;');
 script=script.replace('const context=()=>JSON.stringify([cartKey(),readFields(deliveryIds)]);','const context=()=>JSON.stringify([cartKey(),readFields(deliveryIds),SERVER_SETTINGS.revision,entries(cart).map(x=>[x.id,x.cents,x.max,x.name])]);');
 script=script.replace('field("delivery-mode")==="retiro"?"0":"50"','field("delivery-mode")==="retiro"||SERVER_SETTINGS.freeShipping?"0":"50"');
 script=script.replace('"quote-production":"8","quote-transit":"3"','"quote-production":String(SERVER_SETTINGS.production),"quote-transit":String(SERVER_SETTINGS.transit)');
 script=script.replace('$("delivery-result").textContent=noCity?', '$("delivery-result").title=SERVER_SETTINGS.terms; $("delivery-result").textContent=noCity?');
 script=script.replace('d.label+" · "+money(d.cents):d.reason;', 'd.label+" · "+money(d.cents)+(SERVER_SETTINGS.terms? " · "+SERVER_SETTINGS.terms:""):d.reason;');
 
 const anchor='$("sim-amount").textContent=d.available?"Total de la simulación: "+money(subtotal+d.cents+services):"Sin total aprobado.";';
 if(!script.includes(anchor))throw Error("Interfaz del checkout cambió");
 script=script.replace(anchor,anchor+[
  '',
  'const ppEligible=Boolean(d.available&&!quotePath&&field("delivery-mode")==="retiro"&&field("purchase-type")==="piezas"&&order&&!entries(order).some(i=>i.unconfirmed));',
  '$("pp-form").hidden=!ppEligible;',
  'const quoteEligible=Boolean(d.available&&field("delivery-mode")==="envio"&&field("purchase-type")==="piezas"&&order&&!entries(order).some(i=>i.unconfirmed)&&subtotal===provisional);',
  '$("pp-quote-form").hidden=!quoteEligible;',
  '$("approve").hidden=ppEligible||quoteEligible;', 
  '$("pp-note").textContent=ppEligible?"Conexión de prueba con PayPhone; solo para administradores. Verifica que el formulario indique TEST.":quoteEligible?"El administrador debe registrar y aprobar los importes de envío TEST antes de pagar. Los valores son ejemplos, no tarifas reales.":"La selección requiere una cotización de producto o variante. No se cobra.";',
  'let ppKey=readLocal("supermuebles:prueba-milton:order-key:v1");',
  'if(ppEligible&&ppKey?.context!==context()){ppKey={context:context(),key:crypto.randomUUID()};writeLocal("supermuebles:prueba-milton:order-key:v1",ppKey);}',
  '$("pp-cart").value=ppEligible?JSON.stringify({items:[...order],mode:"retiro",purchaseType:"piezas",revision:SERVER_SETTINGS.revision,total:subtotal,orderKey:ppKey?.key}):"";',
  'let qKey=readLocal("supermuebles:prueba-milton:quote-key:v1");const qContext=context()+JSON.stringify([subtotal,d.cents,services]);',
  'if(quoteEligible&&qKey?.context!==qContext){qKey={context:qContext,key:crypto.randomUUID()};writeLocal("supermuebles:prueba-milton:quote-key:v1",qKey);}',
  '$("pp-quote-cart").value=quoteEligible?JSON.stringify({items:[...order],mode:"envio",purchaseType:"piezas",city:field("delivery-city"),revision:SERVER_SETTINGS.revision,delivery:{custom:customCart(),service:field("delivery-service"),special:$("special-delivery").checked||field("access")!=="planta",lat:field("local-lat"),lon:field("local-lon")},merchandise:subtotal,shipping:d.cents,services,total:subtotal+d.cents+services,orderKey:qKey?.key}):"";'

 ].join("\n"));
 script=script.replace('restoreFields(deliveryIds,readLocal(checkoutStorage));\n syncCheckout(false);','restoreFields(deliveryIds,readLocal(checkoutStorage));\n if(new URL(location.href).searchParams.get("nuevaPrueba")==="1"){writeLocal(resultStorage,null);writeLocal("supermuebles:prueba-milton:order-key:v1",null);writeLocal("supermuebles:prueba-milton:quote-key:v1",null);history.replaceState(null,"",location.pathname);}syncCheckout(false);');
 const eventAnchor='$("approve").addEventListener("click",()=>{';
 if(!script.includes(eventAnchor))throw Error("Control de pago no encontrado");
 script=script.replace('writeLocal(resultStorage,null);clearOrder();go("catalogo");','writeLocal(resultStorage,null);writeLocal("supermuebles:prueba-milton:order-key:v1",null);writeLocal("supermuebles:prueba-milton:quote-key:v1",null);clearOrder();go("catalogo");');
 script=script.replace(eventAnchor,'$("pp-form").addEventListener("submit",event=>{if(refreshCart()||!order||$("pp-form").hidden){event.preventDefault();say("Revisa el carrito actualizado antes de pagar.");return;}if(!$("pp-test").checked){event.preventDefault();return;}$("pp-submit").disabled=true;});$("pp-quote-form").addEventListener("submit",event=>{if(refreshCart()||!order||$("pp-quote-form").hidden||!$("pp-quote-test").checked){event.preventDefault();return;}$("pp-quote-submit").disabled=true;});\n'+eventAnchor);
 const originalDialog='<p class="muted">Importe de prueba. No se pide tarjeta ni se realiza ningún cargo.</p><div class="actions"><button id="approve" class="primary">Simular pago</button><button id="cancel" class="plain">Volver sin pagar</button></div>';
 if(!html.includes(originalDialog))throw Error("Diálogo de pago cambió");
 const newDialog='<p id="pp-note" class="muted">Importe de prueba. No se realiza ningún cargo real.</p><form id="pp-form" method="post" action="'+START+'" hidden><input id="pp-cart" type="hidden" name="cart"><label class="delivery-check"><input id="pp-test" required type="checkbox" name="test" value="yes"> Confirmo que PayPhone permanece en modo Prueba.</label><button id="pp-submit" type="submit" class="primary full">Registrar e ir a PayPhone TEST</button><button type="submit" formaction="'+ORDERS+'" class="plain full">Registrar pedido TEST sin pagar</button><p class="note">Solo administradores. <a href="/admin/">Entrar al panel</a> si es necesario.</p></form><form id="pp-quote-form" method="post" action="'+ORDERS+'" hidden><input id="pp-quote-cart" type="hidden" name="cart"><input type="hidden" name="quote" value="yes"><label class="delivery-check"><input id="pp-quote-test" required type="checkbox" name="test" value="yes"> Apruebo estos importes de cotización en TEST (solo administrador).</label><button id="pp-quote-submit" type="submit" class="primary full">Emitir cotización TEST</button><p class="note">Los importes de envío y servicios no son tarifas reales. El pago usará el total guardado en el servidor.</p></form><div class="actions"><button id="approve" class="primary">Simular localmente (sin PayPhone)</button><button id="cancel" class="plain">Volver sin pagar</button></div>';
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script));const digest=btoa(String.fromCharCode(...new Uint8Array(hash)));
 return html.replace(originalDialog,newDialog).replace(/script-src 'sha256-[^']+'/,"script-src 'sha256-"+digest+"'").replace("form-action 'none'","form-action 'self' https://pay.payphonetodoesposible.com").replace("No guarda pedidos ni procesa pagos. No ingreses datos personales.","Guarda únicamente pedidos TEST y no realiza cargos reales. Solo administradores.").replace("<script>"+oldScript+"</script>",()=>"<script>"+script+"</script>");
}
