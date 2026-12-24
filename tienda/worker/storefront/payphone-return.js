import {cotizaciones} from "../cotizaciones.mjs";
import {protectPrivateResponse,publicCatalogResponse} from "./payphone-public.mjs";
import {demoSettings,customerDemo,DEMO,preCheckoutUX,publicPriceMap} from "./payphone-customer-demo.mjs";
import {specsAdmin,SPECS_ADMIN} from "./payphone-specs.mjs";
import {isAdmin,isOwner} from "./payphone-probe.mjs";
import {usersRoute} from "./admin-users.mjs";
import {previewCustomer} from "./payphone-production-preview.mjs";
import {CATALOG_ADMIN,catalogAdmin,loadCatalog,applyCatalogHTML} from "./payphone-catalog.mjs";
import {READY_ADMIN,readinessAdmin} from "./payphone-readiness.mjs";
import {guestCheckout,ADMIN_GUEST} from "./payphone-guest.mjs";
import {deliverySettings,readSettings,SETTINGS} from "./payphone-settings.mjs";
import {ordersTest,ORDERS} from "./payphone-test-orders.mjs";
import {cartTest,enhanceCheckout,extractCatalog,calculateCart,calculateQuote,HOST} from "./payphone-cart.mjs";
import {payphoneProbe} from "./payphone-probe.mjs";
import original from "../index.ts";
export * from "../index.ts";
const demoHeaders={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"};
async function storefrontFetch(request,env,ctx){
 const custom=await cotizaciones(request,env);
 if(custom)return custom;
 const localURL=new URL(request.url);
 if(env.COTIZACIONES_TEST==="local" && ["127.0.0.1","localhost","[::1]"].includes(localURL.hostname)
    && /^\/admin\/?$/.test(localURL.pathname) && request.method==="GET"){
   const result=await original.fetch(request,env,ctx);
   if(!result.ok)return result;
   return new HTMLRewriter().on("button#salir",{element(e){
     e.before('<a href="/api/admin/cotizaciones-test">Cotizaciones TEST</a>',{html:true});
   }}).transform(result);
 }
 const users=await usersRoute(request,env,isOwner);if(users)return users;const baseCatalog=async()=>{const r=await original.fetch(new Request("https://"+HOST+"/pedido/prueba-milton/checkout"),env,ctx);if(!r.ok)throw Error("Catálogo no disponible");return extractCatalog(await r.text());};const catalogSource=async()=>loadCatalog(env.DB,await baseCatalog());const demo=await customerDemo(request,env,catalogSource);if(demo)return demo;const specs=await specsAdmin(request,env,catalogSource);if(specs)return specs;const customerPreview=await previewCustomer(request,env);if(customerPreview)return customerPreview;const catalogPanel=await catalogAdmin(request,env,baseCatalog);if(catalogPanel)return catalogPanel;const readinessPanel=await readinessAdmin(request,env,baseCatalog);if(readinessPanel)return readinessPanel;const guestResponse=await guestCheckout(request,env,catalogSource);if(guestResponse)return guestResponse;const configResponse=await deliverySettings(request,env);if(configResponse)return configResponse;const registry=await ordersTest(request,env,catalogSource,(c,p,s)=>calculateCart(c,p,s),(c,p,s)=>calculateQuote(c,p,s),readSettings);if(registry)return registry;const cartResponse=await cartTest(request,env,catalogSource);if(cartResponse)return cartResponse;const probe=await payphoneProbe(request,env);if(probe)return probe;const cartURL=new URL(request.url);if(cartURL.hostname===HOST&&/^\/pedido\/prueba-milton\/(?:catalogo|carrito|checkout|ficha\/[a-z0-9-]+)\/?$/.test(cartURL.pathname)&&request.method==="GET"){const isCheckout=cartURL.pathname.replace(/\/$/,"")==="/pedido/prueba-milton/checkout";if(cartURL.pathname.replace(/\/$/,"")==="/pedido/prueba-milton/carrito"||isCheckout&&!(cartURL.searchParams.get("modo")==="admin"&&await isAdmin(request,env)))return new Response(null,{status:303,headers:{Location:DEMO,"Cache-Control":"no-store"}});const r=await original.fetch(request,env,ctx);if(r.ok&&r.headers.get("content-type")?.includes("text/html")){const h=new Headers(r.headers);h.set("Referrer-Policy","same-origin");for(const key of ["content-length","etag","last-modified"])h.delete(key);const html=await applyCatalogHTML(await r.text(),await catalogSource());const out=cartURL.pathname.replace(/\/$/,"")==="/pedido/prueba-milton/checkout"?await enhanceCheckout(html,await readSettings(env.DB)):await preCheckoutUX(html,await demoSettings(env.DB));h.set("Cache-Control","no-store");return new Response(out,{status:r.status,headers:h});}return r;}const url=new URL(request.url); const path=(url.pathname.endsWith("/")?url.pathname.slice(0,-1):url.pathname)||"/";const get=request.method==="GET",head=request.method==="HEAD";if(url.hostname===HOST&&path==="/admin"&&get){const r=await original.fetch(request,env,ctx);if(r.ok&&r.headers.get("content-type")?.includes("text/html")){const h=new Headers(r.headers);for(const key of ["content-length","etag"])h.delete(key);const rw=new HTMLRewriter().on("button#salir",{element(e){e.before('<a href="' + ORDERS + '" style="font-weight:700;margin-inline:8px">Pedidos TEST</a><a href="'+SETTINGS+'" style="font-weight:700;margin-inline:8px">Configuración TEST</a><a href="'+ADMIN_GUEST+'" style="font-weight:700;margin-inline:8px">Invitados TEST</a><a href="'+CATALOG_ADMIN+'" style="font-weight:700;margin-inline:8px">Catálogo TEST</a><a href="'+READY_ADMIN+'" style="font-weight:700;margin-inline:8px">Preparar producción</a><a href="'+SPECS_ADMIN+'" style="font-weight:700;margin-inline:8px">Fichas comerciales</a><a href="/api/admin/usuarios" data-owner-only style="font-weight:700;margin-inline:8px">Usuarios y roles</a><a href="/pedido/prueba-milton/checkout?modo=admin" style="font-weight:700;margin-inline:8px">Checkout técnico TEST</a>',{html:true});}});return rw.transform(new Response(r.body,{status:r.status,headers:h}));}return r;}if(url.hostname==="supermuebles-cuenca.andresdelgado1984.workers.dev"||url.hostname.endsWith("-supermuebles-cuenca.andresdelgado1984.workers.dev")){  if(path==="/pago/resultado"){
   const responseHeaders={...demoHeaders,"Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
   if(!get&&!head)return new Response(null,{status:405,headers:{...responseHeaders,Allow:"GET, HEAD"}});
   const hasReference=url.searchParams.has("id")&&url.searchParams.has("clientTransactionId");
   const message=hasReference?"Recibimos el retorno de PayPhone. El pago aún no ha sido verificado.":"Esta es la página de retorno de PayPhone. Aún no hay una transacción que verificar.";
   const page='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Resultado de pago | Supermuebles Cuenca</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f1ec;color:#241e18;font:16px/1.55 system-ui,sans-serif;display:grid;min-height:100vh;place-items:center;padding:24px}main{max-width:520px;background:white;border:1px solid #dfd7cc;border-radius:16px;padding:clamp(24px,6vw,44px)}small{font-size:12px;letter-spacing:.12em;font-weight:700;color:#735335}h1{font-size:clamp(26px,6vw,36px);line-height:1.1;margin:18px 0}p{margin:0 0 18px}.badge{display:inline-block;background:#fff1d7;color:#664400;padding:5px 10px;border-radius:6px;font-size:13px;font-weight:700}a{display:inline-block;margin-top:8px;color:#fff;background:#594431;padding:11px 18px;border-radius:7px;text-decoration:none;font-weight:650}a:focus-visible{outline:3px solid #b88045;outline-offset:4px}</style></head><body><main><small>SUPERMUEBLES CUENCA</small><h1>Resultado del pago</h1><p class="badge">AMBIENTE DE PRUEBA · NO CONFIRMADO</p><p>'+message+'</p><p>La integración está en configuración. No se ha confirmado ningún cobro ni se ha cambiado el estado de un pedido.</p><a href="/pedido/prueba-milton/checkout">Volver al checkout de prueba</a></main></body></html>';
   return new Response(head?null:page,{headers:responseHeaders});
  }

 }
 const fallback=await original.fetch(request,env,ctx);
 if(url.hostname===HOST&&get&&fallback.ok&&fallback.headers.get("content-type")?.includes("text/html")&&["/catalogo","/salas","/comedores"].includes(path)){
   return publicCatalogResponse(fallback,publicPriceMap(await catalogSource()));
 }
 return fallback;
}
export default {...original,async fetch(request,env,ctx){
 return protectPrivateResponse(new URL(request.url).pathname,await storefrontFetch(request,env,ctx));
}};
