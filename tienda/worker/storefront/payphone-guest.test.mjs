import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {runInNewContext} from "node:vm";
import {createHash,createHmac} from "node:crypto";
import {readFileSync} from "node:fs";
import {guestCheckout,GUEST,ADMIN_GUEST,INTEGRATED} from "./payphone-guest.mjs";
import {extractCatalog} from "./payphone-cart.mjs";
const sqlite=new DatabaseSync(":memory:");sqlite.exec("CREATE TABLE admin_users(id TEXT,email TEXT,active INTEGER,role TEXT DEFAULT 'admin'); INSERT INTO admin_users(id,email,active) VALUES('a','fake@example.invalid',1); CREATE TABLE orders(id TEXT);");
const db={prepare(sql){const st=sqlite.prepare(sql);const ops=(...args)=>({async first(){return st.get(...args)||null},async run(){return {meta:st.run(...args)}},async all(){return{results:st.all(...args)}}});return {...ops(),bind:ops};}};
const env={ADMIN_CODE:"test",PAYPHONE_TOKEN:"test-token",PAYPHONE_STORE_ID:"test-store",DB:db},origin="https://supermuebles-cuenca.andresdelgado1984.workers.dev",email="fake@example.invalid",exp=Math.floor(Date.now()/1000)+800,sig=createHmac("sha256","test").update("admin."+exp+"."+email).digest("hex"),admin="sm_admin="+exp+"."+Buffer.from(email).toString("base64url")+"."+sig;
const catalog=extractCatalog(readFileSync("checkout-original.html","utf8")),get=async()=>catalog;
let calls=0,tx,providerAmount=23000;
const provider=async(url,opt)=>{calls++;const p=JSON.parse(opt.body);if(url.endsWith("/Prepare")){tx=p.clientTransactionId;assert.match(tx,/^GUEST/);assert.equal(p.amount,providerAmount);assert.equal(p.tax+p.amountWithTax+p.amountWithoutTax,providerAmount);assert.match(p.cancellationUrl,/guestCancel=1/);return Response.json({paymentId:"fake",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});}assert.equal(p.clientTxId,tx);return Response.json({transactionId:p.id,clientTransactionId:tx,amount:providerAmount,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
const req=(path,body,cookie="",o=origin)=>new Request(origin+path,{method:body?"POST":"GET",headers:{cookie,origin:o},...(body?{body:new URLSearchParams(body)}:{})});
const run=(path,body,cookie="",o=origin,fetcher=provider)=>guestCheckout(req(path,body,cookie,o),env,get,fetcher);
async function invite(){const res=await run(ADMIN_GUEST,{action:"invite",test:"yes"},admin);assert.equal(res.status,200);const h=await res.text(),code=h.match(/#([0-9a-f]{64})/)[1],id=sqlite.prepare("SELECT id FROM payphone_guest_test ORDER BY rowid DESC LIMIT 1").get().id;const entry=await run(GUEST,{action:"enter",token:code});assert.equal(entry.status,303);assert.match(entry.headers.get("Set-Cookie"),/HttpOnly; SameSite=Lax/);return {id,code,cookie:entry.headers.get("Set-Cookie").split(";")[0]};}
test("guest cannot enter admin, unknown code or submit without invitation",async()=>{assert.equal((await run(ADMIN_GUEST)).status,401);assert.equal((await run(GUEST,{action:"enter",token:"a".repeat(64)})).status,401);assert.equal((await run(GUEST,{action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"retiro","q_5-1":"1"})).status,401);assert.equal((await run(GUEST,{action:"enter",token:"a".repeat(64)},"","https://evil.invalid")).status,403);assert.match(await (await run(GUEST)).text(),/script-src|invitación/);assert.equal(calls,0);});
test("invite, guest request manual shipping, admin approval, amount lock, valid provider payment and receipt",async()=>{
 const a=await invite();assert.notEqual(sqlite.prepare("SELECT token_hash FROM payphone_guest_test WHERE id=?").get(a.id).token_hash,a.code);
 const form=await run(GUEST,null,a.cookie);assert.match(await form.text(),/Elige tus muebles/);
 assert.equal((await run(GUEST,{action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"guayaquil",service:"puerta","q_4-1":"1"},a.cookie)).status,400);
 const r=await run(GUEST,{action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"guayaquil",service:"puerta","q_5-1":"1"},a.cookie);assert.equal(r.status,303);
 const p=await run(GUEST,null,a.cookie);assert.match(await p.text(),/Solicitud recibida/);
 assert.equal((await run(GUEST,{action:"pay",test:"yes"},a.cookie)).status,409);
 assert.equal((await run(ADMIN_GUEST,{action:"approve",test:"yes",id:a.id,shipping:"50",services:"0"},a.cookie)).status,401);
 assert.equal((await run(ADMIN_GUEST,{action:"approve",test:"yes",id:a.id,shipping:"50",services:"0"},admin)).status,303);
 const quote=await run(GUEST,null,a.cookie);assert.match(await quote.text(),/230.00 USD/);
 assert.equal((await run(GUEST,{action:"pay",test:"yes",total:"1"},a.cookie)).status,409);
 const b=await invite();assert.match(await (await run(GUEST+"/entrar",null,a.cookie)).text(),/Compra como invitado/);assert.doesNotMatch(await (await run(GUEST,null,b.cookie)).text(),/230.00 USD/);
 const start=await run(GUEST,{action:"pay",test:"yes"},a.cookie);assert.equal(start.status,303);assert.equal(calls,1);
 assert.equal((await run(GUEST,{action:"pay",test:"yes"},a.cookie)).status,409);
 const ret="/pago/resultado?id=123&clientTransactionId="+tx;
 assert.equal((await run(ret,null,b.cookie)).status,400);
 assert.equal((await run(ret,null,a.cookie)).status,303);
 assert.equal((await run(ret,null,a.cookie)).status,303);assert.equal(calls,2);
 const result=await run(GUEST,null,a.cookie);assert.match(await result.text(),/Compra TEST confirmada/);
 assert.equal(sqlite.prepare("SELECT status FROM payphone_guest_test WHERE id=?").get(a.id).status,"PAGO_CONFIRMADO");
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM orders").get().n,0);
});
test("pickup automatically quotes, expired/revoked invitations denied",async()=>{
 const a=await invite();const r=await run(GUEST,{action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"retiro",service:"puerta","q_5-1":"1"},a.cookie);assert.equal(r.status,303);assert.match(await (await run(GUEST,null,a.cookie)).text(),/180.00 USD/);
 assert.equal((await run(ADMIN_GUEST,{action:"revoke",test:"yes",id:a.id},admin)).status,303);
 assert.equal((await run(GUEST,{action:"pay",test:"yes"},a.cookie)).status,401);
 const b=await invite();sqlite.prepare("UPDATE payphone_guest_test SET expires_at=0 WHERE id=?").run(b.id);
 assert.equal((await run(GUEST,{action:"enter",token:b.code})).status,401);
});
test("cancellation return is authenticated, preserves pending state, and cannot duplicate payment",async()=>{
 const a=await invite();await run(GUEST,{action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"retiro",service:"puerta","q_5-1":"1"},a.cookie);
 let cancel,remoteTx,prepared=0;
 const mocked=async(url,opt)=>{prepared++;const p=JSON.parse(opt.body);remoteTx=p.clientTransactionId;cancel=p.cancellationUrl;return Response.json({paymentId:"fake",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=cancel"});};
 const paidForm=await run(GUEST,{action:"pay",test:"yes"},a.cookie,origin,mocked);
 assert.equal(paidForm.status,303);
 const u=new URL(cancel);u.searchParams.set("id","0");u.searchParams.set("clientTransactionId",remoteTx);
 const callback=u.pathname+u.search;
 const forged=new URL(u);forged.searchParams.set("proof","0".repeat(64));
 assert.equal((await run(forged.pathname+forged.search,null,a.cookie)).status,400);
 assert.equal(sqlite.prepare("SELECT interrupted_at FROM payphone_guest_test WHERE id=?").get(a.id).interrupted_at,null);
 assert.equal((await run(callback,null,"")).status,400);
 assert.equal((await run(callback,null,a.cookie)).status,303);
 assert.equal((await run(callback,null,a.cookie)).status,303);
 const row=sqlite.prepare("SELECT status,interrupted_at FROM payphone_guest_test WHERE id=?").get(a.id);
 assert.equal(row.status,"PAGO_SOLICITADO");assert.ok(row.interrupted_at);
 const resumed=await run(GUEST,{action:"resume",reference:remoteTx},a.cookie+"; "+allCookies(paidForm),origin,mocked);
 assert.equal(resumed.status,303);assert.equal(resumed.headers.get("Location"),paidForm.headers.get("Location"));
 assert.match(await (await run(GUEST,null,a.cookie)).text(),/Saliste de PayPhone sin confirmar/);assert.match(await (await run(ADMIN_GUEST,null,admin)).text(),/SALIDA DE PAYPHONE · NO CONFIRMADO/);
 assert.equal((await run(GUEST,{action:"pay",test:"yes"},a.cookie,origin,mocked)).status,409);assert.equal(prepared,1);
});
test("provider-confirmed cancellation and forged mismatch are not approved",async()=>{
 const a=await invite();await run(GUEST,{action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"retiro",service:"puerta","q_5-1":"1"},a.cookie);
 let ref;
 const cancel=async(url,opt)=>{const p=JSON.parse(opt.body);if(url.endsWith("/Prepare")){ref=p.clientTransactionId;return Response.json({paymentId:"fake",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=cancel"});}return Response.json({transactionId:p.id,clientTransactionId:ref,statusCode:2,transactionStatus:"Canceled"});};
 await run(GUEST,{action:"pay",test:"yes"},a.cookie,origin,cancel);
 const ret="/pago/resultado?id=234&clientTransactionId="+ref;assert.equal((await run(ret,null,a.cookie,origin,cancel)).status,303);
 assert.equal(sqlite.prepare("SELECT status FROM payphone_guest_test WHERE id=?").get(a.id).status,"PAGO_CANCELADO");assert.match(await (await run(GUEST,null,a.cookie)).text(),/Pago TEST cancelado/);
});
test("fictitious delivery profiles only; fulfillment advances in order and only after verified payment",async()=>{
 const a=await invite();
 assert.equal((await run(GUEST,{action:"request",test:"yes",profile:"real-person",address:"domicilio1",city:"guayaquil",service:"puerta","q_5-1":"1"},a.cookie)).status,400);
 const request={action:"request",test:"yes",profile:"demo2",address:"domicilio2",city:"guayaquil",service:"puerta","q_5-1":"1"};
 assert.equal((await run(GUEST,request,a.cookie)).status,303);
 const row=sqlite.prepare("SELECT delivery_json FROM payphone_guest_test WHERE id=?").get(a.id);assert.match(row.delivery_json,/cliente02@example.invalid/);assert.match(row.delivery_json,/Domicilio ficticio B/);
 assert.match(await (await run(GUEST,null,a.cookie)).text(),/Domicilio ficticio B/);
 const track=(stage,expected)=>({action:"track",id:a.id,stage,expected,test:"yes"});
 assert.equal((await run(ADMIN_GUEST,track("EN_PREPARACION","0"),admin)).status,400);
 assert.equal((await run(ADMIN_GUEST,{action:"approve",test:"yes",id:a.id,shipping:"50",services:"0"},admin)).status,303);
 let ref,calls=0;
 const verified=async(url,opt)=>{calls++;const data=JSON.parse(opt.body);if(url.endsWith("/Prepare")){ref=data.clientTransactionId;assert.equal(data.amount,23000);return Response.json({paymentId:"fake",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=mock"});}return Response.json({transactionId:data.id,clientTransactionId:ref,amount:23000,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 await run(GUEST,{action:"pay",test:"yes"},a.cookie,origin,verified);assert.equal((await run("/pago/resultado?id=987&clientTransactionId="+ref,null,a.cookie,origin,verified)).status,303);assert.equal(calls,2);
 assert.equal((await run(ADMIN_GUEST,track("EN_PREPARACION","0"),a.cookie)).status,401);
 assert.equal((await run(ADMIN_GUEST,track("ENTREGADO","0"),admin)).status,400);
 assert.equal((await run(ADMIN_GUEST,track("EN_PREPARACION","0"),admin)).status,303);
 assert.equal((await run(ADMIN_GUEST,track("EN_PREPARACION","0"),admin)).status,400);
 assert.match(await (await run(GUEST,null,a.cookie)).text(),/Estado actual: <strong>En preparación/);
 assert.equal((await run(ADMIN_GUEST,track("LISTO_RETIRO","1"),admin)).status,400);
 assert.equal((await run(ADMIN_GUEST,track("EN_RUTA","1"),admin)).status,303);
 assert.equal((await run(ADMIN_GUEST,track("ENTREGADO","2"),admin)).status,303);
 assert.match(await (await run(GUEST,null,a.cookie)).text(),/Estado actual: <strong>Entregado/);
 assert.equal(sqlite.prepare("SELECT status FROM payphone_guest_test WHERE id=?").get(a.id).status,"PAGO_CONFIRMADO");
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM payphone_guest_test_fulfillment WHERE guest_id=?").get(a.id).n,3);
 // Confirmed purchase can be revisited after invitation expires; still no privileged access.
 sqlite.prepare("UPDATE payphone_guest_test SET expires_at=? WHERE id=?").run(Math.floor(Date.now()/1000)-1,a.id);
 assert.equal((await run(GUEST,{action:"enter",token:a.code})).status,303);
 assert.equal((await run(ADMIN_GUEST,null,a.cookie)).status,401);
});
test("free delivery is automatic for standard online orders and enforced for special-service quotations",async()=>{
 const {deliverySettings,DEFAULT}=await import("./payphone-settings.mjs");
 const f={test:"yes",revision:"initial",freeShipping:"yes",iva:"15",production:"8",transit:"3",terms:"",inside:"",assembly:"","cuenca-mode":"zones","cuenca-fee":"","quito-mode":"quote","quito-fee":"","guayaquil-mode":"quote","guayaquil-fee":"","otro-mode":"quote","otro-fee":"","z1max":"5","z1fee":"","z2max":"12","z2fee":"","z3max":"25","z3fee":""};
 assert.equal((await deliverySettings(req("/api/admin/configuracion-entrega",f,admin),env)).status,303);
 const a=await invite();assert.match(await (await run(GUEST,null,a.cookie)).text(),/Envío gratis en compras online/);
 const data={action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"guayaquil",service:"puerta","q_5-1":"1"};
 assert.equal((await run(GUEST,data,a.cookie)).status,303);assert.match(await (await run(GUEST,null,a.cookie)).text(),/Total \$180.00 USD/);
 const b=await invite();assert.equal((await run(GUEST,{...data,special:"yes"},b.cookie)).status,303);assert.equal((await run(ADMIN_GUEST,{action:"approve",test:"yes",id:b.id,shipping:"50",services:"0"},admin)).status,400);assert.equal((await run(ADMIN_GUEST,{action:"approve",test:"yes",id:b.id,shipping:"0",services:"0"},admin)).status,303);
 assert.match(await (await run(GUEST,null,b.cookie)).text(),/Total \$180.00 USD/);
});

// All requests use an in-memory database and an injected provider, never PayPhone.
test("integrated checkout carries the exact cart, preserves legacy invitation and requires consent, rejects stale terms and locks payment",async()=>{
 const {customerDemo,DEMO_API}=await import("./payphone-customer-demo.mjs");
 const p={action:"quote",items:[["5-1",2]],city:"guayaquil",service:"puerta",access:"planta",profile:"demo2",address:"domicilio2",custom:false};
 const quoteRequest=()=>new Request(origin+DEMO_API,{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(p)});
 const quote=await (await customerDemo(quoteRequest(),env,get)).json();assert.equal(quote.total,36000);
 const cart={...p,action:"simulate",quote:quote.quote,consent:true};
 const a=await invite(),b=await invite();
 let prepared=0,ref;
 const mock=async(url,opt)=>{const d=JSON.parse(opt.body);if(url.endsWith("/Prepare")){prepared++;ref=d.clientTransactionId;assert.equal(d.amount,36000);assert.equal(d.amountWithTax+d.tax+d.amountWithoutTax,36000);return Response.json({paymentId:"mock",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=mock"});}return Response.json({transactionId:d.id,clientTransactionId:ref,amount:36000,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 const go=(input,cookie="",o=origin)=>guestCheckout(new Request(origin+INTEGRATED,{method:"POST",headers:{cookie,origin:o,"Content-Type":"application/json"},body:JSON.stringify(input)}),env,get,mock);
 assert.equal((await go({code:"",cart})).status,400);
 assert.equal((await go({code:"0".repeat(64),cart})).status,401);
 assert.equal((await go({code:a.code,cart}, "", "https://evil.invalid")).status,403);
 assert.equal((await go({code:a.code,cart:{...cart,consent:false}})).status,400);
 assert.equal((await go({code:a.code,cart:{...cart,items:[["5-1",1]]}})).status,409);
 assert.equal((await go({code:a.code,cart:{...cart,access:"escaleras"}})).status,409);
 assert.equal((await go({code:a.code,cart:{...cart,total:1}})).status,400);
 assert.equal(prepared,0);assert.equal(sqlite.prepare("SELECT status FROM payphone_guest_test WHERE id=?").get(a.id).status,"INVITADO");
 const r=await go({code:a.code,cart});assert.equal(r.status,200);assert.match((await r.json()).next,/^https:\/\/pay.payphonetodoesposible.com\//);assert.match(r.headers.get("Set-Cookie"),/HttpOnly; SameSite=Lax/);
 const row=sqlite.prepare("SELECT * FROM payphone_guest_test WHERE id=?").get(a.id);assert.equal(row.total_cents,36000);assert.equal(row.shipping_cents,0);assert.equal(row.status,"PAGO_SOLICITADO");assert.equal(JSON.parse(row.lines_json)[0].qty,2);assert.match(row.delivery_json,/cliente02@example.invalid/);
 const duplicate=await go({code:a.code,cart});assert.equal((await duplicate.json()).next,GUEST);assert.equal(prepared,1);
 assert.equal((await run("/pago/resultado?id=432&clientTransactionId="+ref,null,b.cookie,origin,mock)).status,400);
 assert.equal((await run("/pago/resultado?id=432&clientTransactionId="+ref,null,a.cookie,origin,mock)).status,303);
 assert.match(await (await run(GUEST,null,a.cookie)).text(),/Compra TEST confirmada/);
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM orders").get().n,0);
 // The invitation cookie works without copying the code into the checkout.
 const c=await invite();const start=await go({code:"",cart},c.cookie);assert.equal(start.status,200);assert.equal(prepared,2);
});


test("automatic checkout validates before creating, caps 10 in rolling 24 hours, and never double-pays",async()=>{
 const {customerDemo,DEMO_API}=await import("./payphone-customer-demo.mjs");
 const p={action:"quote",items:[["5-1",1]],city:"guayaquil",service:"puerta",access:"planta",profile:"demo1",address:"domicilio1",custom:false};
 const quote=await (await customerDemo(new Request(origin+DEMO_API,{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(p)}),env,get)).json();
 const cart={...p,action:"simulate",quote:quote.quote,consent:true};let prepared=0,ref;
 const mock=async(url,opt)=>{const d=JSON.parse(opt.body);if(url.endsWith("/Prepare")){prepared++;ref=d.clientTransactionId;assert.equal(d.amount,18000);return Response.json({paymentId:"mock",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=mock"});}return Response.json({transactionId:d.id,clientTransactionId:d.clientTxId,amount:18000,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 const count=()=>sqlite.prepare("SELECT count(*) AS n FROM payphone_guest_test WHERE id LIKE 'AUTO-TEST-%'").get().n;
 const go=(body,cookie="",o=origin,e=env)=>guestCheckout(new Request(origin+INTEGRATED,{method:"POST",headers:{cookie,origin:o,"Content-Type":"application/json"},body:JSON.stringify(body)}),e,get,mock);
 const attempt=crypto.randomUUID();
 assert.equal((await go({attempt,cart}, "", "https://other.invalid")).status,403);
 assert.equal((await go({attempt,cart:{...cart,consent:false}})).status,400);
 assert.equal((await go({attempt,cart:{...cart,items:[["5-1",2]]}})).status,409);
 assert.equal((await go({attempt,cart}, "",origin,{...env,COMMERCE_MODE:"PRODUCTION"})).status,503);
 assert.equal(count(),0);assert.equal(prepared,0);
 const rs=await Promise.all([go({attempt,cart}),go({attempt,cart})]);
 assert.equal(count(),1);assert.equal(prepared,1);
 const results=await Promise.all(rs.map(r=>r.json()));
 assert.equal(results.filter(x=>x.next.startsWith("https://pay.payphone")).length,1);
 assert.equal(results.filter(x=>x.next===GUEST).length,1);
 const cookie=rs[0].headers.get("Set-Cookie").split(";")[0];
 assert.match(rs[0].headers.get("Set-Cookie"),/Secure; HttpOnly; SameSite=Lax/);
 assert.equal((await run(GUEST,{action:"new-test"},cookie)).status,409);
 assert.equal((await run("/pago/resultado?id=555&clientTransactionId="+ref,null,cookie,origin,mock)).status,303);
 assert.match(await (await run(GUEST,null,cookie)).text(),/Iniciar otra compra TEST/);
 const reset=await run(GUEST,{action:"new-test"},cookie);assert.equal(reset.status,303);assert.match(reset.headers.get("Set-Cookie"),/Max-Age=0/);
 const next=await Promise.all(Array.from({length:12},()=>go({attempt:crypto.randomUUID(),cart})));
 assert.equal(next.filter(r=>r.status===200).length,9);assert.equal(next.filter(r=>r.status===429).length,3);assert.equal(count(),10);assert.equal(prepared,10);
 assert.equal((await go({attempt,cart})).status,200);assert.equal(prepared,10);
 sqlite.prepare("UPDATE payphone_guest_test SET created_at=? WHERE id LIKE 'AUTO-TEST-%'").run(new Date(Date.now()-86401000).toISOString());
 assert.equal((await go({attempt:crypto.randomUUID(),cart})).status,200);assert.equal(count(),11);assert.equal(prepared,11);
 assert.equal(sqlite.prepare("SELECT count(*) n FROM orders").get().n,0);
});


test("stale unpaid quotation never replaces a newly reviewed cart; pending TEST recovery is explicit and time-bounded",async()=>{
 const {customerDemo,DEMO_API}=await import("./payphone-customer-demo.mjs");
 // Make room for a new local fixture without changing payment status.
 sqlite.prepare("UPDATE payphone_guest_test SET created_at=? WHERE id LIKE 'AUTO-TEST-%'").run(new Date(Date.now()-86401000).toISOString());
 const legacy=await invite();await run(GUEST,{action:"request",test:"yes",profile:"demo1",address:"domicilio1",city:"guayaquil",service:"puerta","q_5-1":"1"},legacy.cookie);
 const p={action:"quote",items:[["5-1",2]],city:"cuenca",service:"puerta",access:"planta",profile:"demo2",address:"domicilio2",custom:false};
 const q=await (await customerDemo(new Request(origin+DEMO_API,{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(p)}),env,get)).json();
 const body={attempt:crypto.randomUUID(),cart:{...p,action:"simulate",quote:q.quote,consent:true}};let prepares=0;
 const mock=async(url,opt)=>{prepares++;assert.equal(JSON.parse(opt.body).amount,36000);return Response.json({paymentId:"mock",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=mock"})};
 const go=(cookie)=>guestCheckout(new Request(origin+INTEGRATED,{method:"POST",headers:{cookie,origin,"Content-Type":"application/json"},body:JSON.stringify(body)}),env,get,mock);
 const r=await go(legacy.cookie);assert.equal(r.status,200);assert.match((await r.json()).next,/^https:\/\/pay.payphone/);assert.equal(prepares,1);
 const current=r.headers.get("Set-Cookie").split(";")[0];assert.notEqual(current,legacy.cookie);
 assert.equal(sqlite.prepare("SELECT status FROM payphone_guest_test WHERE id=?").get(legacy.id).status,"COTIZADO");
 assert.equal((await (await go(legacy.cookie)).json()).next,GUEST);assert.equal(prepares,1);
 assert.equal((await run(GUEST,{action:"new-test",no_payment:"yes"},current)).status,409);
 const newest=sqlite.prepare("SELECT id,status FROM payphone_guest_test WHERE id LIKE 'AUTO-TEST-%' ORDER BY rowid DESC LIMIT 1").get();
 sqlite.prepare("UPDATE payphone_guest_test SET updated_at=? WHERE id=?").run(new Date(Date.now()-901000).toISOString(),newest.id);
 assert.match(await (await run(GUEST,null,current)).text(),/Volver a mi compra/);
 assert.equal((await run(GUEST,{action:"new-test"},current)).status,409);
 assert.equal((await run(GUEST,{action:"new-test",no_payment:"yes"},current)).status,303);
 assert.equal(sqlite.prepare("SELECT status FROM payphone_guest_test WHERE id=?").get(newest.id).status,"PAGO_SOLICITADO");
 sqlite.prepare("UPDATE payphone_guest_test SET provider_id=999 WHERE id=?").run(newest.id);
 assert.equal((await run(GUEST,{action:"new-test",no_payment:"yes"},current)).status,409);
});


// Integration cases: all provider calls are intercepted, D1 runs in memory.
async function checkoutFixture(options={}){
 const {customerDemo,DEMO_API}=await import("./payphone-customer-demo.mjs");
 const {QUOTE_REQUEST}=await import("./payphone-guest.mjs");
 sqlite.prepare("UPDATE payphone_guest_test SET created_at=? WHERE id LIKE 'AUTO-TEST-%'").run(new Date(Date.now()-90000000).toISOString());
 const p={action:"quote",items:[["5-1",2]],city:"cuenca",service:"puerta",access:"planta",profile:"demo2",address:"domicilio2",custom:false,...options};
 const post=(path,data,cookie="")=>new Request(origin+path,{method:"POST",headers:{origin,cookie,"Content-Type":"application/json"},body:JSON.stringify(data)});
 const q=await (await customerDemo(post(DEMO_API,p),env,get)).json();
 const body={attempt:crypto.randomUUID(),cart:{...p,action:q.available?"simulate":"request",consent:true,quote:q.quote}};
 const stats={prepare:0,confirm:0};
 const mock=async(url,init)=>{
  const data=JSON.parse(init.body);
  if(url.endsWith("/Prepare")){
   stats.prepare++;stats.tx=data.clientTransactionId;stats.amount=data.amount;
   return Response.json({paymentId:"fake",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=mock"});
  }
  stats.confirm++;
  assert.equal(data.clientTxId,stats.tx);
  return Response.json({transactionId:data.id,clientTransactionId:stats.tx,amount:stats.amount,currency:"USD",statusCode:3,transactionStatus:"Approved"});
 };
 const start=(fetcher=mock,input=body,path=q.available?INTEGRATED:QUOTE_REQUEST,cookie="")=>guestCheckout(post(path,input,cookie),env,get,fetcher);
 const callback=(id=871)=>"/pago/resultado?id="+id+"&clientTransactionId="+stats.tx;
 const read=()=>sqlite.prepare("SELECT * FROM payphone_guest_test WHERE payment_reference=?").get(stats.tx);
 const unlock=()=>sqlite.prepare("UPDATE payphone_guest_test SET updated_at=? WHERE payment_reference=?").run(new Date(Date.now()-31000).toISOString(),stats.tx);
 return {q,body,stats,mock,start,callback,read,unlock};
}
const cookieOf=r=>r.headers.get("Set-Cookie").split(";")[0];

test("two Gabriela chairs on stairs go to the TEST admin once, approval unlocks only the quoted total",async()=>{
 const t=await checkoutFixture({access:"escaleras"});
 assert.equal(t.q.available,false);
 assert.equal((await t.start(t.mock,{...t.body,cart:{...t.body.cart,action:"simulate"}},INTEGRATED)).status,409);
 assert.equal((await t.start(t.mock,{...t.body,cart:{...t.body.cart,consent:false}})).status,400);
 assert.equal((await t.start(t.mock,{...t.body,cart:{...t.body.cart,items:[["5-1",3]]}})).status,409);
 const first=await t.start(),cookie=cookieOf(first),out=await first.json();
 assert.equal(out.next,GUEST);assert.equal(out.resumed,false);
 assert.equal((await (await t.start()).json()).resumed,true);
 const row=sqlite.prepare("SELECT * FROM payphone_guest_test WHERE id=?").get(out.orderId);
 assert.equal(row.status,"SOLICITADO");assert.equal(row.merchandise_cents,36000);assert.equal(row.total_cents,null);
 assert.equal(JSON.parse(row.delivery_json).access,"escaleras");
 assert.equal((await run(GUEST,{action:"pay",test:"yes"},cookie,origin,t.mock)).status,409);
 for(const [path,session] of [[GUEST,cookie],[ADMIN_GUEST,admin]]){
  const html=await (await run(path,null,session)).text();
  for(const re of [/Escaleras/,/Cuenca/,/2 × Comedor Gabriela · Sillas laterales/,/360.00/])assert.match(html,re);
 }
 assert.equal(t.stats.prepare,0);
 const approval={action:"approve",test:"yes",id:row.id,shipping:"0",services:"25"};
 assert.equal((await run(ADMIN_GUEST,approval,cookie)).status,401);
 assert.equal((await run(ADMIN_GUEST,approval,admin)).status,303);
 assert.equal((await run(ADMIN_GUEST,approval,admin)).status,400);
 const ready=await run(GUEST,null,cookie);assert.match(await ready.text(),/385.00 USD/);assert.equal(ready.headers.get("Referrer-Policy"),"origin");
 assert.equal((await run(GUEST,{action:"pay",test:"yes"},cookie,origin,t.mock)).status,303);
 assert.equal(t.stats.amount,38500);
 assert.equal((await run(t.callback(),null,cookie,origin,t.mock)).status,303);
 assert.equal(t.read().status,"PAGO_CONFIRMADO");assert.equal(t.stats.prepare,1);
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM orders").get().n,0);
});
test("other destinations and custom pickup require explicit review before PayPhone",async()=>{
 for(const opt of [{city:"otro",destination:"loja"},{city:"retiro",custom:true}]){
  const t=await checkoutFixture(opt),r=await t.start(),cookie=cookieOf(r);
  assert.equal(t.stats.prepare,0);
  const html=await (await run(GUEST,null,cookie)).text();
  assert.match(html,opt.custom?/Personalización/:/Loja/);
  if(opt.custom)assert.doesNotMatch(html,/Hasta la puerta/);
  assert.match(html,/Solicitud recibida/);
 }
});
test("failed Prepare allows a fresh explicit TEST attempt without retrying the first one",async()=>{
 const t=await checkoutFixture();let n=0;
 const r=await t.start(async()=>{n++;throw Error("timeout")}),cookie=cookieOf(r);
 assert.equal(r.status,502);assert.equal(n,1);
 assert.match(await (await run(GUEST,null,cookie)).text(),/Iniciar otra compra TEST/);
 assert.equal((await run(GUEST,{action:"new-test"},cookie)).status,303);
 assert.equal((await (await t.start()).json()).resumed,true);
 assert.equal(t.stats.prepare,0);
});
test("network recovery rechecks only Confirm on the same reference",async()=>{
 const t=await checkoutFixture({city:"retiro"}),cookie=cookieOf(await t.start());let tries=0;
 const flaky=async(u,o)=>{if(++tries===1)throw Error("offline");return t.mock(u,o)};
 assert.equal((await run(t.callback(),null,cookie,origin,flaky)).status,303);
 assert.equal(t.read().status,"PAGO_CONFIRMADO");assert.equal(t.stats.prepare,1);assert.equal(tries,2);
 const result=await (await run(GUEST,null,cookie)).text();
 assert.match(result,/Retiro en Turi sin costo/);assert.doesNotMatch(result,/Hasta la puerta|Entrega orientativa|Envío: /);
});
test("persistent timeout stays pending, then only one concurrent confirmation can finish",async()=>{
 const t=await checkoutFixture(),cookie=cookieOf(await t.start());let attempts=0;
 assert.equal((await run(t.callback(),null,cookie,origin,async()=>{attempts++;throw Error("timeout")})).status,502);
 assert.equal(attempts,2);assert.equal(t.read().status,"PAGO_SOLICITADO");
 const check=()=>run(GUEST,{action:"reconcile"},cookie,origin,t.mock);
 assert.equal((await check()).status,409);assert.equal(t.stats.confirm,0);
 assert.match(await (await run(ADMIN_GUEST,null,admin)).text(),/Pagos por verificar/);
 assert.match(await (await run(GUEST,null,cookie)).text(),/Podrás volver a verificar en/);
 t.unlock();
 assert.equal((await run(t.callback(890),null,cookie,origin,t.mock)).status,409);
 const both=await Promise.all([check(),check()]);
 assert.deepEqual(both.map(r=>r.status).sort(),[303,409]);
 assert.equal(t.stats.prepare,1);assert.equal(t.stats.confirm,1);assert.equal(t.read().status,"PAGO_CONFIRMADO");
});
test("unmatched amount remains pending until administrator rechecks the same operation",async()=>{
 const t=await checkoutFixture(),cookie=cookieOf(await t.start());let attempts=0;
 assert.equal((await run(t.callback(),null,cookie,origin,async()=>{attempts++;return Response.json({statusCode:3,transactionStatus:"Approved",transactionId:871,clientTransactionId:t.stats.tx,amount:1,currency:"USD"})})).status,502);
 assert.equal(attempts,1);assert.equal(t.read().status,"PAGO_SOLICITADO");t.unlock();
 const check={action:"reconcile",id:t.read().id};
 assert.equal((await run(ADMIN_GUEST,check,cookie,origin,t.mock)).status,401);
 assert.equal((await run(ADMIN_GUEST,check,admin,origin,t.mock)).status,303);
 assert.equal(t.read().status,"PAGO_CONFIRMADO");assert.equal(t.stats.prepare,1);
});
test("discarded request cannot be approved and never calls Prepare",async()=>{
 const t=await checkoutFixture({access:"escaleras"}),first=await t.start(),cookie=cookieOf(first),result=await first.json();
 assert.equal((await run(GUEST,{action:"new-test"},cookie)).status,303);
 const approve={action:"approve",test:"yes",id:result.orderId,shipping:"0",services:"25"};
 assert.equal((await run(ADMIN_GUEST,approve,admin)).status,400);
 assert.equal(t.stats.prepare,0);
});
test("live mode blocks a pending check even when the original session was TEST",async()=>{
 const t=await checkoutFixture(),cookie=cookieOf(await t.start());
 const live={...env,PAYPHONE_MODE:"LIVE"};
 const r=await guestCheckout(req(t.callback(),null,cookie),live,get,t.mock);
 assert.equal(r.status,400);assert.equal(t.stats.confirm,0);
 assert.equal(t.read().status,"PAGO_SOLICITADO");
});

const allCookies=response=>response.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");
test("checkout can resume the same PayPhone form without another Prepare or a sliding expiry",async()=>{
 const {protectPrivateResponse}=await import("./payphone-public.mjs");
 const t=await checkoutFixture(),first=protectPrivateResponse(INTEGRATED,await t.start());
 const cookies=first.headers.getSetCookie(),cookie=allCookies(first),out=await first.json();
 assert.equal(cookies.length,2);
 assert.match(cookies[1],/^sm_resume_test=.+; Path=\/pedido\/invitado-prueba; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
 const before=t.read(),form={action:"resume",reference:t.stats.tx};
 const page=await run(GUEST,null,cookie),html=await page.text();
 assert.equal(page.headers.get("Cache-Control"),"no-store");
 assert.match(html,/Retomar pago con PayPhone TEST/);assert.match(html,/Consultar estado de mi pago/);
 assert.doesNotMatch(html,/paymentId=|sm_resume_test|new-test/);
 assert.ok(html.includes('name="reference" value="'+t.stats.tx+'"'));
 const replay=await t.start(t.mock,t.body,INTEGRATED,cookieOf(first));
 assert.equal((await replay.json()).next,GUEST);assert.equal(replay.headers.getSetCookie().length,1);
 for(let i=0;i<2;i++){
  const r=await run(GUEST,form,cookie,origin,t.mock);
  assert.equal(r.status,303);assert.equal(r.headers.get("Location"),out.next);
  assert.equal(r.headers.get("Referrer-Policy"),"origin");assert.equal(r.headers.has("Set-Cookie"),false);
 }
 assert.deepEqual(t.read(),before);assert.equal(t.stats.prepare,1);assert.equal(t.stats.confirm,0);
});
test("resume rejects mismatched session, tampering, stale tab, production and foreign origin",async()=>{
 const a=await checkoutFixture(),r=await a.start(),cookie=allCookies(r),form={action:"resume",reference:a.stats.tx};
 const b=await checkoutFixture(),other=await b.start();
 const bad=cookie.slice(0,-1)+(cookie.endsWith("a")?"b":"a");
 for(const c of [cookieOf(r),bad,cookie.replace(cookieOf(r),cookieOf(other))]){
  assert.doesNotMatch(await (await run(GUEST,null,c)).text(),/Retomar pago/);
  assert.equal((await run(GUEST,form,c)).status,409);
 }
 assert.equal((await run(GUEST,{...form,reference:b.stats.tx},cookie)).status,409);
 assert.equal((await run(GUEST,form,cookie,"https://example.invalid")).status,403);
 assert.equal((await guestCheckout(req(GUEST,form,cookie),{...env,PAYPHONE_MODE:"LIVE"},get,a.mock)).status,409);
 assert.equal(a.stats.prepare,1);assert.equal(b.stats.prepare,1);
});
test("expired form cannot restart payment, even after a repeated exit callback",async()=>{
 const t=await checkoutFixture();let exit;
 const first=await t.start((url,init)=>{exit=new URL(JSON.parse(init.body).cancellationUrl);return t.mock(url,init)});
 const cookie=allCookies(first),row=t.read(),clock=Date.now,start=clock(),again={action:"new-test",no_payment:"yes"};
 try{
  Date.now=()=>start+601000;
  assert.equal((await run(GUEST, {action:"resume",reference:t.stats.tx},cookie)).status,409);
  assert.doesNotMatch(await (await run(GUEST,null,cookie)).text(),/Retomar pago|new-test/);
  assert.equal((await run(GUEST,again,cookie)).status,409);
  for(let i=0;i<2;i++)assert.equal((await run(exit.pathname+exit.search,null,cookie)).status,303);
  assert.equal(t.read().updated_at,row.updated_at);
  Date.now=()=>start+901000;
  assert.match(await (await run(GUEST,null,cookie)).text(),/Intentar nuevamente/);
  assert.equal((await run(GUEST,{action:"new-test"},cookie)).status,409);
  const restart=await run(GUEST,again,cookie);
  assert.equal(restart.headers.get("Location"),"/pedido/compra-demo?nuevo=1&paso=entrega");
  assert.equal(t.stats.prepare,1);assert.equal(t.read().status,"PAGO_SOLICITADO");
 }finally{Date.now=clock}
});
test("a return with provider ID disables resume both during verification and after approval",async()=>{
 const t=await checkoutFixture(),cookie=allCookies(await t.start()),form={action:"resume",reference:t.stats.tx};
 assert.equal((await run(t.callback(),null,cookie,origin,async()=>{throw Error("timeout")})).status,502);
 const html=await (await run(GUEST,null,cookie)).text();
 assert.match(html,/Podrás volver a verificar en/);assert.doesNotMatch(html,/Retomar pago|new-test/);
 assert.equal((await run(GUEST,form,cookie,origin,t.mock)).status,409);
 t.unlock();
 assert.equal((await run(GUEST,{action:"reconcile"},cookie,origin,t.mock)).status,303);
 assert.equal(t.read().status,"PAGO_CONFIRMADO");
 assert.equal((await run(GUEST,form,cookie,origin,t.mock)).status,409);assert.equal(t.stats.prepare,1);
});
test("resume allows the PayPhone app form and skips unrecognized form URLs",async()=>{
 for(const path of ["/PayPhone/Index?paymentId=abc%2B123","/other?paymentId=abc","/Anonymous/Index?paymentId=a&paymentId=b"]){
  const t=await checkoutFixture(),url="https://pay.payphonetodoesposible.com"+path;
  const r=await t.start(async(_,init)=>{t.stats.tx=JSON.parse(init.body).clientTransactionId;return Response.json({paymentId:"fake",payWithPayPhone:url})});
  assert.equal(r.status,200);
  const result=await run(GUEST,{action:"resume",reference:t.stats.tx},allCookies(r),origin,t.mock);
  if(path.startsWith("/PayPhone/"))assert.equal(result.headers.get("Location"),url);
  else assert.equal(result.status,409);
 }
});

test("status reads are private, read-only and expose neither the link nor customer details",async()=>{
 const t=await checkoutFixture(),cookie=allCookies(await t.start()),before=t.read();
 const endpoint=GUEST+"?estado=1";
 assert.deepEqual(await (await run(endpoint)).json(),{phase:"closed"});
 const r=await run(endpoint,null,cookie,origin,t.mock);
 assert.equal(r.headers.get("Cache-Control"),"no-store");
 const state=await r.json();
 assert.deepEqual(Object.keys(state).sort(),["phase","seconds"]);
 assert.equal(state.phase,"resume");assert.ok(state.seconds>0&&state.seconds<=600);
 const html=await (await run(GUEST,null,cookie)).text();
 assert.match(html,/puedes volver ahora/);assert.doesNotMatch(html,/id="remaining"|15 minutos|10 minutos/);
 assert.deepEqual(t.read(),before);assert.equal(t.stats.prepare,1);assert.equal(t.stats.confirm,0);
 assert.equal((await run(t.callback(),null,cookie,origin,t.mock)).status,303);
 assert.deepEqual(await (await run(endpoint,null,cookie)).json(),{phase:"closed"});
});
test("verification timer leads to a check on the same transaction, never a second payment",async()=>{
 const t=await checkoutFixture(),cookie=allCookies(await t.start());
 await run(t.callback(),null,cookie,origin,async()=>{throw Error("timeout")});
 const poll=async()=> (await run(GUEST+"?estado=1",null,cookie,origin,t.mock)).json();
 assert.equal((await poll()).phase,"checking");
 const checking=await (await run(GUEST,null,cookie)).text();
 assert.match(checking,/role="timer"/);assert.doesNotMatch(checking,/value="reconcile"|Retomar pago/);
 t.unlock();
 assert.equal((await poll()).phase,"verify");
 const ready=await (await run(GUEST,null,cookie)).text();
 assert.match(ready,/Volver a verificar con PayPhone/);assert.doesNotMatch(ready,/value="resume"|new-test/);
 assert.equal(t.stats.confirm,0);assert.equal(t.stats.prepare,1);
});
test("pending UI counts down, pauses when hidden, reports offline errors and updates without posting",async()=>{
 const t=await checkoutFixture(),cookie=cookieOf(await t.start());
 const age=ms=>sqlite.prepare("UPDATE payphone_guest_test SET updated_at=? WHERE payment_reference=?").run(new Date(Date.now()-ms).toISOString(),t.stats.tx);
 age(890000);
 const page=await run(GUEST,null,cookie),html=await page.text();
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const digest=createHash("sha256").update(script).digest("base64");
 assert.ok(page.headers.get("Content-Security-Policy").includes("script-src 'sha256-"+digest+"'"));
 const note={},clock={},box={dataset:{phase:"waiting",seconds:"10"},addEventListener(){}};
 let tick,click,now=0,offline=false,requests=0,destination;
 const link={pathname:GUEST,addEventListener(name,fn){click=fn}};
 const elements={"payment-state":box,"status-note":note,remaining:clock,"check-state":link};
 const document={getElementById:key=>elements[key],addEventListener(){},hidden:false};
 const fetch=async(path,init)=>{
  requests++;assert.equal(path,GUEST+"?estado=1");assert.ok(!init.method);
  if(offline)throw Error("offline");
  return run(path,null,cookie,origin,t.mock);
 };
 runInNewContext(script,{document,window:{AbortSignal,fetch,addEventListener(){}},location:{replace:path=>destination=path},
  Date:{now:()=>now},fetch,AbortSignal,setInterval:fn=>tick=fn},{timeout:1000});
 assert.equal(clock.textContent,"0:10");
 now=5000;tick();assert.equal(clock.textContent,"0:05");
 document.hidden=true;now=11000;tick();assert.equal(requests,0);
 document.hidden=false;offline=true;await tick();
 assert.match(note.textContent,/conexión/);assert.equal(destination,undefined);
 offline=false;await click({preventDefault(){}});
 assert.match(note.textContent,/Estado actualizado/);
 age(901000);now+=11000;await tick();
 assert.equal(destination,GUEST);assert.equal(t.stats.prepare,1);assert.equal(t.stats.confirm,0);
 const retry=await (await run(GUEST,null,cookie)).text();
 assert.match(retry,/Volver a mi compra/);assert.match(retry,/name="no_payment" value="yes" required/);
 assert.doesNotMatch(retry,/id="remaining"/);
});

test("confirmed payment offers the private PDF first and native printing second",async()=>{
 const t=await checkoutFixture(),cookie=cookieOf(await t.start());
 const hidden=await run(GUEST+"?comprobante=unknown",null,cookie);
 assert.equal(hidden.status,404);
 assert.equal((await run(t.callback(),null,cookie,origin,t.mock)).status,303);
 const html=await (await run(GUEST,null,cookie)).text();
 const link=html.match(/href="([^"]+\?comprobante=[a-f0-9]{64})" download="Supermuebles-TEST-871.pdf"/)[1];
 assert.ok(html.includes("Guardar como PDF</a>")&&html.indexOf("Guardar como PDF</a>")<html.indexOf(">Imprimir</button>"));
 assert.match(html,/@page\{size:A4/);assert.match(html,/\.receipt-track[^{}]+\{break-inside:avoid/);
 const before=t.read(),pdf=await run(link,null,cookie,origin,t.mock);
 assert.equal(pdf.status,200);assert.equal(pdf.headers.get("Content-Type"),"application/pdf");
 assert.equal(pdf.headers.get("Content-Disposition"),'attachment; filename="Supermuebles-TEST-871.pdf"');
 assert.match(pdf.headers.get("Cache-Control"),/no-store/);
 const document=await pdf.text();
 assert.match(document,/^%PDF-1.4/);assert.match(document,/\/Count 1 /);assert.match(document,/\(\$360\.00\)/);
 assert.ok(document.includes(t.stats.tx));assert.doesNotMatch(document,/example.invalid|sm_guest_test|test-token/);
 assert.deepEqual(t.read(),before);assert.equal(t.stats.prepare,1);assert.equal(t.stats.confirm,1);
 assert.equal((await run(link)).status,404);
 assert.equal((await run(link+"0",null,cookie)).status,404);
 const other=await checkoutFixture(),otherCookie=cookieOf(await other.start());
 assert.equal((await run(other.callback(779),null,otherCookie,origin,other.mock)).status,303);
 assert.equal((await run(link,null,otherCookie)).status,404);
});
test("PDF preserves products across page breaks and escapes special characters",async()=>{
 const {receiptPDF}=await import("./receipt-pdf.mjs");
 const lines=Array.from({length:30},(_,i)=>({qty:1,model:"Item-"+String(i).padStart(2,"0"),variant:"Sillón (A) \\ B",unit:10000,line:10000}));
 const make=n=>receiptPDF({ref:"DEMO-01234",stage:0,mode:"retiro",total:n*10000,merchandise:n*10000,shipping:0,extras:0,tax:{base:n*10000,tax:0},date:"2026-12-26T13:30:00Z",lines:lines.slice(0,n)});
 for(const n of [1,10,11,16,30]){
  const pdf=make(n),xref=Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(xref,xref+4),"xref");assert.equal(pdf.length,Buffer.byteLength(pdf));
  assert.equal((pdf.match(/Item-\d\d/g)||[]).length,n);
  assert.equal((pdf.match(/Seguimiento de prueba/g)||[]).length,1);
  assert.equal((pdf.match(/\/Type \/Page /g)||[]).length,n<=10?1:n<=26?2:3);
  assert.match(pdf,/Simulaci\\363n completada/);assert.doesNotMatch(pdf,/Pago TEST confirmado/);
  assert.ok(pdf.includes("Sill\\363n \\050A\\051 \\134 B"));
 }
});
