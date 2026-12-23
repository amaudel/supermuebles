import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac,createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {cartTest,calculateCart,extractCatalog,enhanceCheckout} from "./payphone-cart.mjs";
const origin="https://supermuebles-cuenca.andresdelgado1984.workers.dev";
const start=origin+"/api/admin/payphone-carrito";
const ret=origin+"/pago/resultado";
const sqlite=new DatabaseSync(":memory:");
sqlite.exec("CREATE TABLE admin_users(id TEXT,email TEXT,active INTEGER,role TEXT DEFAULT 'admin'); INSERT INTO admin_users(id,email,active) VALUES('fake-admin','test@example.invalid',1);");
sqlite.exec(readFileSync(new URL("./payphone-test-orders.sql",import.meta.url),"utf8"));
const db={prepare(sql){const stm=sqlite.prepare(sql);return{bind(...args){return{async first(){return stm.get(...args)||null},async run(){return{meta:stm.run(...args)}},async all(){return{results:stm.all(...args)}}}}}}};
const env={ADMIN_CODE:"test-admin",PAYPHONE_TOKEN:"fake-token",PAYPHONE_STORE_ID:"fake-store",DB:db};
const exp=Math.floor(Date.now()/1000)+600,email="test@example.invalid";
const sig=createHmac("sha256",env.ADMIN_CODE).update("admin."+exp+"."+email).digest("hex");
const ca="sm_admin="+exp+"."+Buffer.from(email).toString("base64url")+"."+sig;
const html=readFileSync(new URL("./checkout-original.html",import.meta.url),"utf8"),catalog=extractCatalog(html);
const getCatalog=async()=>catalog,payload={mode:"retiro",purchaseType:"piezas",items:[["5-1",2]],total:36000,orderKey:"dddccccc-1234-4abc-8abc-012345678900"};
const req=(data=payload,opts={})=>new Request(start,{method:"POST",headers:{cookie:opts.cookie??ca,origin:opts.origin??origin,"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({test:opts.test??"yes",cart:JSON.stringify(data)})});
const noCall=()=>{throw Error("unexpected external call")};
test("server catalog calculates two quantities and includes IVA",()=>{
 assert.deepEqual(calculateCart(catalog,payload),{total:36000,base:31304,tax:4696,exempt:0});
 for(const p of [{...payload,total:1},{...payload,mode:"envio"},{...payload,purchaseType:"juego"},{...payload,items:[["4-1",1]],total:22000},{...payload,items:[["3-1",1]],total:73000},{...payload,items:[["5-1",1],["5-1",1]]},{...payload,items:[["05-1",2]]},{...payload,items:[["5-1",-2]]}])assert.throws(()=>calculateCart(catalog,p));
});
test("cannot access without admin, same origin and explicit TEST",async()=>{
 assert.equal((await cartTest(req(payload,{cookie:""}),env,getCatalog,noCall)).status,401);
 assert.equal((await cartTest(req(payload,{origin:"https://example.invalid"}),env,getCatalog,noCall)).status,403);
 assert.equal((await cartTest(req(payload,{test:"no"}),env,getCatalog,noCall)).status,400);
 assert.equal((await cartTest(req({...payload,total:999}),env,getCatalog,noCall)).status,400);
 assert.equal(await cartTest(new Request(origin+"/catalogo"),env,getCatalog,noCall),null);
});
test("Prepare and Confirm persist same TEST row; no duplicate",async()=>{
 let txn,calls=0;
 const provider=async(url,opt)=>{calls++;const data=JSON.parse(opt.body);
 if(url.endsWith("/Prepare")){txn=data.clientTransactionId;assert.equal(data.amount,36000);assert.equal(data.amountWithTax+data.tax,36000);assert.equal(data.reference,"SUPERMUEBLES - CARRITO TEST");return Response.json({paymentId:"test",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});}
 assert.equal(data.clientTxId,txn);return Response.json({transactionId:123,clientTransactionId:txn,amount:36000,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 const p=await cartTest(req(),env,getCatalog,provider);assert.equal(p.status,303);
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM payphone_test_orders_v2").get().n,1);
 const cookie=p.headers.get("set-cookie").split(";")[0];assert.match(cookie,/^sm_pp_cart=/);
 assert.equal((await cartTest(req(payload,{cookie:ca+"; "+cookie}),env,getCatalog,provider)).status,409);
 const url=ret+"?id=123&clientTransactionId="+txn;
 assert.equal((await cartTest(new Request(url),env,getCatalog,provider)).status,400);
 const ok=await cartTest(new Request(url,{headers:{cookie}}),env,getCatalog,provider);
 assert.equal(ok.status,200);assert.match(await ok.text(),/360.00 USD/);assert.equal(calls,2);const row=sqlite.prepare("SELECT status,provider_transaction_id,total_cents FROM payphone_test_orders_v2 WHERE payment_reference=?").get(txn);assert.deepEqual({...row},{status:"PAGO_CONFIRMADO",provider_transaction_id:123,total_cents:36000});
 const repeat=await cartTest(new Request(url,{headers:{cookie:ok.headers.get("set-cookie").split(";")[0]}}),env,getCatalog,provider);assert.equal(repeat.status,200);assert.equal(calls,2);
});
test("mismatched provider amount does not approve",async()=>{
 let txn;const provider=async(url,opt)=>{if(url.endsWith("/Prepare")){txn=JSON.parse(opt.body).clientTransactionId;return Response.json({paymentId:"test",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});}
 return Response.json({transactionId:123,clientTransactionId:txn,amount:1,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 const p=await cartTest(req({...payload,orderKey:"dddccccc-1234-4abc-8abc-012345678901"}),env,getCatalog,provider);const cookie=p.headers.get("set-cookie").split(";")[0];
 const out=await cartTest(new Request(ret+"?id=123&clientTransactionId="+txn,{headers:{cookie}}),env,getCatalog,provider);
 assert.equal(out.status,502);assert.doesNotMatch(await out.text(),/TEST aprobado/);assert.equal(sqlite.prepare("SELECT status FROM payphone_test_orders_v2 WHERE payment_reference=?").get(txn).status,"PAGO_SOLICITADO");
});
test("actual HTML updates checkout only, hashes executable script and allows only known payment host",async()=>{
 const out=await enhanceCheckout(html),script=out.match(/<script>([\s\S]*?)<\/script>/)[1];
 assert.match(out,/form-action 'self' https:\/\/pay.payphonetodoesposible.com/);
 assert.match(out,/action="\/api\/admin\/payphone-carrito"/);
 assert.ok(out.includes("sha256-"+createHash("sha256").update(script).digest("base64")));
 assert.ok(script.includes("ppEligible"));
 assert.doesNotThrow(()=>new Function(script));
});
test("provider cancellation persists cancelled exactly once and never confirms",async()=>{
 let txn,calls=0;
 const f=async(url,opt)=>{calls++;if(url.endsWith("/Prepare")){txn=JSON.parse(opt.body).clientTransactionId;return Response.json({paymentId:"test",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});}return Response.json({transactionId:456,clientTransactionId:txn,statusCode:2,transactionStatus:"Canceled"});};
 const p=await cartTest(req({...payload,orderKey:"dddccccc-1234-4abc-8abc-012345678902"}),env,getCatalog,f);assert.equal(p.status,303);
 const c=p.headers.get("set-cookie").split(";")[0],url=ret+"?id=456&clientTransactionId="+txn;
 const out=await cartTest(new Request(url,{headers:{cookie:c}}),env,getCatalog,f);assert.equal(out.status,200);assert.match(await out.text(),/TEST cancelado/);
 assert.equal(sqlite.prepare("SELECT status FROM payphone_test_orders_v2 WHERE payment_reference=?").get(txn).status,"PAGO_CANCELADO");
 const repeat=await cartTest(new Request(url,{headers:{cookie:c}}),env,getCatalog,f);assert.equal(repeat.status,200);assert.equal(calls,2);
});
test("concurrent callbacks only one Confirm; final status remains safe",async()=>{
 let txn,confirmCalls=0,unblock;const pending=new Promise(resolve=>unblock=resolve);
 const f=async(url,opt)=>{if(url.endsWith("/Prepare")){txn=JSON.parse(opt.body).clientTransactionId;return Response.json({paymentId:"test",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});}
 confirmCalls++;await pending;return Response.json({transactionId:789,clientTransactionId:txn,amount:36000,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 const p=await cartTest(req({...payload,orderKey:"dddccccc-1234-4abc-8abc-012345678903"}),env,getCatalog,f);const cookie=p.headers.get("set-cookie").split(";")[0],url=ret+"?id=789&clientTransactionId="+txn;
 const a=cartTest(new Request(url,{headers:{cookie}}),env,getCatalog,f);
 // Resolve after the first callback claimed the row; second callback exits without issuing Confirm.
 while(!confirmCalls)await new Promise(r=>setImmediate(r));
 const b=await cartTest(new Request(url,{headers:{cookie}}),env,getCatalog,f);assert.equal(b.status,502);assert.equal(confirmCalls,1);
 unblock();assert.equal((await a).status,200);assert.equal(sqlite.prepare("SELECT status FROM payphone_test_orders_v2 WHERE payment_reference=?").get(txn).status,"PAGO_CONFIRMADO");
});
test("PayPhone X without transaction ID persists interruption only, forged returns rejected",async()=>{
 let cancelUrl,txn,calls=0;
 const f=async(url,opt)=>{calls++;assert.match(url,/Prepare$/);const body=JSON.parse(opt.body);cancelUrl=body.cancellationUrl;txn=body.clientTransactionId;return Response.json({paymentId:"test",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});};
 const pay=await cartTest(req({...payload,orderKey:"dddccccc-1234-4abc-8abc-012345678904"}),env,getCatalog,f);
 assert.equal(pay.status,303);assert.match(cancelUrl,/cancelCart=1&ref=CART[a-f0-9]{24}&proof=[a-f0-9]{64}/);
 const cookie=pay.headers.get("set-cookie").split(";")[0];
 assert.equal((await cartTest(new Request(cancelUrl),env,getCatalog,noCall)).status,400);
 const fake=new URL(cancelUrl);fake.searchParams.set("proof","0".repeat(64));
 assert.equal((await cartTest(new Request(fake,{headers:{cookie}}),env,getCatalog,noCall)).status,400);
 assert.equal(sqlite.prepare("SELECT interrupted_at FROM payphone_test_orders_v2 WHERE payment_reference=?").get(txn).interrupted_at,null);
 const providerReturn=new URL(cancelUrl);providerReturn.searchParams.set("id","0");providerReturn.searchParams.set("clientTransactionId",txn);const real=await cartTest(new Request(providerReturn,{headers:{cookie}}),env,getCatalog,noCall);assert.equal(real.status,200);assert.match(await real.text(),/sin confirmar el pago/);
 const row=sqlite.prepare("SELECT status,interrupted_at,provider_transaction_id FROM payphone_test_orders_v2 WHERE payment_reference=?").get(txn);
 assert.equal(row.status,"PAGO_SOLICITADO");assert.ok(row.interrupted_at);assert.equal(row.provider_transaction_id,null);assert.equal(calls,1);
});
test("forged provider ID never changes paid order",async()=>{
 const row=sqlite.prepare("SELECT payment_reference,provider_transaction_id FROM payphone_test_orders_v2 WHERE status='PAGO_CONFIRMADO' LIMIT 1").get();
 const fake=await cartTest(new Request(ret+"?id=999&clientTransactionId="+row.payment_reference),env,getCatalog,noCall);
 assert.equal(fake.status,400);assert.equal(sqlite.prepare("SELECT status FROM payphone_test_orders_v2 WHERE payment_reference=?").get(row.payment_reference).status,"PAGO_CONFIRMADO");
});
