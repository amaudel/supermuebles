import {isAdmin,page} from "./payphone-probe.mjs";
const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev",ORIGIN="https://"+HOST;
export const ORDERS="/api/admin/pedidos-prueba";
export const PAY="/api/admin/payphone-carrito";
const CHECKOUT="/pedido/prueba-milton/checkout";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>"$"+(n/100).toFixed(2);
const links='<p><a class="btn" href="'+ORDERS+'">Ver pedidos TEST</a></p><p><a href="/admin/">Volver al panel principal</a> · <a href="'+CHECKOUT+'">Volver al carrito</a></p>';
const errorPage=(title,status=400)=>page(title,"<p>No se creó un pedido real ni se inició un cobro.</p>"+links,status);
export async function registerTestOrder(db,catalog,payload,price){
 if(!db||!UUID.test(payload.orderKey||""))throw Error("Identificador de prueba inválido");
 const rows=[...payload.items].sort((a,b)=>a[0].localeCompare(b[0])).map(([id,n])=>{
  const [i,j]=id.split("-").map(Number),p=catalog[i],v=p.items[j],cents=Math.round(v.price*100);
  return {sku:id,model:p.name,variant:v.name,qty:n,unit_cents:cents,line_cents:cents*n};
 });
 const lineJSON=JSON.stringify(rows),id="TEST-"+crypto.randomUUID().toUpperCase(),now=new Date().toISOString();
 const mode=price.mode||"retiro",city=price.city||"turi",merchandise=price.merchandise??price.total,shipping=price.shipping??0,services=price.services??0,quote=mode==="envio"?1:0;
 await db.prepare("INSERT INTO payphone_test_orders_v2 (id,request_key,created_at,updated_at,environment,delivery_mode,lines_json,delivery_city,merchandise_cents,shipping_cents,services_cents,quote_approved,total_cents,base_cents,tax_cents,status) VALUES (?,?,?,?, 'TEST',?,?,?,?,?,?,?,?,?,?, 'REGISTRADO') ON CONFLICT(request_key) DO NOTHING")
 .bind(id,payload.orderKey,now,now,mode,lineJSON,city,merchandise,shipping,services,quote,price.total,price.base,price.tax).run();
 const order=await db.prepare("SELECT id,lines_json,total_cents,base_cents,tax_cents,status,payment_reference,delivery_mode,delivery_city,merchandise_cents,shipping_cents,services_cents,quote_approved FROM payphone_test_orders_v2 WHERE request_key=? AND environment='TEST'").bind(payload.orderKey).first();
 if(!order||order.lines_json!==lineJSON||order.total_cents!==price.total||order.base_cents!==price.base||order.tax_cents!==price.tax||order.delivery_mode!==mode||order.delivery_city!==city||order.merchandise_cents!==merchandise||order.shipping_cents!==shipping||order.services_cents!==services||order.quote_approved!==quote)throw Error("La referencia pertenece a un carrito diferente");
 return order;
}
export async function claimTestPayment(db,order,tx){
 if(!/^CART[a-f0-9]{24}$/.test(tx))throw Error("Referencia inválida");
 const r=await db.prepare("UPDATE payphone_test_orders_v2 SET payment_reference=?,status='PAGO_SOLICITADO',updated_at=? WHERE id=? AND environment='TEST' AND status='REGISTRADO' AND payment_reference IS NULL").bind(tx,new Date().toISOString(),order.id).run();
 if(r.meta?.changes!==1)throw Error("Pedido TEST con pago ya solicitado");
}
export async function markTestFailure(db,id,tx){
 await db.prepare("UPDATE payphone_test_orders_v2 SET status='PAGO_NO_INICIADO',updated_at=? WHERE id=? AND environment='TEST' AND payment_reference=? AND status='PAGO_SOLICITADO'").bind(new Date().toISOString(),id,tx).run();
}
export async function readApprovedQuote(db,id){
 if(typeof id!=="string"||!/^TEST-[0-9A-F-]{36}$/.test(id))return null;
 return await db.prepare("SELECT id,lines_json,total_cents,base_cents,tax_cents,status,payment_reference,delivery_mode,delivery_city,merchandise_cents,shipping_cents,services_cents,quote_approved FROM payphone_test_orders_v2 WHERE id=? AND environment='TEST' AND delivery_mode='envio' AND quote_approved=1").bind(id).first();
}
const cityLabel=city=>({"turi":"Retiro en Turi","cuenca":"Envío a Cuenca","quito":"Envío a Quito","guayaquil":"Envío a Guayaquil","otro":"Envío a otra ciudad"})[city]||"Destino de prueba";
const detailAmounts=row=>'<p>Muebles (IVA incluido): <strong>'+fmt(row.merchandise_cents)+'</strong> · Envío: <strong>'+fmt(row.shipping_cents)+'</strong> · Servicios: <strong>'+fmt(row.services_cents)+'</strong></p><p>Total: <strong>'+fmt(row.total_cents)+'</strong></p>';
function statusLabel(status){return ({REGISTRADO:"Registrado, sin pago",PAGO_SOLICITADO:"Pago solicitado; conciliación pendiente",PAGO_NO_INICIADO:"PayPhone no inició el pago",PAGO_CONFIRMADO:"Pago TEST confirmado",PAGO_CANCELADO:"Pago TEST cancelado"})[status]||"Por revisar";}
export async function ordersTest(request,env,getCatalog,calculateCart,calculateQuote,readSettings){
 const u=new URL(request.url);
 if(u.hostname!==HOST||u.pathname.replace(/\/$/,"")!==ORDERS)return null;
 if(!await isAdmin(request,env))return page("Acceso reservado",'<p>Solo administradores de Supermuebles.</p><a class="btn" href="/admin/">Entrar al panel</a>',401);
 if(request.method==="POST"){
  if(request.headers.get("Origin")!==ORIGIN||Number(request.headers.get("Content-Length")||0)>8000)return errorPage("Solicitud no autorizada",403);
  try{
   const form=await request.formData(),raw=form.get("cart");
   if(form.get("test")!=="yes"||typeof raw!=="string"||raw.length>6000)return errorPage("Confirma el ambiente TEST");
   const payload=JSON.parse(raw),catalog=await getCatalog(),isQuote=form.get('quote')==='yes';
   if(isQuote&&!calculateQuote)return errorPage('Cotización no disponible');
   const settings=readSettings?await readSettings(env.DB):undefined;
   const price=isQuote?calculateQuote(catalog,payload,settings):calculateCart(catalog,payload,settings);
   if(env.LIMITE_PEDIDOS&&!(await env.LIMITE_PEDIDOS.limit({key:"test-register:"+(request.headers.get("CF-Connecting-IP")||"local")})).success)return errorPage("Espera un momento",429);
   const order=await registerTestOrder(env.DB,catalog,payload,price);
   return new Response(null,{status:303,headers:{Location:ORDERS+(isQuote?"?quoted=":"?registered=")+encodeURIComponent(order.id),"Cache-Control":"no-store","Referrer-Policy":"same-origin"}});
  }catch{return errorPage("No se pudo registrar el pedido TEST");}
 }
 if(request.method!=="GET")return errorPage("Método no permitido",405);
 try{
  const quoteID=u.searchParams.get("quoted");
  if(quoteID){
   const row=await readApprovedQuote(env.DB,quoteID);
   if(!row)return errorPage("Cotización TEST no encontrada",404);
   const lines=JSON.parse(row.lines_json).map(x=>'<li>'+esc(x.qty)+' × '+esc(x.model)+' · '+esc(x.variant)+' — '+fmt(x.line_cents)+'</li>').join("");
   const pay=row.status==="REGISTRADO"?'<form method="post" action="'+PAY+'"><input type="hidden" name="orderId" value="'+esc(row.id)+'"><label><input type="checkbox" name="test" value="yes" required> Confirmo el total y que PayPhone continúa en TEST</label><button>Confirmar cotización e ir a PayPhone TEST</button></form>':'<p>Esta cotización ya tiene una solicitud de pago o un resultado.</p>';
   return page("Cotización TEST aprobada",'<p>Pedido <strong>'+esc(row.id)+'</strong> · '+esc(cityLabel(row.delivery_city))+'</p><ul>'+lines+'</ul>'+detailAmounts(row)+'<p>Importes de prueba, no tarifas comerciales. El total fue registrado en el servidor y no puede editarse desde el formulario de pago.</p>'+pay+links);
  }
  const q=await env.DB.prepare("SELECT id,created_at,lines_json,total_cents,base_cents,tax_cents,status,payment_reference,provider_transaction_id,interrupted_at,delivery_mode,delivery_city,merchandise_cents,shipping_cents,services_cents,quote_approved FROM payphone_test_orders_v2 WHERE environment='TEST' ORDER BY created_at DESC LIMIT 50").all();
  const rows=q.results||[],highlight=u.searchParams.get("registered");
  const notice=rows.some(x=>x.id===highlight)?'<p style="color:#176448;font-weight:700">Pedido TEST registrado correctamente.</p>':"";
  const cards=rows.map(row=>{
   const lines=JSON.parse(row.lines_json),items=lines.map(x=>'<li>'+esc(x.qty)+' × '+esc(x.model)+' · '+esc(x.variant)+' — '+fmt(x.line_cents)+'</li>').join("");
   const date=new Intl.DateTimeFormat("es-EC",{timeZone:"America/Guayaquil",dateStyle:"medium",timeStyle:"short"}).format(new Date(row.created_at));
   return '<article style="border-top:1px solid #d9d1c5;padding:16px 0"><small>'+esc(row.id)+'</small><h2 style="font-size:1.3rem;margin:7px 0">'+fmt(row.total_cents)+' · '+esc(row.status==='PAGO_SOLICITADO'&&row.interrupted_at?'Salida de PayPhone · no confirmado':statusLabel(row.status))+'</h2><p>'+esc(date)+' · '+esc(cityLabel(row.delivery_city))+'</p><ul>'+items+ '</ul>'+detailAmounts(row)+ (row.quote_approved?'<p><a href="'+ORDERS+'?quoted='+encodeURIComponent(row.id)+'">Ver cotización TEST</a></p>':'') +'<p>Base: '+fmt(row.base_cents)+' · IVA: '+fmt(row.tax_cents)+'</p>'+(row.payment_reference?'<p>Referencia TEST: '+esc(row.payment_reference)+'</p>':'')+(row.provider_transaction_id?'<p>Transacción PayPhone: '+esc(row.provider_transaction_id)+'</p>':'')+'</article>';
  }).join("");
  return page("Pedidos de prueba",'<p>Base separada por tabla TEST. No aparecen en pedidos reales ni generan cobros. El estado de pago solo cambia cuando PayPhone devuelve una confirmación válida.</p>'+notice+'<p><a class="btn" href="/api/admin/configuracion-entrega">Configurar tarifas y condiciones TEST</a></p><p><strong>'+rows.length+' último(s) registro(s)</strong></p>'+(cards||'<p>Todavía no hay pedidos TEST registrados.</p>')+links);
 }catch{return errorPage("Registro TEST no disponible",503);}
}

