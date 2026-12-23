import {ordersTest,ORDERS} from "./payphone-test-orders.mjs";
import {cartTest,enhanceCheckout,extractCatalog,calculateCart,calculateQuote} from "./payphone-cart.mjs";
import {payphoneProbe} from "./payphone-probe.mjs";
export function withStorefront(original,{html,header,css,cart}) {
 const hostname="supermuebles-cuenca.andresdelgado1984.workers.dev",base="/pedido/prueba-milton";
 const catalogRoutes=new Set(["/catalogo","/salas","/comedores","/dormitorios"]);
 const publicRoutes=new Set(["/",...catalogRoutes,"/a-medida","/visitanos","/guayaquil","/proyectos","/privacidad"]);
 const models={"sala-titanic":"sala-titanic","sala-rose":"sala-l-rose","sala-soft-tipo-l":"sala-soft-tipo-l","sala-francis":"sala-francis","comedor-rose":"comedor-rose","comedor-gabriela":"comedor-gabriela","comedor-luxuri":"comedor-luxuri"};
 const routes=new Set(["catalogo","carrito","checkout",...Object.values(models).map(x=>"ficha/"+x)]);
 const demoHeaders={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"};
 const raw={html:true};
 return async function storefront(request,env,ctx){
  const registry=await ordersTest(request,env,async()=>extractCatalog(html),calculateCart,calculateQuote);if(registry)return registry;
  const cartResult=await cartTest(request,env,async()=>extractCatalog(html));if(cartResult)return cartResult;
  const probe=await payphoneProbe(request,env);if(probe)return probe;
  const url=new URL(request.url);const path=url.pathname.replace(/\/$/,"")||"/";
  if(url.hostname!==hostname)return original.call(this,request,env,ctx);
  const get=request.method==="GET",head=request.method==="HEAD";
  if(path==="/admin"&&get){const r=await original.call(this,request,env,ctx);if(r.ok&&r.headers.get("content-type")?.includes("text/html")){const h=new Headers(r.headers);for(const key of ["content-length","etag"])h.delete(key);const rw=new HTMLRewriter().on("button#salir",{element(e){e.before('<a href="'+ORDERS+'" style="font-weight:700;margin-inline:8px">Pedidos TEST</a>',{html:true});}});return rw.transform(new Response(r.body,{status:r.status,headers:h}));}return r;}
  // PayPhone puede redirigir al navegador a esta ruta. Los parámetros de la
  // URL no acreditan una transacción; hasta conectar Confirm en el servidor
  // nunca se muestran pagos aprobados ni se modifican pedidos.
  if(path==="/pago/resultado"){
   const responseHeaders={...demoHeaders,"Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
   if(!get&&!head)return new Response(null,{status:405,headers:{...responseHeaders,Allow:"GET, HEAD"}});
   const hasReference=url.searchParams.has("id")&&url.searchParams.has("clientTransactionId");
   const message=hasReference?"Recibimos el retorno de PayPhone. El pago aún no ha sido verificado.":"Esta es la página de retorno de PayPhone. Aún no hay una transacción que verificar.";
   const page='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Resultado de pago | Supermuebles Cuenca</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f1ec;color:#241e18;font:16px/1.55 system-ui,sans-serif;display:grid;min-height:100vh;place-items:center;padding:24px}main{max-width:520px;background:white;border:1px solid #dfd7cc;border-radius:16px;padding:clamp(24px,6vw,44px)}small{font-size:12px;letter-spacing:.12em;font-weight:700;color:#735335}h1{font-size:clamp(26px,6vw,36px);line-height:1.1;margin:18px 0}p{margin:0 0 18px}.badge{display:inline-block;background:#fff1d7;color:#664400;padding:5px 10px;border-radius:6px;font-size:13px;font-weight:700}a{display:inline-block;margin-top:8px;color:#fff;background:#594431;padding:11px 18px;border-radius:7px;text-decoration:none;font-weight:650}a:focus-visible{outline:3px solid #b88045;outline-offset:4px}</style></head><body><main><small>SUPERMUEBLES CUENCA</small><h1>Resultado del pago</h1><p class="badge">AMBIENTE DE PRUEBA · NO CONFIRMADO</p><p>'+message+'</p><p>La integración está en configuración. No se ha confirmado ningún cobro ni se ha cambiado el estado de un pedido.</p><a href="/pedido/prueba-milton/checkout">Volver al checkout de prueba</a></main></body></html>';
   return new Response(head?null:page,{headers:responseHeaders});
  }

  if(path===base||path.startsWith(base+"/")){
   if(!get&&!head)return new Response(null,{status:405,headers:{...demoHeaders,Allow:"GET, HEAD"}});
   if(path===base+"/interfaz.css"||path===base+"/interfaz.js"){
    const style=path.endsWith(".css");
    return new Response(head?null:(style?css:cart),{headers:{...demoHeaders,"Content-Type":style?"text/css; charset=utf-8":"application/javascript; charset=utf-8"}});
   }
   const page=path===base?"catalogo":path.slice(base.length+1);
   if(!routes.has(page))return new Response(head?null:'<!doctype html><html lang="es"><meta charset="utf-8"><title>Ficha no encontrada</title><h1>Página de prueba no encontrada</h1><a href="/catalogo">Volver al catálogo</a></html>',{status:404,headers:demoHeaders});
   const content=html.replace('data-page="catalogo"','data-page="'+page+'"');
   if(page==="checkout"&&get)return new Response(await enhanceCheckout(content),{headers:{...demoHeaders,"Referrer-Policy":"same-origin"}});
   return new Response(head?null:content,{headers:demoHeaders});
  }
  if(!publicRoutes.has(path)||(!get&&!head))return original.call(this,request,env,ctx);
  const req=new Request(request);
  for(const k of ["if-none-match","if-modified-since","range","if-range"])req.headers.delete(k);
  const upstream=await original.call(this,req,env,ctx);
  if(upstream.status!==200||!(upstream.headers.get("content-type")||"").startsWith("text/html"))return upstream;
  const out=new Response(upstream.body,upstream);
  for(const k of ["etag","last-modified","content-length","accept-ranges"])out.headers.delete(k);
  if(head)return out;
  const rw=new HTMLRewriter()
   .on("head",{element(e){e.append('<link rel="stylesheet" href="'+base+'/interfaz.css"><script defer src="'+base+'/interfaz.js"></script>',raw);}})
   .on("header#top",{element(e){e.replace(header,raw);}});
  if(catalogRoutes.has(path)){
   rw.on("section.catalog-wrap",{element(e){e.prepend('<p id="sm-demo-entry" class="sm-catalog-info"><strong>'+Object.keys(models).length+' modelos con ficha completa</strong> ya están habilitados en el carrito y el checkout de prueba. Los demás pasarán de solo cotización a compra en línea cuando sus fichas estén completas y revisadas. No se generan pedidos ni cobros en esta prueba.</p>',raw);}});
   rw.on("li.item[id]",{element(e){
    const slug=models[e.getAttribute("id")];
    if(slug)e.append('<span class="sm-model-tag sm-model-tag--cart">Carrito de prueba</span><a class="sm-model-action ulink" data-sm-demo-ficha href="'+base+'/ficha/'+slug+'">Ver ficha</a>',raw);
    else e.append('<span class="sm-model-tag">Solo cotización</span>',raw);
   }});
  }
  if(path==="/"){
   rw.on(".hero--fab .hero-video",{element(e){e.setAttribute("poster","/img/fabrica-poster-4.jpg");}});
   rw.on('.hero--fab .hero-actions a[href="/catalogo"]',{element(e){e.remove();}});
   rw.on(".hero--fab .hero-actions",{element(e){e.prepend('<a class="btn sm-hero-catalog" href="/catalogo">Ver el catálogo</a>',raw);}});
   rw.on('.hero--fab .hero-actions a[href^="https://wa.me/"]',{element(e){e.setAttribute("class","link sm-hero-secondary");}});
  }
  return rw.transform(out);
 };
}
