export function withStorefront(original,{html,header,css,cart}) {
 const hostname="supermuebles-cuenca.andresdelgado1984.workers.dev",base="/pedido/prueba-milton";
 const catalogRoutes=new Set(["/catalogo","/salas","/comedores","/dormitorios"]);
 const publicRoutes=new Set(["/",...catalogRoutes,"/a-medida","/visitanos","/guayaquil","/proyectos","/privacidad"]);
 const models={"sala-titanic":"sala-titanic","sala-rose":"sala-l-rose","sala-soft-tipo-l":"sala-soft-tipo-l","sala-francis":"sala-francis","comedor-rose":"comedor-rose","comedor-gabriela":"comedor-gabriela","comedor-luxuri":"comedor-luxuri"};
 const routes=new Set(["catalogo","carrito","checkout",...Object.values(models).map(x=>"ficha/"+x)]);
 const demoHeaders={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"};
 const raw={html:true};
 return async function storefront(request,env,ctx){
  const url=new URL(request.url);const path=url.pathname.replace(/\/$/,"")||"/";
  if(url.hostname!==hostname)return original.call(this,request,env,ctx);
  const get=request.method==="GET",head=request.method==="HEAD";
  if(path===base||path.startsWith(base+"/")){
   if(!get&&!head)return new Response(null,{status:405,headers:{...demoHeaders,Allow:"GET, HEAD"}});
   if(path===base+"/interfaz.css"||path===base+"/interfaz.js"){
    const style=path.endsWith(".css");
    return new Response(head?null:(style?css:cart),{headers:{...demoHeaders,"Content-Type":style?"text/css; charset=utf-8":"application/javascript; charset=utf-8"}});
   }
   const page=path===base?"catalogo":path.slice(base.length+1);
   if(!routes.has(page))return new Response(head?null:'<!doctype html><html lang="es"><meta charset="utf-8"><title>Ficha no encontrada</title><h1>Página de prueba no encontrada</h1><a href="/catalogo">Volver al catálogo</a></html>',{status:404,headers:demoHeaders});
   return new Response(head?null:html.replace('data-page="catalogo"','data-page="'+page+'"'),{headers:demoHeaders});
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
