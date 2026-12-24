// Only private sections carry a noindex header. Match complete path segments.
const PRIVATE_PATH=/^\/(?:admin|api|fichas|fichas-api|pago|pedido|seguimiento)(?:\/|$)/;
export function protectPrivateResponse(pathname,response){
 if(!PRIVATE_PATH.test(pathname))return response;
 const headers=new Headers(response.headers);
 headers.set("X-Robots-Tag","noindex, nofollow");
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

// Public catalog: keep the existing purchase/ficha links and their design,
// but don't advertise prices or badges from the TEST environment.
export function publicCatalogResponse(response,prices,Rewriter=HTMLRewriter){
 const headers=new Headers(response.headers);
 for(const key of ["content-length","etag","last-modified"])headers.delete(key);
 const rw=new Rewriter().on(".sm-model-tag--cart",{element(e){e.remove()}}).on("a[data-sm-demo-ficha]",{element(e){
  const slug=(e.getAttribute("href")||"").split("/").at(-1);
  if(prices[slug]){
   e.setInnerContent("Ver piezas y comprar");
   e.setAttribute("style","display:inline-flex;align-items:center;justify-content:center;background:#a94633;color:white;padding:10px 14px;border-radius:8px;font-weight:750;text-decoration:none");
  }
 }});
 return rw.transform(new Response(response.body,{status:response.status,statusText:response.statusText,headers}));
}
