const {chromium}=require("playwright"),assert=require("node:assert/strict");
const host="http://127.0.0.1:16663",base=host+"/pedido/prueba-milton";
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM,args:["--no-sandbox"]});
try{
for(const width of (process.env.WIDTHS||"360,390,768,1024,1440,1920").split(",").map(Number)){
 if(width===1920&&!process.env.WIDTHS)await new Promise(resolve=>setTimeout(resolve,61000));
 const height=width<500?844:940;
 const p=await b.newPage({viewport:{width,height},reducedMotion:"reduce"});p.setDefaultTimeout(6000);
 // Wrangler emulate the canonical host locally. Keep every network request on loopback.
 await p.route("**/*",async route=>{
   const req=route.request();
   if(!req.url().startsWith(host+"/"))return route.abort();
   if(req.url()===host+"/api/compra-demo/payphone"){
     const body=req.postDataJSON();assert.match(body.attempt,/^[0-9a-f-]{36}$/);assert.equal(body.code,undefined);assert.equal(body.cart.consent,true);
     return route.fulfill({status:429,contentType:"application/json",body:JSON.stringify({error:"Se alcanzó el límite de pruebas automáticas."})});
   }
   if(req.url()===host+"/api/compra-demo"){
     const response=await route.fetch({headers:{...req.headers(),origin:"https://supermuebles-cuenca.andresdelgado1984.workers.dev"},maxRedirects:0});
     return route.fulfill({response});
   }
   return route.continue();
 });
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 const go=async(path)=>{const r=await p.goto(host+path,{waitUntil:"domcontentloaded"});assert.equal(r.status(),200,path);await p.locator("#sm-demo-cart").waitFor({state:"visible"});};
 // Validate the actual Worker response, not just its HTML transformation helpers.
 for(const path of ["/","/catalogo","/salas","/comedores","/dormitorios","/a-medida","/visitanos","/guayaquil","/proyectos","/privacidad"]){
  const response=await p.request.get(host+path);
  assert.equal(response.status(),200,path);
  assert.doesNotMatch(response.headers()["x-robots-tag"]||"",/noindex/i,path);
  const html=await response.text();
  assert.doesNotMatch(html,/<meta[^>]+name=["']robots["'][^>]*noindex/i,path);
  if(["/catalogo","/salas","/comedores"].includes(path)){
   assert.doesNotMatch(html,/Prueba desde|Compra en línea · TEST|Carrito de prueba<\/span>/i,path);
   assert.match(html,/data-sm-demo-ficha/,path);
  }
 }
 for(const path of ["/admin/","/api/productos","/fichas/","/fichas-api/yo","/pago/resultado","/pedido/compra-demo","/seguimiento"]){
  const response=await p.request.get(host+path);
  assert.match(response.headers()["x-robots-tag"]||"",/noindex/i,path);
 }

 // The upper step buttons must reject an empty cart.
 await p.goto(host+"/pedido/compra-demo");
 await p.click("#step3");assert.equal(await p.isVisible("#stage1"),true);
 assert.match(await p.innerText("#error"),/Agrega al menos un mueble/);
 await p.click("#step2");assert.equal(await p.isVisible("#stage1"),true);
 assert.equal(await p.locator("#step1").getAttribute("aria-current"),"step");
 await go("/");
 assert.equal(await p.locator(".hero-video").first().getAttribute("poster"),"/img/fabrica-poster-4.jpg");
 assert.ok(await p.locator(".sm-hero-catalog").isVisible());
 assert.equal(await p.locator(".sm-header .sm-logo use").getAttribute("href"),"/img/logo.svg#logo");
 await go("/catalogo");
 assert.equal(await p.locator("[data-sm-demo-ficha]").count(),7);
 assert.equal(await p.locator("#catalog li.item").count(),19);
 assert.equal(await p.locator(".item-agregar").count(),0);
 assert.equal(await p.locator(".sm-tailor").count(),19);
 assert.equal(await p.getByText("Solo cotización",{exact:true}).count(),12);
 if(width===390)assert.ok((await p.locator("#catalog li").first().boundingBox()).y<650);
 await go("/salas");assert.equal(await p.locator("[data-sm-demo-ficha]").count(),4);
 await go("/comedores");assert.equal(await p.locator("[data-sm-demo-ficha]").count(),3);
 await p.locator("#comedor-gabriela [data-sm-demo-ficha]").click();
 await p.waitForURL(base+"/ficha/comedor-gabriela");
 const start=Date.now();
 const btn=p.getByRole("button",{name:"Agregar Comedor Gabriela · Tablero de porcelanato",exact:true});
 assert.ok((await btn.innerText()).includes("Agregar"));await btn.click();
 await p.waitForSelector("#sm-basket[open]");
 assert.ok((await p.innerText("#sm-items")).includes("porcelanato"));
 await p.keyboard.press("Escape");
 await go("/dormitorios");await p.getByRole("link",{name:"Carrito de prueba: 1 artículo",exact:true}).waitFor();
 if(width===390){await p.locator(".sm-mobile-menu summary").click();await p.locator(".sm-mobile-menu a[href='/a-medida']").waitFor();await p.keyboard.press("Escape");assert.equal(await p.locator(".sm-mobile-menu").getAttribute("open"),null);}
 await p.locator("#sm-demo-cart").click();await p.waitForURL(host+"/pedido/compra-demo");
 // Additional furniture must be selected in the catalog, not by a cart dropdown.
 assert.equal(await p.locator("#additem,#add,.more-items").count(),0);
 const originalCart=await p.evaluate(()=>localStorage.getItem("supermuebles:prueba-milton:carrito:v1:compartido"));
 await p.locator("#continue-shopping").click();await p.waitForURL(host+"/catalogo");
 await p.locator("#comedor-gabriela [data-sm-demo-ficha]").click();await p.waitForURL(base+"/ficha/comedor-gabriela");
 await p.getByRole("button",{name:"Agregar Comedor Gabriela · Sillas laterales",exact:true}).click();await p.waitForSelector("#sm-basket[open]");await p.keyboard.press("Escape");
 await p.getByRole("link",{name:"Ver carrito completo",exact:true}).click();await p.waitForURL(host+"/pedido/compra-demo");
 const original=JSON.parse(originalCart),updated=JSON.parse(await p.evaluate(()=>localStorage.getItem("supermuebles:prueba-milton:carrito:v1:compartido")));
 assert.deepEqual(updated[0],original[0]);assert.equal(updated.length,2);assert.notEqual(updated[1][0],original[0][0]);
 await p.locator("#cart .item").last().getByRole("button",{name:/Quitar/}).click();
 assert.equal(await p.evaluate(()=>localStorage.getItem("supermuebles:prueba-milton:carrito:v1:compartido")),originalCart);
 // Direct jump to step 3 with missing delivery data must guide the buyer.
 await p.click("#step3");await p.waitForSelector("#city");
 assert.equal(await p.isVisible("#stage3"),false);
 assert.match(await p.innerText("#error"),/selecciona la ciudad/);
 assert.equal(await p.locator("#city").getAttribute("aria-invalid"),"true");
 await p.click("#step1");assert.equal(await p.isVisible("#stage1"),true);
 assert.equal(await p.locator("#step1").getAttribute("aria-current"),"step");
 await p.click("#step2");await p.waitForSelector("#city");
 assert.equal(await p.locator("#step2").getAttribute("aria-current"),"step");
 const elapsed=Date.now()-start;assert.ok(elapsed<60000);
 // Regressions on the checkout path only. No order, quote submission or payment.
 assert.ok(await p.isVisible("#check-status"));
 await p.selectOption("#city","otro");
 await p.click("#review");await p.waitForSelector("#error:not([hidden])");
 assert.match(await p.innerText("#error"),/ciudad de prueba/);
 await p.selectOption("#destination","loja");
 await p.click("#review");await p.waitForSelector("#request-quote");
 assert.match(await p.innerText("#reviewbody"),/Loja/);
 assert.equal(await p.isVisible("#payphone-test"),false);
 await p.click("#edit");await p.selectOption("#city","cuenca");
 await p.locator("#extra-options summary").click();await p.selectOption("#access","escaleras");
 await p.reload();await p.click("#step3");await p.waitForSelector("#request-quote");
 assert.match(await p.innerText("#reviewbody"),/Cuenca.*Escaleras/);
 assert.match(await p.innerText("#reviewbody"),/Comedor Gabriela/);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 await p.click("#edit");await p.selectOption("#city","retiro");
 assert.equal(await p.isVisible("#pickup"),true);
 await p.click("#review");await p.waitForSelector("#accept");
 assert.match(await p.innerText("#reviewbody"),/Turi/);
 assert.doesNotMatch(await p.innerText("body"),/Hasta la puerta|Envío estándar gratis/);
 await p.click("#edit");await p.selectOption("#city","quito");
 await p.selectOption("#access","planta");
 for(const action of ["#privacy-close","Escape","#privacy-back"]){
   await p.click("#privacy-open");
   await p.waitForSelector("#privacy-body .legal");
   assert.equal(await p.evaluate(()=>document.activeElement.id),"privacy-close");
   if(action==="Escape")await p.keyboard.press("Escape");else await p.click(action);
   await p.waitForSelector("#privacy-dialog",{state:"hidden"});
   assert.equal(await p.inputValue("#city"),"quito");
   assert.equal(await p.evaluate(()=>document.activeElement.id),"privacy-open");
 }
 if(width===360){
   await p.context().setOffline(true);
   await p.route("**/api/compra-demo",route=>route.abort(),{times:1});
   await p.click("#review");await p.waitForSelector("#error");
   await p.context().setOffline(false);
 }
 await p.click("#step3");
 await p.waitForSelector("#accept");assert.equal(await p.locator("#step3").getAttribute("aria-current"),"step");
 await p.check("#accept");
 await p.click("#step1");assert.equal(await p.isVisible("#stage1"),true);
 assert.equal(await p.locator("#cart .item").count(),1);
 const qty=p.locator("#cart input[type=number]");
 // Quantity controls remain mounted and accessible at both boundaries.
 const minus=p.getByRole("button",{name:/Disminuir cantidad de/}),plus=p.getByRole("button",{name:/Aumentar cantidad de/});
 for(const button of [minus,plus]){
  const box=await button.boundingBox();assert.ok(box.width>=40&&box.height>=40);
  assert.equal(await button.evaluate(el=>el.closest("label")),null);
 }
 assert.equal(await minus.getAttribute("aria-disabled"),"true");
 await plus.click();assert.equal(await qty.inputValue(),"2");assert.match(await p.innerText("#cart-total"),/3[.,]?640/);
 assert.equal(await plus.evaluate(el=>document.activeElement===el),true);
 await minus.click();assert.equal(await qty.inputValue(),"1");assert.match(await p.innerText("#cart-total"),/1[.,]?820/);
 assert.equal(await minus.getAttribute("aria-disabled"),"true");assert.equal(await minus.evaluate(el=>document.activeElement===el),true);
 await minus.press("Enter");assert.equal(await qty.inputValue(),"1");
 const max=Number(await qty.getAttribute("max"));
 await qty.fill(String(max-1));await plus.click();assert.equal(await qty.inputValue(),String(max));
 assert.equal(await plus.getAttribute("aria-disabled"),"true");assert.equal(await plus.evaluate(el=>document.activeElement===el),true);
 await plus.press("Enter");assert.equal(await qty.inputValue(),String(max));
 await qty.fill("2");assert.match(await p.innerText("#cart-total"),/3[.,]?640/);await qty.press("Tab");
 assert.equal(await plus.getAttribute("aria-disabled"),"false");
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 await p.click("#step3");await p.waitForSelector("#accept");
 assert.match(await p.innerText("#payment-total"),/3[.,]?640/);
 assert.equal(await p.isChecked("#accept"),false);
 await p.click("#step1");await qty.fill("1");await qty.press("Tab");
 await p.click("#step2");assert.equal(await p.inputValue("#city"),"quito");
 await p.click("#step3");await p.waitForSelector("#accept");
 assert.equal(await p.isChecked("#accept"),false);
 assert.equal(await p.isDisabled("#payphone-test"),true);
 assert.match(await p.innerText("#payment-total"),/1[.,]?820/);
 await p.check("#accept");
 assert.ok(await p.getByRole("button",{name:"Pagar con PayPhone TEST",exact:true}).isVisible());
 const rejected=p.waitForResponse(r=>r.url()===host+"/api/compra-demo/payphone"&&r.status()===429);
 await p.click("#payphone-test");await rejected;
 await p.waitForSelector("#error:not([hidden])");
 assert.match(await p.innerText("#error"),/límite de pruebas automáticas/);
 assert.match(await p.innerText("#payment-total"),/1[.,]?820/);
 assert.equal(await p.isVisible("#stage3"),true);
 assert.ok(await p.isVisible(".tools-test"));
 await p.click("#edit");await p.click("#review");await p.waitForSelector("#accept");assert.equal(await p.isDisabled("#payphone-test"),true);
 await p.check("#accept");await p.locator(".tools-test summary").click();await p.click("#simulate");
 await p.waitForSelector("#receipt:not([hidden])");
 assert.match(await p.innerText("#receipt"),/SIN COBRO REAL/);
 const checkSteps=async expected=>{
  const steps=p.locator("#receipt .receipt-steps li");
  assert.deepEqual(await steps.locator("span:last-child").allTextContents(),expected);
  assert.equal(await p.locator("#receipt .receipt-steps li[data-done]").count(),1);
  assert.equal(await steps.first().getAttribute("data-done"),"");
  for(let i=1;i<5;i++)assert.ok((await steps.nth(i).boundingBox()).y>(await steps.nth(i-1).boundingBox()).y);
 };
 await checkSteps(["Simulación finalizada","Fabricación","Control de calidad","Entrega programada","Entregado"]);
 const pdfLink=p.getByRole("link",{name:"Guardar como PDF",exact:true});
 assert.equal(await pdfLink.isVisible(),true);
 assert.match(await pdfLink.getAttribute("href"),/^data:application\/pdf;base64,JVBERi0/);
 assert.equal(await p.locator("#receipt .receipt-actions > :first-child").innerText(),"Guardar como PDF");
 const printButton=p.getByRole("button",{name:"Imprimir",exact:true});
 assert.ok(await printButton.locator('svg[aria-hidden="true"]').isVisible());
 await p.evaluate(()=>{window.print=()=>{window.printCalled=true}});
 await printButton.click();
 assert.equal(await p.evaluate(()=>window.printCalled),true);
 await p.emulateMedia({media:"print"});
 assert.equal(await printButton.isVisible(),false);
 assert.equal(await pdfLink.isVisible(),false);
 await p.emulateMedia({media:"screen"});
 assert.equal(await p.evaluate(()=>window.dataLayer.filter(e=>e.event==="purchase_demo_completed").length),1);
 await p.reload();await p.waitForSelector("#receipt:not([hidden])");
 await checkSteps(["Simulación finalizada","Fabricación","Control de calidad","Entrega programada","Entregado"]);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 if(width===390){
  // Actual simulated checkout for pickup, no gateway request.
  await p.click("#step2");await p.selectOption("#city","retiro");await p.click("#step3");await p.waitForSelector("#accept");await p.check("#accept");
  if(!await p.isVisible("#simulate"))await p.locator(".tools-test summary").click();
  await p.click("#simulate");await p.waitForSelector("#receipt:not([hidden])");
  await checkSteps(["Simulación finalizada","Fabricación","Control de calidad","Listo para retiro","Retirado"]);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 }
 await go("/pedido/prueba-milton/ficha/comedor-gabriela");await btn.click();await p.click("#sm-next");await p.waitForSelector("#city");
 assert.equal(await p.isVisible("#receipt"),false);
 await go("/a-medida?modelo=Comedor%20Gabriela#cotizador");
 const next=()=>p.click("#cotizador [type=submit]");
 await next();await p.check("#q-unknown");await next();
 assert.match(await p.inputValue('[name=modelo]'),/Gabriela/i);
 await next();await next();await next();await next();
 await p.getByText("DEMO-", {exact:false}).first().waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.deepEqual(errors,[]);
 console.log(width,elapsed,"ms · compra simulada y cotizador sin medidas OK");
 await p.close();
}
}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
