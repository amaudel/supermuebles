import {prepareTest,confirmTest} from "./payphone.mjs";
import {isAdmin,mac,eq,page} from "./payphone-probe.mjs";
export const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev";
const ORIGIN="https://"+HOST,START="/api/admin/payphone-carrito",RETURN="/pago/resultado";
const CHECKOUT="/pedido/prueba-milton/checkout",COOKIE="sm_pp_cart",TTL=20*60;
const now=()=>Math.floor(Date.now()/1000),fmt=n=>"$"+(n/100).toFixed(2);
export function extractCatalog(html){
 const hit=html.match(/(?:^|\n)const catalog = (\[[^\n]+\]);\s*(?:\n|$)/);
 if(!hit)throw Error("Catálogo de prueba no disponible");
 const result=JSON.parse(hit[1]);
 if(!Array.isArray(result)||!result.length||result.length>100)throw Error("Catálogo de prueba inválido");
 return result;
}
export function calculateCart(catalog,payload){
 if(!payload||payload.mode!=="retiro"||payload.purchaseType!=="piezas")throw Error("PayPhone TEST está disponible para retiro en Turi. Envíos o juegos deben cotizarse.");
 if(!Array.isArray(payload.items)||!payload.items.length||payload.items.length>30)throw Error("Carrito vacío o inválido");
 const seen=new Set();let total=0;
 for(const row of payload.items){
  if(!Array.isArray(row)||row.length!==2||typeof row[0]!=="string"||!/^(?:0|[1-9]\d{0,2})-(?:0|[1-9]\d{0,2})$/.test(row[0])||!Number.isInteger(row[1])||row[1]<1||row[1]>99||seen.has(row[0]))throw Error("Variante o cantidad inválida");
  const [i,j]=row[0].split("-").map(Number),product=catalog[i],item=product?.items?.[j];
  if(!item?.name?.trim()||row[0]==="4-1")throw Error("Una variante requiere confirmar su precio por unidad. Solicita cotización.");
  const cent=Math.round(Number(item.price)*100);
  if(!Number.isSafeInteger(cent)||cent<=0)throw Error("Precio no disponible");
  seen.add(row[0]);total+=cent*row[1];
 }
 if(!Number.isSafeInteger(total)||total<=0||total>1000000)throw Error("El total supera el límite de prueba");
 if(payload.total!==total)throw Error("El importe no coincide. Revisa el carrito.");
 const base=Math.round(total*100/115),tax=total-base;
 return {total,base,tax,exempt:0};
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
 if(path!==START&&!(path===RETURN&&tx.startsWith("CART")))return null;
 if(path===START){
  if(!await isAdmin(request,env))return page("Acceso reservado",'<p>La conexión TEST requiere un usuario del panel de Supermuebles.</p><a class="btn" href="/admin/">Entrar al panel</a>'+link,401);
  if(request.method!=="POST")return failure("Método no permitido","Vuelve al carrito y selecciona PayPhone TEST.",405);
  if(request.headers.get("Origin")!==ORIGIN||Number(request.headers.get("Content-Length")||0)>8000)return failure("Solicitud no autorizada","No se inició una transacción.",403);
  if(!env.PAYPHONE_TOKEN||!env.PAYPHONE_STORE_ID)return failure("Credenciales pendientes","Falta la configuración de prueba.",503);
  let form,payload,price;
  try{
   form=await request.formData();
   if(form.get("test")!=="yes")throw Error("Confirma que PayPhone está en PRUEBA.");
   const raw=form.get("cart");if(typeof raw!=="string"||raw.length>6000)throw Error("Carrito inválido.");
   payload=JSON.parse(raw);price=calculateCart(await getCatalog(),payload);
  }catch(e){const message=e instanceof SyntaxError?"Datos de carrito inválidos.":e.message;return failure("No se inició el pago",escape(message));}
  if(env.LIMITE_PEDIDOS&&!(await env.LIMITE_PEDIDOS.limit({key:"payphone-cart:"+(request.headers.get("CF-Connecting-IP")||"local")})).success)return failure("Espera un momento","Demasiados intentos de prueba.",429);
  if((await verify(env,request))?.phase==="pending")return failure("Prueba en curso","Ya existe un intento pendiente en este navegador. Regresa a PayPhone o espera su vencimiento antes de reintentar.",409);
  try{
   const id="CART"+crypto.randomUUID().replace(/-/g,"").slice(0,24);
   const result=await prepareTest(apiEnv(env),{...price,id},fetcher);
   const val=await sign(env,[String(now()+TTL),id,String(price.total),"pending","0","none"]);
   return new Response(null,{status:303,headers:{"Location":result.card||result.phone,"Set-Cookie":setCookie(val),"Cache-Control":"no-store","Referrer-Policy":"origin"}});
  }catch(e){const safe=/^PayPhone rechazó la solicitud \(HTTP [1-5]\d{2}( · código \d{1,6})?\)$/.test(e?.message||"")?e.message:"No se pudo iniciar la conexión con PayPhone.";return failure("PayPhone no inició el pago",safe,502);}
 }
 if(request.method!=="GET")return failure("Método no permitido","No se confirmó ningún pago.",405);
 const state=await verify(env,request),id=u.searchParams.get("id")||"";
 if(!state||state.tx!==tx||!/^\d{1,15}$/.test(id)||Number(id)<=0||u.searchParams.getAll("id").length!==1||u.searchParams.getAll("clientTransactionId").length!==1)return failure("Pago no confirmado","No existe una prueba válida del carrito en este navegador.");
 const resultPage=status=>page(status==="approved"?"Pago de carrito TEST aprobado":"Pago de carrito TEST cancelado",'<p>'+(status==="approved"?"PayPhone verificó el importe del carrito de <strong>"+fmt(state.amount)+" USD</strong>, incluido el IVA.":"PayPhone confirmó la cancelación.")+'</p><p>No se realizó un cobro real ni se creó un pedido. Conservamos el carrito para revisar la prueba.</p>'+link);
 if(state.phase==="finished"){if(state.id!==id||!["approved","cancelled"].includes(state.status))return failure("Pago no confirmado","La referencia no coincide.");return resultPage(state.status);}
 if(state.phase!=="pending")return failure("Pago no confirmado","La referencia no coincide.");
 try{
  const result=await confirmTest(apiEnv(env),{id:state.tx,total:state.amount},{id:Number(id),clientTxId:tx},fetcher);
  const response=resultPage(result.status);
  response.headers.append("Set-Cookie",setCookie(await sign(env,[state.exp,state.tx,String(state.amount),"finished",id,result.status])));
  return response;
 }catch{return failure("Pago no confirmado","La confirmación no coincide con el total de la prueba. No se creó un pedido.",502);}
}
export async function enhanceCheckout(html){
 const oldScript=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
 if(!oldScript)throw Error("Script de checkout no encontrado");
 let script=oldScript;
 const anchor='$("sim-amount").textContent=d.available?"Total de la simulación: "+money(subtotal+d.cents+services):"Sin total aprobado.";';
 if(!script.includes(anchor))throw Error("Interfaz del checkout cambió");
 script=script.replace(anchor,anchor+[
  '',
  'const ppEligible=Boolean(d.available&&!quotePath&&field("delivery-mode")==="retiro"&&field("purchase-type")==="piezas"&&order&&!entries(order).some(i=>i.unconfirmed||i.id==="4-1"));',
  '$("pp-form").hidden=!ppEligible;',
  '$("approve").hidden=ppEligible;',
  '$("pp-note").textContent=ppEligible?"Conexión de prueba con PayPhone; solo para administradores. Verifica que el formulario indique TEST.":"El envío, los juegos y las variantes pendientes siguen en el simulador hasta validar la cotización.";',
  '$("pp-cart").value=ppEligible?JSON.stringify({items:[...order],mode:"retiro",purchaseType:"piezas",total:subtotal}):"";'
 ].join("\n"));
 const eventAnchor='$("approve").addEventListener("click",()=>{';
 if(!script.includes(eventAnchor))throw Error("Control de pago no encontrado");
 script=script.replace(eventAnchor,'$("pp-form").addEventListener("submit",event=>{if(refreshCart()||!order||$("pp-form").hidden){event.preventDefault();say("Revisa el carrito actualizado antes de pagar.");return;}if(!$("pp-test").checked){event.preventDefault();return;}$("pp-submit").disabled=true;});\n'+eventAnchor);
 const originalDialog='<p class="muted">Importe de prueba. No se pide tarjeta ni se realiza ningún cargo.</p><div class="actions"><button id="approve" class="primary">Simular pago</button><button id="cancel" class="plain">Volver sin pagar</button></div>';
 if(!html.includes(originalDialog))throw Error("Diálogo de pago cambió");
 const newDialog='<p id="pp-note" class="muted">Importe de prueba. No se realiza ningún cargo real.</p><form id="pp-form" method="post" action="'+START+'" hidden><input id="pp-cart" type="hidden" name="cart"><label class="delivery-check"><input id="pp-test" required type="checkbox" name="test" value="yes"> Confirmo que PayPhone permanece en modo Prueba.</label><button id="pp-submit" type="submit" class="primary full">Ir a PayPhone TEST</button><p class="note">Solo administradores. <a href="/admin/">Entrar al panel</a> si es necesario.</p></form><div class="actions"><button id="approve" class="primary">Simular localmente (sin PayPhone)</button><button id="cancel" class="plain">Volver sin pagar</button></div>';
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(script));const digest=btoa(String.fromCharCode(...new Uint8Array(hash)));
 return html.replace(originalDialog,newDialog).replace(/script-src 'sha256-[^']+'/,"script-src 'sha256-"+digest+"'").replace("form-action 'none'","form-action 'self' https://pay.payphonetodoesposible.com").replace("No guarda pedidos ni procesa pagos. No ingreses datos personales.","No guarda pedidos ni realiza cargos reales. PayPhone TEST solo para administradores.").replace("<script>"+oldScript+"</script>","<script>"+script+"</script>");
}
