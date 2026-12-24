import {test} from "node:test";
import assert from "node:assert/strict";
import {protectPrivateResponse,publicCatalogResponse} from "./payphone-public.mjs";

test("only complete private route segments receive the noindex header",async()=>{
 for(const path of ["/","/catalogo","/salas","/comedores","/dormitorios","/a-medida","/visitanos","/guayaquil","/proyectos","/privacidad","/apiary","/fichas-nuevas","/pedido-personalizado"]){
  const response=new Response("public",{headers:{"X-Test":"preserved"}});
  const r=protectPrivateResponse(path,response);
  assert.equal(r,response,path);assert.equal(r.headers.get("X-Robots-Tag"),null,path);
 }
 for(const root of ["admin","api","fichas","fichas-api","pago","pedido","seguimiento"]){
  for(const path of ["/"+root,"/"+root+"/","/"+root+"/detalle"]){
   for(const status of [200,401,404]){
    const r=protectPrivateResponse(path,new Response("unchanged",{status,headers:{"Cache-Control":"no-store","X-Test":"preserved","Set-Cookie":"fixture=local; HttpOnly"}}));
    assert.equal(r.headers.get("X-Robots-Tag"),"noindex, nofollow",path);
    assert.equal(r.status,status);assert.equal(r.headers.get("X-Test"),"preserved");
    assert.equal(r.headers.get("Cache-Control"),"no-store");assert.equal(r.headers.get("Set-Cookie"),"fixture=local; HttpOnly");
    assert.equal(await r.text(),"unchanged");
   }
  }
 }
 const redirect=protectPrivateResponse("/pedido",new Response(null,{status:303,headers:{location:"/pedido/compra-demo"}}));
 assert.equal(redirect.headers.get("Location"),"/pedido/compra-demo");
 assert.equal(redirect.headers.get("X-Robots-Tag"),"noindex, nofollow");
});

test("public catalog removes the test badge and never inserts test prices, retaining the existing CTA",async()=>{
 const calls=[],hooks=new Map();
 class RecordingRewriter {
  on(selector,handler){hooks.set(selector,handler);return this}
  transform(response){
   hooks.get(".sm-model-tag--cart").element({remove(){calls.push("remove-badge")}});
   const handler=hooks.get("a[data-sm-demo-ficha]");
   for(const slug of ["sala-titanic","sin-precio"]){
    handler.element({getAttribute:()=>"/pedido/prueba-milton/ficha/"+slug,
     before(){throw Error("No additional price text may be inserted")},
     setInnerContent(text){calls.push([slug,text])},
     setAttribute(name,value){calls.push([slug,name,value])}});
   }
   return response;
  }
 }
 const r=publicCatalogResponse(new Response("unchanged",{headers:{etag:"stale","content-length":"9","last-modified":"old","X-Test":"preserved"}}),{"sala-titanic":"$890,00"},RecordingRewriter);
 assert.deepEqual(calls,["remove-badge",["sala-titanic","Ver piezas y comprar"],["sala-titanic","style","display:inline-flex;align-items:center;justify-content:center;background:#a94633;color:white;padding:10px 14px;border-radius:8px;font-weight:750;text-decoration:none"]]);
 assert.equal(r.headers.get("etag"),null);assert.equal(r.headers.get("content-length"),null);
 assert.equal(r.headers.get("last-modified"),null);assert.equal(r.headers.get("X-Test"),"preserved");
 assert.equal(await r.text(),"unchanged");
});