export async function readTestPayment(db,tx){
 if(!/^CART[a-f0-9]{24}$/.test(tx))return null;
 return await db.prepare("SELECT id,total_cents,status,payment_reference,provider_transaction_id,interrupted_at FROM payphone_test_orders_v2 WHERE payment_reference=? AND environment='TEST'").bind(tx).first();
}
export async function beginTestConfirmation(db,tx,total,providerID){
 if(!Number.isSafeInteger(providerID)||providerID<=0)return false;
 const r=await db.prepare("UPDATE payphone_test_orders_v2 SET provider_transaction_id=?,updated_at=? WHERE payment_reference=? AND total_cents=? AND environment='TEST' AND status='PAGO_SOLICITADO' AND provider_transaction_id IS NULL").bind(providerID,new Date().toISOString(),tx,total).run();
 return r.meta?.changes===1;
}
export async function finishTestPayment(db,tx,total,providerID,result){
 const target=result==="approved"?"PAGO_CONFIRMADO":result==="cancelled"?"PAGO_CANCELADO":null;
 if(!target||!Number.isSafeInteger(providerID)||providerID<=0)throw Error("Resultado no válido");
 await db.prepare("UPDATE payphone_test_orders_v2 SET status=?,updated_at=? WHERE payment_reference=? AND total_cents=? AND provider_transaction_id=? AND environment='TEST' AND status='PAGO_SOLICITADO'").bind(target,new Date().toISOString(),tx,total,providerID).run();
 const row=await readTestPayment(db,tx);
 if(!row||row.total_cents!==total||row.provider_transaction_id!==providerID||row.status!==target)throw Error("Confirmación de pedido no registrada");
 return row;
}

export async function noteTestInterruption(db,tx,total){
 const when=new Date().toISOString();
 await db.prepare("UPDATE payphone_test_orders_v2 SET interrupted_at=COALESCE(interrupted_at,?),updated_at=? WHERE payment_reference=? AND total_cents=? AND environment='TEST' AND status='PAGO_SOLICITADO'").bind(when,when,tx,total).run();
 return await readTestPayment(db,tx);
}
