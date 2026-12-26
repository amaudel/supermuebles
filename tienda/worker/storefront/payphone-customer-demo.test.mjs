import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash,createHmac} from "node:crypto";
import {readFileSync} from "node:fs";
import {extractCatalog} from "./payphone-cart.mjs";
import {loadCatalog,applyCatalogHTML} from "./payphone-catalog.mjs";
import {readinessReport,DEFAULT_POLICY} from "./payphone-readiness.mjs";
import {SPECS_ADMIN,specsAdmin} from "./payphone-specs.mjs";
import {customerDemo,cartLines,demoQuote,DEMO,DEMO_API,preCheckoutUX,publicPriceMap} from "./payphone-customer-demo.mjs";
import {DEFAULT} from "./payphone-settings.mjs";
const html=readFileSync("checkout-original.html","utf8"),base=extractCatalog(html),o="https://supermuebles-cuenca.andresdelgado1984.workers.dev",settings={...DEFAULT,freeShipping:true,revision:"qa"};
const payload={action:"quote",items:[["5-1",1]],city:"guayaquil",service:"puerta",access:"planta",profile:"demo1",address:"domicilio1",custom:false};
const sqlite=new DatabaseSync(":memory:");sqlite.exec("CREATE TABLE admin_users(id TEXT,email TEXT,active INTEGER,role TEXT DEFAULT 'admin'); INSERT INTO admin_users(id,email,active) VALUES('a','fake@example.invalid',1); CREATE TABLE orders(id TEXT); CREATE TABLE payphone_test_delivery_settings(id INTEGER,revision TEXT,config TEXT,updated_at TEXT)");
sqlite.prepare("INSERT INTO payphone_test_delivery_settings VALUES(1,?,?,?)").run("qa",JSON.stringify(settings),"now");
const db={prepare(sql){const st=sqlite.prepare(sql),ops=(...a)=>({async first(){return st.get(...a)||null},async run(){return {meta:st.run(...a)}},async all(){return{results:st.all(...a)}}});return {...ops(),bind:ops}}};
const env={DB:db,ADMIN_CODE:"fixture-only"},get=()=>loadCatalog(db,base);
const req=(p,b,origin=o)=>new Request(o+p,{method:b?"POST":"GET",headers:{origin,"Content-Type":"application/json"},...(b?{body:JSON.stringify(b)}:{})});
test("anonymous checkout renders customer path, honest test banner, real logo and CSP-valid script",async()=>{const r=await customerDemo(req(DEMO),env,get);assert.equal(r.status,200);assert.equal(r.headers.get("Referrer-Policy"),"origin","Payphone must receive the registered site origin when the browser navigates to the gateway");const t=await r.text(),s=t.match(/<script>([\s\S]*?)<\/script>/)[1];assert.match(t,/sin crear una cuenta/);assert.match(t,/\/img\/logo.svg#logo/);assert.doesNotMatch(t,/action="\/api\/admin/);assert.doesNotThrow(()=>new Function(s));assert.match(r.headers.get("Content-Security-Policy"),new RegExp("sha256-"+createHash("sha256").update(s).digest("base64").replace(/[+\/]/g,"\\$&")));});
test("free standard shipping in named cities and pickup, no fictional surcharge",async()=>{for(const city of ["cuenca","quito","guayaquil","retiro"]){const q=await demoQuote(await get(),settings,DEFAULT_POLICY,{...payload,city});assert.equal(q.shipping,0);assert.equal(q.total,18000);assert.equal(q.extras,0);assert.equal(q.etaConfirmed,false);}});
test("special service blocks payment but retains free shipping",async()=>{for(const patch of [{service:"armado"},{access:"escaleras"},{custom:true}]){const q=await demoQuote(await get(),settings,DEFAULT_POLICY,{...payload,...patch});assert.equal(q.available,false);assert.equal(q.shipping,0);assert.equal(q.total,null);assert.equal(q.extras,null);}});
test("server rejects spoofed prices, invalid or duplicate SKU, excessive quantity and private data",async()=>{const c=await get();assert.throws(()=>cartLines(c,[["05-1",1]]));assert.throws(()=>cartLines(c,[["5-1",1],["5-1",2]]));assert.throws(()=>cartLines(c,[["5-1",100]]));assert.throws(()=>cartLines(c,[["4-1",1]]));assert.equal(cartLines(c,[["5-1",2]]).merchandise,36000);assert.equal((await customerDemo(req(DEMO_API,{...payload,total:1}),env,get)).status,400);assert.equal((await customerDemo(req(DEMO_API,{...payload,name:"Ejemplo"}),env,get)).status,400);assert.equal((await customerDemo(req(DEMO_API,payload,"https://otro.invalid"),env,get)).status,403);});
test("quote and simulated receipt use one server total; no provider, orders, email or personal data storage",async()=>{let r=await customerDemo(req(DEMO_API,payload),env,get);assert.equal(r.status,200);const q=await r.json();assert.equal(q.total,18000);r=await customerDemo(req(DEMO_API,{...payload,action:"simulate",quote:q.quote,consent:true}),env,get);assert.equal(r.status,200);const receipt=await r.json();assert.equal(receipt.total,q.total);assert.equal(receipt.providerConfirmed,false);assert.equal(receipt.emailSent,false);assert.match(receipt.receipt,/^DEMO-/);assert.equal(sqlite.prepare("SELECT count(*) n FROM orders").get().n,0);assert.equal((await customerDemo(req(DEMO_API,{...payload,action:"simulate",quote:q.quote,consent:false}),env,get)).status,409);assert.equal((await customerDemo(req(DEMO_API,{...payload,items:[["5-1",2]],action:"simulate",quote:q.quote,consent:true}),env,get)).status,409);});
test("all buyer paths advertise free shipping and unit pricing; scripts valid",async()=>{const c=await get(),a=await applyCatalogHTML(html,c),out=await preCheckoutUX(a,settings),s=out.match(/<script>([\s\S]*?)<\/script>/)[1];assert.match(s,/Gratis · /);assert.match(s,/\/pedido\/compra-demo/);assert.match(s,/por confirmar/);assert.doesNotThrow(()=>new Function(s));assert.ok(publicPriceMap(c)["comedor-gabriela"]);});
test("commercial specs need admin, completeness and catalog revision; readiness remains blocked",async()=>{assert.equal((await specsAdmin(req(SPECS_ADMIN),env,get)).status,401);const exp=Math.floor(Date.now()/1000)+600,email="fake@example.invalid",sig=createHmac("sha256","fixture-only").update("admin."+exp+"."+email).digest("hex"),cookie="sm_admin="+exp+"."+Buffer.from(email).toString("base64url")+"."+sig;const f={sku:"5-1",revision:"initial",catalogRevision:"initial",test:"yes",confirmed:"yes",dimensions:"",finish:"Muestra de prueba",includes:"Una silla",leadTime:"Ejemplo de plazo"};const post=x=>new Request(o+SPECS_ADMIN,{method:"POST",headers:{cookie,origin:o},body:new URLSearchParams(x)});assert.equal((await specsAdmin(post(f),env,get)).status,400);assert.equal((await specsAdmin(post({...f,dimensions:"Medida ficticia validada"}),env,get)).status,303);const c=await get();assert.equal(c[5].items[1].specs.confirmed,true);assert.equal(readinessReport(c,settings,DEFAULT_POLICY,env).ready,false);});
test("cart adds new furniture only through the catalog link",async()=>{
 const r=await customerDemo(req(DEMO),env,get),t=await r.text();
 assert.match(t,/<a id="continue-shopping" class="subtle-link" href="\/catalogo">/);
 assert.doesNotMatch(t,/id="(?:additem|add)"|class="more-items"|\$\("add"\)/);
 assert.match(t,/id="cart-next"/);
 assert.match(t,/cart\.set\(v\.sku,n\);save\(\);updateCartTotals\(\)/);
 assert.match(t,/cart\.delete\(v\.sku\);save\(\);renderCart\(\)/);
 assert.match(t,/localStorage\.getItem\(shared\)/);
});

test("all three checkout steps are semantic buttons with guarded navigation and shared review",async()=>{
 const r=await customerDemo(req(DEMO),env,get),t=await r.text();
 for(let i=1;i<=3;i++)assert.match(t,new RegExp('<button type="button" id="step'+i+'"[^>]*aria-controls="stage'+i+'"'));
 assert.match(t,/if\(!cart\.size\)\{setStage\(1\);err\(/);
 assert.match(t,/selecciona la ciudad de entrega/);
 assert.match(t,/if\(n<stage\)\{editStep\(n\);return\}/);
 assert.match(t,/quote=await call\("quote"\)/);
 assert.match(t,/function editStep\(n\)\{quote=null;clearReceipt\(\)/);
});

test("simulated receipt for factory pickup carries the pickup mode without a payment",async()=>{
 const pickup={...payload,city:"retiro"};
 const result=await customerDemo(req(DEMO_API,pickup),env,get);assert.equal(result.status,200);const q=await result.json();
 assert.equal(q.mode,"retiro");
 const response=await customerDemo(req(DEMO_API,{...pickup,action:"simulate",quote:q.quote,consent:true}),env,get);
 assert.equal(response.status,200);const receipt=await response.json();
 assert.equal(receipt.mode,"retiro");assert.equal(receipt.providerConfirmed,false);assert.equal(receipt.emailSent,false);assert.equal(sqlite.prepare("SELECT count(*) n FROM orders").get().n,0);
});

test("other city requires a known fixture, not a free-form address or a direct charge",async()=>{
 const other={...payload,city:"otro"};
 for(const destination of [undefined,"","private address","constructor",["loja"]]){
  assert.equal((await customerDemo(req(DEMO_API,{...other,destination}),env,get)).status,400);
 }
 const data={...other,destination:"loja"};
 const q=await demoQuote(await get(),settings,DEFAULT_POLICY,data);
 assert.equal(q.city,"Loja");assert.match(q.fixture.address,/Loja/);
 assert.equal(q.available,false);assert.equal(q.total,null);assert.equal(q.shipping,null);
 assert.equal((await customerDemo(req(DEMO_API,{...data,action:"simulate",consent:true,quote:q.quote}),env,get)).status,409);
});
test("pickup ignores any previously selected delivery services and access",async()=>{
 const q=await demoQuote(await get(),settings,DEFAULT_POLICY,{...payload,city:"retiro",service:"armado",access:"escaleras"});
 assert.equal(q.available,true);assert.equal(q.service,"Retiro en fábrica");assert.equal(q.access,null);
 assert.equal(q.shipping,0);assert.equal(q.extras,0);assert.equal(q.total,18000);
});

test("simulation download is a PDF marked as unpaid with the quote total and simulation reference",async()=>{
 const q=await (await customerDemo(req(DEMO_API,payload),env,get)).json();
 const r=await (await customerDemo(req(DEMO_API,{...payload,action:"simulate",quote:q.quote,consent:true}),env,get)).json();
 const pdf=Buffer.from(r.pdf,"base64").toString("ascii");
 assert.match(pdf,/^%PDF-1.4/);
 assert.ok(pdf.includes(r.receipt)&&pdf.includes("$"+(q.total/100).toFixed(2)));
 assert.match(pdf,/Sin transacci\\363n de PayPhone/);assert.doesNotMatch(pdf,/Pago TEST confirmado/);
 assert.equal(r.providerConfirmed,false);assert.equal(r.emailSent,false);
});
