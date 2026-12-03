const {chromium}=require("playwright"),assert=require("node:assert/strict");
const host=process.env.ORIGIN||"http://127.0.0.1:16663",base=host+"/pedido/prueba-milton";
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM,args:["--no-sandbox",...(!process.env.ORIGIN?["--host-resolver-rules=MAP supermuebles-cuenca.andresdelgado1984.workers.dev 127.0.0.1"]:[])],...(process.env.ORIGIN?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
try{
for(const [width,height] of [[390,844],[1440,900]]){
 const p=await b.newPage({ignoreHTTPSErrors:!!process.env.ORIGIN,viewport:{width,height},reducedMotion:"reduce"});p.setDefaultTimeout(12000);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 const go=async(path)=>{const r=await p.goto(host+path,{waitUntil:"domcontentloaded"});assert.equal(r.status(),200,path);await p.locator("#sm-demo-cart").waitFor({state:"visible"});};
 await go("/");
 assert.equal(await p.locator(".hero-video").first().getAttribute("poster"),"/img/fabrica-poster-4.jpg");
 assert.ok(await p.locator(".sm-hero-catalog").isVisible());
 assert.equal(await p.locator(".sm-header .sm-logo use").getAttribute("href"),"/img/logo.svg#logo");
 await go("/catalogo");
 assert.equal(await p.locator("[data-sm-demo-ficha]").count(),7);
 assert.equal(await p.getByText("Solo cotización",{exact:true}).count(),12);
 if(width===390)assert.ok((await p.locator("#catalog li").first().boundingBox()).y<650);
 await go("/salas");assert.equal(await p.locator("[data-sm-demo-ficha]").count(),4);
 await go("/comedores");assert.equal(await p.locator("[data-sm-demo-ficha]").count(),3);
 await p.locator("#comedor-gabriela [data-sm-demo-ficha]").click();
 await p.waitForURL(base+"/ficha/comedor-gabriela");
 const btn=p.getByRole("button",{name:"Agregar Comedor Gabriela · Tablero de porcelanato",exact:true});
 assert.ok((await btn.innerText()).includes("Agregar"));await btn.click();
 await go("/dormitorios");await p.getByRole("link",{name:"Carrito de prueba: 1 artículo",exact:true}).waitFor();
 if(width===390){await p.locator(".sm-mobile-menu summary").click();await p.locator(".sm-mobile-menu a[href='/a-medida']").waitFor();await p.keyboard.press("Escape");assert.equal(await p.locator(".sm-mobile-menu").getAttribute("open"),null);}
 await p.locator("#sm-demo-cart").click();await p.waitForURL(base+"/carrito");
 await p.locator("#review").click();await p.waitForURL(base+"/checkout");
 assert.equal(await p.locator("#delivery-options").isVisible(),false);
 assert.ok(await p.locator("#order").isDisabled());
 await p.locator("#delivery-city").selectOption("quito");
 assert.equal(await p.locator("#sector").isVisible(),false);
 await p.locator("#delivery-options > summary").click();await p.locator("#sector").fill("Norte de prueba");
 assert.equal(await p.locator("#rate-panel").isVisible(),false);
 await p.locator("#order").click();await p.locator("#quote-accept").click();
 assert.match(await p.locator("#sim-amount").innerText(),/1.870/);
 await p.keyboard.press("Escape");await p.locator("#payment").waitFor({state:"hidden"});
 assert.equal(await p.evaluate(()=>document.activeElement.id),"pay");
 await p.locator("#edit-order").click();
 assert.equal(await p.locator("#sector").inputValue(),"Norte de prueba");
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.deepEqual(errors,[]);
 await p.close();
}
console.log("OK: cabecera común, carrito y fichas por categoría, portada/filtros, entrega gradual, foco del pago y borrador en móvil y escritorio");
}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
