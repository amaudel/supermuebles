(() => {
"use strict";
const catalog = __PRODUCTS__;
const $=id=>document.getElementById(id);
const itemMap=new Map();
const fmt=new Intl.NumberFormat("es-EC",{style:"currency",currency:"USD"});
const money=c=>fmt.format(c/100);
const title=["Catálogo de prueba","Tu carrito","Revisa tu pedido","Pago de prueba"];
const icon=(key)=>'<svg class="i" aria-hidden="true"><use href="#i-'+key+'"/></svg>';
const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;};
const button=(caption,label,cls,callback,i)=>{const c=node("button",null,cls);c.type="button";if(i)c.innerHTML=icon(i);if(caption)c.append(document.createTextNode(caption));if(label)c.setAttribute("aria-label",label);c.addEventListener("click",callback);return c;};
let stage=0,cart=new Map(),order=null,status="waiting",orderDelivery=null,offer=null,orderDetails=null,quotePath=false;
const say=x=>$("live").textContent=x;
const base="/pedido/prueba-milton";
const slug=name=>name.toLowerCase().replaceAll(" ","-");
const detailProduct=catalog.findIndex(p=>"ficha/"+slug(p.name)===document.body.dataset.page);
const detailPage=detailProduct>=0;
if(detailPage)(window.dataLayer??=[]).push({event:"view_product",environment:"demo"});
const basket=$("sm-basket");
function openBasket(){
 refreshCart();
 basket.showModal();
 basket.scrollTop=0;
}
$("sm-close").addEventListener("click",()=>basket.close());
if(detailPage||document.body.dataset.page==="catalogo"){
 const trigger=$("sm-demo-cart");
 trigger.setAttribute("aria-haspopup","dialog");
 trigger.setAttribute("aria-controls",basket.id);
 trigger.addEventListener("click",e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||!basket.showModal)return;
  e.preventDefault();openBasket();
 });
}
function eventFor(event,id){
 try{(window.dataLayer??=[]).push({event,sku:id,environment:"demo"});}catch{}
}
function gallery(p){
 const wrap=node("div",null,"sm-gallery");
 const zoom=node("dialog");
 zoom.id="sm-zoom";
 zoom.setAttribute("aria-label","Vista ampliada de "+p.name);
 const image=photo(p),enlarged=photo(p);
 image.src=p.image.replace("-480.webp","-800.webp");
 image.fetchPriority="high";
 image.alt="Ambiente de referencia de "+p.name;
 enlarged.alt=image.alt;
 const controls=node("div",null,"basket-heading");
 const magnify=button("Acercar",null,"plain",()=>{
  const on=enlarged.classList.toggle("magnified");
  magnify.textContent=on?"Ajustar a pantalla":"Acercar";
  if(!on)enlarged.parentElement.scrollTo(0,0);
 });
 controls.append(magnify,button("Cerrar","Cerrar imagen ampliada","plain",()=>zoom.close()));
 const surface=node("div",null,"zoom-surface");
 surface.tabIndex=0;
 surface.append(enlarged);zoom.append(controls,surface);
 const open=button(null,"Ampliar foto de "+p.name,"zoom-open",()=>{
  enlarged.src=p.image.replace("-480.webp",".jpg");
  zoom.showModal();
 });
 open.append(image,node("span","Ampliar foto"));
 const custom=node("a","Diseñar este modelo a medida","nav-button");
 custom.href="/a-medida?modelo="+encodeURIComponent(p.name)+"#cotizador";
 wrap.append(open,custom,zoom);
 return wrap;
}
const storageKey="supermuebles:prueba-milton:carrito:v1";
const sharedCartKey=storageKey+":compartido";
const sharedCart=(()=>{try{localStorage.getItem(sharedCartKey);return localStorage;}catch{return null;}})();
const link=(caption,path,cls)=>{const a=node("a",caption,cls);a.href=base+"/"+path;return a;};
const photo=p=>{
 const image=node("img",null,"product-photo");image.src=p.image;image.alt=p.name;image.width=480;image.height=360;return image;
};
catalog.forEach((p,i)=>{
 p.items.forEach((x,j)=>{
  const cents=Math.round(Number(x.price)*100);
  if(Number.isSafeInteger(cents)&&cents>0)itemMap.set(i+"-"+j,{name:x.name||"Opción sin nombre · por confirmar",product:p.name,cents,unconfirmed:!x.name});
 });
});
function decodeCart(raw){
 try{
  const data=JSON.parse(raw||"[]");
  if(Array.isArray(data))return new Map(data.filter(e=>Array.isArray(e)&&itemMap.has(e[0])&&Number.isInteger(e[1])&&e[1]>0&&e[1]<=99));
 }catch{}
 return new Map();
}
function restoreCart(){
 try{
  if(sharedCart){
   const raw=sharedCart.getItem(sharedCartKey);
   if(raw!==null)return decodeCart(raw);
  }
 }catch{}
 let previous=new Map();
 try{previous=decodeCart(sessionStorage.getItem(storageKey));}catch{}
 if(sharedCart&&previous.size){
  try{sharedCart.setItem(sharedCartKey,JSON.stringify([...previous]));sessionStorage.removeItem(storageKey);}catch{}
 }
 return previous;
}
function saveCart(){
 try{
  if(sharedCart)sharedCart.setItem(sharedCartKey,JSON.stringify([...cart]));
  else sessionStorage.setItem(storageKey,JSON.stringify([...cart]));
  try{sessionStorage.removeItem("supermuebles:compra-demo:receipt:v1");}catch{}
  return true;
 }catch{return false;}
}
cart=restoreCart();
if(document.body.dataset.page==="catalogo")catalog.forEach((p,i)=>{
 const path="ficha/"+slug(p.name),card=node("article",null,"card catalog-card"),imageLink=link(null,path,"photo-link"),image=photo(p);
 imageLink.setAttribute("aria-label","Ver ficha de "+p.name);image.loading="lazy";imageLink.append(image);
 const priced=[...itemMap.entries()].filter(([id,x])=>id.startsWith(i+"-")&&!x.unconfirmed).map(([,x])=>x.cents);
 card.append(imageLink,node("h2",p.name),node("p",priced.length?"Desde "+money(Math.min(...priced))+" por variante · IVA incluido":"Precio por confirmar","mini muted catalog-label"),link("Ver ficha",path,"nav-button"));
 card.lastElementChild.setAttribute("aria-label","Ver ficha: "+p.name);
 $("products").append(card);
});
if(detailPage){
 const p=catalog[detailProduct],card=node("article",null,"card detail-card"),data=node("div"),list=node("ul"),feedback=node("p",null,"notice-inline");
 feedback.setAttribute("role","status");
 data.append(node("h2","Elige una variante"),node("p","Precios de ficha con IVA. Los juegos completos se cotizan.","mini muted"),list);
 p.items.forEach((x,j)=>{
  const id=detailProduct+"-"+j,item=itemMap.get(id);
  if(!item)return;
  const info=node("div"),li=node("li");
  info.append(node("div",item.name,"mini"),node("strong",money(item.cents),"price"));
  const add=button(" Agregar","Agregar "+p.name+" · "+item.name,"iconbtn plain",()=>{
   eventFor("select_variant",id);
   cart=restoreCart();
   const prev=cart.get(id)||0;
   if(prev>=99){feedback.textContent="Máximo de 99 unidades por variante.";return;}
   cart.set(id,prev+1);
   if(!saveCart()){
    if(prev)cart.set(id,prev);else cart.delete(id);
    feedback.textContent="No se pudo guardar el carrito en este navegador.";return;
   }
   writeLocal(resultStorage,null);render();feedback.textContent="Añadido al carrito · "+item.name;
   eventFor("add_to_cart",id);
   if(basket.showModal)openBasket();
  },"add");
  li.append(info,add);list.append(li);
 });
 if(p.parts?.length){
  const details=node("details",null,"product-parts"),parts=node("ul");
  details.append(node("summary","Piezas de referencia del juego"),parts);
  for(const part of p.parts)parts.append(node("li",part,"mini"));
  details.append(node("p","El precio del juego completo se confirma en una cotización.","note"));data.append(details);
 }
 data.append(node("p","La fábrica confirma la garantía y las condiciones de entrega antes de la compra.","note"),feedback,link("Ver carrito completo","carrito","nav-button"));
 card.append(gallery(p),data);$("detail-body").append(card);
}
const go=path=>window.location.href=base+"/"+path;
$("step0").replaceChildren(link("1. Catálogo de prueba","catalogo","step-link"));
$("step1").replaceChildren(link("2. Carrito","carrito","step-link"));
function entries(m){return [...m.entries()].map(([id,n])=>({id,n,...itemMap.get(id)}));}
function amount(m){return entries(m).reduce((sum,i)=>sum+i.cents*i.n,0);}
function nav(s,focus=true){
 if(s===2&&!cart.size){window.location.replace(base+"/carrito");return;}
 if(s===3&&!order)s=2;
 stage=s;
 for(let i=0;i<4;i++){$("stage"+i).hidden=i!==s||detailPage;$("step"+i).removeAttribute("aria-current");}
 $("detail").hidden=!detailPage;
 $("step"+s).setAttribute("aria-current","step");$("title").textContent=detailPage?catalog[detailProduct].name:title[s];document.title=$("title").textContent+" | Supermuebles Cuenca";render();
 if(focus){$("title").focus({preventScroll:true});window.scrollTo(0,0);}
}
function clearOrder(){order=null;orderDelivery=null;offer=null;quotePath=false;orderDetails=null;status="waiting";$("quote-error").textContent="";}
function reset(){const old=cart;cart=new Map();if(!saveCart()){cart=old;say("No se pudo vaciar el carrito en este navegador.");return;}writeLocal(checkoutStorage,null);writeLocal(resultStorage,null);clearOrder();go("catalogo");}
const field=id=>$(id).value??"";
const checkoutStorage="supermuebles:prueba-milton:entrega:v1";
const resultStorage="supermuebles:prueba-milton:resultado:v1";
const deliveryIds=["delivery-mode","delivery-city","sector","delivery-service","access","purchase-type","special-delivery","local-lat","local-lon","r1-max","r1-fee","r2-max","r2-fee","r3-max","r3-fee"];
const quoteIds=["quote-items","quote-fee","quote-service","quote-production","quote-transit"];
const readLocal=key=>{try{return JSON.parse(sessionStorage.getItem(key)||"null");}catch{return null;}};
const writeLocal=(key,value)=>{try{if(value===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify(value));}catch{}};
const readFields=ids=>Object.fromEntries(ids.map(id=>[id,$(id).type==="checkbox"?$(id).checked:field(id)]));
function restoreFields(ids,values){
 for(const id of ids){
  const el=$(id),v=values?.[id];
  if(el.type==="checkbox"){if(typeof v==="boolean")el.checked=v;}
  else if(typeof v==="string"&&(el.tagName!=="SELECT"||[...el.options].some(x=>x.value===v)))el.value=v.slice(0,id==="sector"?50:24);
 }
}
const cartKey=()=>[...cart].sort(([a],[b])=>a.localeCompare(b));
const context=()=>JSON.stringify([cartKey(),readFields(deliveryIds)]);
const feedback=message=>{$("draft-feedback").textContent=message;$("draft-feedback").hidden=!message;};
function discardStale(){
 const record=readLocal(resultStorage);
 if(record&&record.context!==context()){
  writeLocal(resultStorage,null);
  feedback("Actualizamos el resumen. Confirma el nuevo total antes de pagar.");
 }
}
function saveDelivery(){
 writeLocal(checkoutStorage,readFields(deliveryIds));discardStale();render();
}
function persistResult(){
 writeLocal(resultStorage,{context:context(),quoted:quotePath?readFields(quoteIds):null,
  prepared:Boolean(offer),accepted:quotePath&&Boolean(orderDelivery?.available),status});
}
function validOffer(values=readFields(quoteIds)){
 const text=String(values["quote-items"]??"").trim().replace(",",".");
 const items=/^\d{1,7}(?:\.\d{1,2})?$/.test(text)?Math.round(Number(text)*100):null,cents=SM_DELIVERY.cents(values["quote-fee"]),services=SM_DELIVERY.cents(values["quote-service"]);
 const production=days(values["quote-production"],0),transit=days(values["quote-transit"],1);
 return items&&cents!==null&&services!==null&&production!==null&&transit!==null?{items,cents,services,production,transit}:null;
}
function fillExample(){
 const values={"quote-items":String(amount(cart)/100),"quote-fee":field("delivery-mode")==="retiro"?"0":"50",
  "quote-service":field("delivery-mode")!=="retiro"&&field("delivery-service")!=="puerta"?"25":"0",
  "quote-production":"8","quote-transit":"3"};
 restoreFields(quoteIds,values);
 offer=validOffer();
}
function loadOrder(record){
 clearOrder();
 order=new Map(cart);orderDelivery=draftDelivery();quotePath=!orderDelivery.available;
 orderDetails={text:routeDescription(),custom:customCart()};
 $("quote-items").value=orderDetails.custom?"":String(amount(cart)/100);
 $("quote-fee").value="";$("quote-service").value="0";$("quote-production").value="";$("quote-transit").value="";
 $("quote-sim").open=false;
 if(record?.context!==context()){if(quotePath)fillExample();return;}
 if(quotePath&&record.quoted){
  restoreFields(quoteIds,record.quoted);
  $("quote-sim").open=true;
  if(record.prepared===true)offer=validOffer();
  if(offer&&record.accepted===true)orderDelivery={...offer,available:true,label:"Cotización simulada aceptada"};
 }
 if(orderDelivery.available&&["approved","cancelled"].includes(record.status))status=record.status;
}
function leaveResult(){
 if($("payment").open)$("payment").close();
 if(location.hash!=="#resultado"){nav(2);return;}
 if(history.state?.smResult===true){history.back();return;}
 history.replaceState(null,"",location.pathname+location.search);
 nav(2);
}
function syncCheckout(focus=true){
 if($("payment").open)$("payment").close();
 discardStale();
 const record=readLocal(resultStorage);
 if(location.hash==="#resultado"&&record?.context===context()&&canProceed()){
  loadOrder(record);nav(3,focus);
 }else{
  if(location.hash==="#resultado")history.replaceState(null,"",location.pathname+location.search);
  clearOrder();nav(2,focus);
 }
}

