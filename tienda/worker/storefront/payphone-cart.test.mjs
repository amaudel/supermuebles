import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac,createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {cartTest,calculateCart,extractCatalog,enhanceCheckout} from "./payphone-cart.mjs";
const origin="https://supermuebles-cuenca.andresdelgado1984.workers.dev";
const start=origin+"/api/admin/payphone-carrito";
const ret=origin+"/pago/resultado";
const env={ADMIN_CODE:"test-admin",PAYPHONE_TOKEN:"fake-token",PAYPHONE_STORE_ID:"fake-store",DB:{prepare(sql){assert.match(sql,/SELECT id FROM admin_users/);return{bind(){return{async first(){return{id:"fake-admin"}}}}}}}};
const exp=Math.floor(Date.now()/1000)+600,email="test@example.invalid";
const sig=createHmac("sha256",env.ADMIN_CODE).update("admin."+exp+"."+email).digest("hex");
const ca="sm_admin="+exp+"."+Buffer.from(email).toString("base64url")+"."+sig;
const html=readFileSync(new URL("./checkout-original.html",import.meta.url),"utf8"),catalog=extractCatalog(html);
const getCatalog=async()=>catalog,payload={mode:"retiro",purchaseType:"piezas",items:[["5-1",2]],total:36000};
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
test("real Prepare and Confirm contract mocked, signed amount and no writes",async()=>{
 let txn,calls=0;
 const provider=async(url,opt)=>{calls++;const data=JSON.parse(opt.body);
 if(url.endsWith("/Prepare")){txn=data.clientTransactionId;assert.equal(data.amount,36000);assert.equal(data.amountWithTax+data.tax,36000);assert.equal(data.reference,"SUPERMUEBLES - CARRITO TEST");return Response.json({paymentId:"test",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});}
 assert.equal(data.clientTxId,txn);return Response.json({transactionId:123,clientTransactionId:txn,amount:36000,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 const p=await cartTest(req(),env,getCatalog,provider);assert.equal(p.status,303);
 const cookie=p.headers.get("set-cookie").split(";")[0];assert.match(cookie,/^sm_pp_cart=/);
 assert.equal((await cartTest(req(payload,{cookie:ca+"; "+cookie}),env,getCatalog,provider)).status,409);
 const url=ret+"?id=123&clientTransactionId="+txn;
 assert.equal((await cartTest(new Request(url),env,getCatalog,provider)).status,400);
 const ok=await cartTest(new Request(url,{headers:{cookie}}),env,getCatalog,provider);
 assert.equal(ok.status,200);assert.match(await ok.text(),/360.00 USD/);assert.equal(calls,2);
 const repeat=await cartTest(new Request(url,{headers:{cookie:ok.headers.get("set-cookie").split(";")[0]}}),env,getCatalog,provider);assert.equal(repeat.status,200);assert.equal(calls,2);
});
test("mismatched provider amount does not approve",async()=>{
 let txn;const provider=async(url,opt)=>{if(url.endsWith("/Prepare")){txn=JSON.parse(opt.body).clientTransactionId;return Response.json({paymentId:"test",payWithCard:"https://pay.payphonetodoesposible.com/Anonymous/Index?paymentId=test"});}
 return Response.json({transactionId:123,clientTransactionId:txn,amount:1,currency:"USD",statusCode:3,transactionStatus:"Approved"});};
 const p=await cartTest(req(),env,getCatalog,provider);const cookie=p.headers.get("set-cookie").split(";")[0];
 const out=await cartTest(new Request(ret+"?id=123&clientTransactionId="+txn,{headers:{cookie}}),env,getCatalog,provider);
 assert.equal(out.status,502);assert.doesNotMatch(await out.text(),/TEST aprobado/);
});
test("actual HTML updates checkout only, hashes executable script and allows only known payment host",async()=>{
 const out=await enhanceCheckout(html),script=out.match(/<script>([\s\S]*?)<\/script>/)[1];
 assert.match(out,/form-action 'self' https:\/\/pay.payphonetodoesposible.com/);
 assert.match(out,/action="\/api\/admin\/payphone-carrito"/);
 assert.ok(out.includes("sha256-"+createHash("sha256").update(script).digest("base64")));
 assert.ok(script.includes("ppEligible"));
 assert.doesNotThrow(()=>new Function(script));
});