const cityName={cuenca:"Cuenca",guayaquil:"Guayaquil",quito:"Quito",otro:"Otra ciudad"};
const serviceName={puerta:"Hasta la puerta",interior:"Dentro del domicilio",armado:"Con armado o instalación"};
const customCart=()=>field("purchase-type")==="juego"||entries(cart).some(i=>i.unconfirmed);
const draftDelivery=()=>SM_DELIVERY.quote({
 mode:field("delivery-mode"),city:field("delivery-city"),custom:customCart(),service:field("delivery-service"),
 special:$("special-delivery").checked||field("access")!=="planta",lat:field("local-lat"),lon:field("local-lon"),
 zones:[1,2,3].map(n=>({max:field("r"+n+"-max"),fee:field("r"+n+"-fee")}))
});
const canProceed=()=>cart.size>0&&(field("delivery-mode")==="retiro"||Boolean(cityName[field("delivery-city")]));
const routeDescription=()=>{
 if(field("delivery-mode")==="retiro")return "Retiro en fábrica de Turi";
 const c=cityName[field("delivery-city")]??"Destino sin definir",sector=field("sector").trim();
 const access={planta:"Acceso directo",ascensor:"Ascensor por revisar",escaleras:"Escaleras",desconocido:"Acceso por confirmar"};
 return c+(sector?" · Sector: "+sector:"")+" · "+(serviceName[field("delivery-service")]??"Servicio por definir")+" · "+(access[field("access")]??"Acceso por confirmar")+(customCart()?" · Selección sujeta a confirmar":"");
};
function quantity(id,delta,focusId){
 cart=restoreCart();
 const old=cart.get(id);if(!old){render();return;}
 const n=delta===0?0:old+delta;if(n<1)cart.delete(id);else cart.set(id,Math.min(n,99));
 if(!saveCart()){if(old)cart.set(id,old);else cart.delete(id);say("No se pudo guardar el cambio de carrito.");return;}
 writeLocal(resultStorage,null);render();
 const control=focusId?$(focusId):null;if(control&&!control.disabled)control.focus();
 else if(basket.open)$("sm-close").focus();else if(cart.size&&stage===1)$("review").focus();else $("title").focus();
 say("Carrito actualizado. Subtotal "+money(amount(cart)));
}
function compact(list){
 return list.map(i=>{
  const row=node("div",null,"row mini"),d=node("span",i.n+" × "+i.product+" · "+i.name),p=node("strong",money(i.cents*i.n),"money");
  row.append(d,p);return row;
 });
}
function render(){
 const current=stage===3&&order?order:cart,list=entries(current),n=list.reduce((sum,x)=>sum+x.n,0),provisional=amount(current);
 const saved=stage===2?readLocal(resultStorage):null;
 const record=saved?.context===context()?saved:null;
 const accepted=record?.quoted&&record.prepared===true&&record.accepted===true?validOffer(record.quoted):null;
 const d=stage===3&&orderDelivery?orderDelivery:accepted?{...accepted,available:true,label:"Cotización de prueba aceptada"}:draftDelivery();
 const subtotal=d.available&&d.items!==undefined?d.items:provisional;
 $("count").textContent=String(n);$("sm-demo-cart").setAttribute("aria-label","Carrito de prueba: "+n+(n===1?" artículo":" artículos"));$("subtotal").textContent=money(subtotal);
 const ok=Boolean(n&&d.available),services=d.services??0,noCity=field("delivery-mode")!=="retiro"&&!cityName[field("delivery-city")];
 const checkoutCTA=record?.status==="approved"&&d.available?"Ver resultado del pago":d.available?"Continuar al pago de prueba":record?.prepared?"Ver propuesta de prueba":record?"Volver a la cotización":"Ver cotización de ejemplo";
 const quotedSubtotal=stage===3&&quotePath&&!d.available&&orderDetails?.custom;
 if(quotedSubtotal)$("subtotal").textContent="Selección: "+money(provisional);
 $("summary-delivery").textContent=ok?(field("delivery-mode")==="retiro"&&stage!==3?"Sin costo":money(d.cents)):"Por confirmar";
 $("summary-services").textContent=ok?money(services):"Por confirmar";
 $("summary-total").textContent=ok?money(subtotal+d.cents+services):"Por confirmar";
 const pickup=field("delivery-mode")==="retiro",local=field("delivery-city")==="cuenca"&&!pickup;
 $("delivery-options").hidden=noCity;
 $("rate-panel").hidden=!local;
 $("city-field").hidden=pickup;
 $("checkout-action-caption").textContent=noCity?"Elige una ciudad para continuar":ok?"Total de prueba: "+money(subtotal+d.cents+services):"Envío por cotizar · Sin cobros reales";
 document.body.classList.toggle("checkout-cta-active",stage===2);
 $("special-field").hidden=field("delivery-mode")==="retiro";
 for(const id of ["sector","delivery-service","access"])$(id).parentElement.hidden=field("delivery-mode")==="retiro";
 $("local-coords").hidden=field("delivery-mode")==="retiro"||field("delivery-city")!=="cuenca";
 $("delivery-result").textContent=noCity?"Elige una ciudad para revisar la entrega.":d.available?d.label+" · "+money(d.cents):d.reason;

 $("summary-next").hidden=stage===3;
 $("review-step").disabled=stage!==3;
 $("summary-next").textContent=stage===0?"Ir al carrito":stage===1?"Revisar pedido":checkoutCTA;
 $("summary-next").disabled=stage===2?!canProceed():!n;
 $("mini-lines").replaceChildren(...(n?compact(list):[node("p","Tu carrito está vacío.","muted")]));
 $("review").disabled=!cart.size;$("order").disabled=!canProceed();$("order").textContent=checkoutCTA;
 if(stage===1||stage===0){
  const target=stage===1?$("lines"):$("sm-items");
  $("sm-subtotal").textContent=money(provisional);
  $("sm-next").hidden=$("sm-shipping").hidden=!n;
  target.replaceChildren(...(list.length?list.map(i=>{
   const row=node("div",null,"line"),data=node("span");
   data.append(node("b",i.product),node("div",i.name+" · "+money(i.cents)+" por unidad","mini muted"));
   const qty=node("div",null,"qty"),label=i.product+" · "+i.name,minusId="qty-minus-"+i.id,plusId="qty-plus-"+i.id;
   const minus=button("−","Restar una unidad de "+label,"plain",()=>quantity(i.id,-1,minusId));minus.id=minusId;
   const q=node("output",String(i.n));q.setAttribute("aria-label","Cantidad de "+label);
   const plus=button("+","Sumar una unidad de "+label,"plain",()=>quantity(i.id,1,plusId));plus.id=plusId;plus.disabled=i.n===99;
   const remove=button(null,"Quitar "+label,"plain",()=>quantity(i.id,0),"trash");
   const thumb=photo(catalog[Number(i.id.split("-")[0])]);
   thumb.alt="";
   thumb.loading="lazy";
   qty.append(minus,q,plus,remove);row.append(thumb,data,node("strong",money(i.cents*i.n),"money"),qty);return row;
  }):[node("p","Todavía no agregas ningún mueble.","muted")]));
 }
 if(stage===2)$("review-lines").replaceChildren(...compact(list));
 document.body.classList.toggle("quote-cta-active",stage===3&&quotePath&&!d.available&&Boolean(offer));
 if(stage===3){
  const isPending=quotePath&&!d.available;
  $("step3").textContent=isPending?"4. Cotización":"4. Pago";
  $("title").textContent=isPending?"Cotización de prueba":"Pago de prueba";
  $("final-heading").textContent=isPending?"Seguimiento de la cotización":"Seguimiento del pedido";
  $("receipt").textContent=(isPending?"Cotización":"Pedido")+" de prueba · "+n+" "+(n===1?"unidad":"unidades")+" · "+(quotedSubtotal?"Selección original ":"Muebles con IVA ")+money(subtotal);
  $("details-summary").textContent=orderDetails?.text??"";
  $("order-status").textContent=status==="approved"?"Pago simulado aprobado. No se realizó ningún cargo.":status==="cancelled"?"Pago simulado cancelado. Puedes volver a probar.":isPending?(offer?"Revisa el total y acéptalo para abrir PayPhone de prueba.":"Define el total de prueba para continuar al pago."):(quotePath?"Cotización de prueba aceptada. Puedes simular el pago.":"Pedido de prueba listo para simular el pago.");
  $("quote-panel").hidden=!isPending||Boolean(offer);
  $("quote-offer").hidden=!isPending||!offer;
  if(offer){
   $("offer-items").textContent=money(offer.items);$("offer-shipping").textContent=money(offer.cents);$("offer-services").textContent=money(offer.services);
   $("offer-total").textContent=money(offer.items+offer.cents+offer.services);
   $("offer-mobile-total").textContent="Total simulado: "+$("offer-total").textContent;
   $("quote-description").textContent="Fabricación: "+offer.production+" días · Entrega: "+offer.transit+" días (ejemplo).";
  }
  if(quotePath&&d.available&&offer)$("details-summary").textContent+=" · Fabricación: "+offer.production+" días; entrega: "+offer.transit+" días (plazos de prueba).";
  $("pay").hidden=!d.available||status==="approved";$("pay").disabled=!d.available||status==="approved";
  $("pay-explainer").hidden=!d.available||status==="approved";
  $("edit-order").hidden=status==="approved";
  $("sim-amount").textContent=d.available?"Total de la simulación: "+money(subtotal+d.cents+services):"Sin total aprobado.";
 }else $("step3").textContent="4. Cotizar o pagar";
}
function createOrder(){
 if(refreshCart()||!canProceed()||stage!==2)return;
 discardStale();
 loadOrder(readLocal(resultStorage));
 persistResult();
 history.pushState({smResult:true},"",location.pathname+location.search+"#resultado");
 nav(3);
 if(orderDelivery.available&&status!=="approved")$("payment").showModal();
}
function days(s,minimum){return typeof s==="string"&&/^\d{1,3}$/.test(s.trim())&&Number(s)>=minimum?Number(s):null;}
$("quote-send").addEventListener("click",()=>{
 if(refreshCart()||!order||!quotePath||orderDelivery.available||offer)return;
 const candidate=validOffer();
 if(!candidate){
  $("quote-error").textContent="Completa los tres importes y los plazos en días. Si un servicio no tiene costo, escribe 0.";return;
 }
 offer=candidate;persistResult();$("quote-error").textContent="";render();$("quote-accept").focus();
});
$("quote-example").addEventListener("click",()=>{
 if(refreshCart()||!order||!quotePath||orderDelivery?.available)return;
 fillExample();persistResult();$("quote-error").textContent="";render();$("quote-accept").focus();
});
$("quote-edit").addEventListener("click",()=>{
 if(refreshCart()||!order||!quotePath||orderDelivery?.available)return;
 offer=null;persistResult();render();$("quote-sim").open=true;$("quote-items").focus();
});
$("quote-accept").addEventListener("click",()=>{
 if(refreshCart()||!order||!quotePath||orderDelivery.available||!offer)return;
 orderDelivery={...offer,available:true,label:"Cotización simulada aceptada"};persistResult();render();$("payment").showModal();
});
$("edit-order").addEventListener("click",leaveResult);
$("review-step").addEventListener("click",()=>{if(stage===3)leaveResult();});
for(const b of document.querySelectorAll("[data-go]"))b.addEventListener("click",()=>nav(Number(b.dataset.go)));
$("review").addEventListener("click",()=>{if(cart.size)go("checkout");});$("order").addEventListener("click",createOrder);
$("summary-next").addEventListener("click",()=>stage===2?createOrder():go(stage===1?"checkout":"carrito"));
$("reset").addEventListener("click",reset);
$("pay").addEventListener("click",()=>{if(!refreshCart()&&order&&orderDelivery?.available&&status!=="approved")$("payment").showModal();});
$("approve").addEventListener("click",()=>{if(refreshCart()||!order||!orderDelivery?.available||status==="approved")return;status="approved";persistResult();$("payment").close();render();$("reset").focus();say("Pago de prueba aprobado. No se realizó ningún cargo.");});
function cancelPayment(){if(refreshCart()||!order||!orderDelivery?.available||status==="approved")return;status="cancelled";persistResult();$("payment").close();render();$("pay").focus();say("Pago de prueba cancelado.");}
$("cancel").addEventListener("click",cancelPayment);
$("payment").addEventListener("cancel",event=>{event.preventDefault();cancelPayment();});
const storeMenu=document.querySelector(".sm-mobile-menu");
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&storeMenu?.open&&!$("payment").open){storeMenu.open=false;storeMenu.querySelector("summary")?.focus();}});
for(const id of deliveryIds)$(id).addEventListener("input",saveDelivery);
for(const id of quoteIds)$(id).addEventListener("input",()=>{if(stage===3&&quotePath&&!offer)persistResult();});
$("demo-point").addEventListener("click",()=>{$("local-lat").value="-2.9031";$("local-lon").value="-79.0045";saveDelivery();});
$("sample-rates").addEventListener("click",()=>{for(const [id,value] of Object.entries({"r1-max":"5","r1-fee":"15","r2-max":"12","r2-fee":"25","r3-max":"25","r3-fee":"45"}))$(id).value=value;saveDelivery();say("Tarifas de ejemplo cargadas. No son tarifas de la tienda.");});
const initialStage={carrito:1,checkout:2}[document.body.dataset.page]??0;
function refreshCart(){
 const old=JSON.stringify(cartKey());
 cart=restoreCart();
 if(old===JSON.stringify(cartKey()))return false;
 if(initialStage===2){syncCheckout(false);feedback("El carrito cambió en otra pestaña. Revisa el nuevo total antes de continuar.");}
 else render();
 say("El carrito se actualizó.");
 return true;
}
window.addEventListener("storage",e=>{if(sharedCart&&(e.key===sharedCartKey||e.key===null))refreshCart();});
window.addEventListener("focus",refreshCart);
if(initialStage===2){
 restoreFields(deliveryIds,readLocal(checkoutStorage));
 syncCheckout(false);
 window.addEventListener("popstate",()=>syncCheckout());
}else nav(initialStage,false);
window.addEventListener("pageshow",event=>{
 if(!event.persisted)return;
 cart=restoreCart();
 if(initialStage===2){restoreFields(deliveryIds,readLocal(checkoutStorage));syncCheckout(false);}
 else nav(initialStage,false);
});
})();
