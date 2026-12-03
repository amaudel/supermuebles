(()=>{
 const k="supermuebles:prueba-milton:carrito:v1";
 const menu=document.querySelector(".sm-mobile-menu");
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&menu?.open){menu.open=false;menu.querySelector("summary")?.focus();}});
 const apply=()=>{
  let n=0;
  try{
   const v=JSON.parse(localStorage.getItem(k+":compartido")??sessionStorage.getItem(k)??"[]");
   if(Array.isArray(v))for(const row of v)if(Array.isArray(row)&&typeof row[0]==="string"&&/^\d+-\d+$/.test(row[0])&&Number.isInteger(row[1])&&row[1]>0&&row[1]<=99)n+=row[1];
  }catch{}
  const a=document.getElementById("sm-demo-cart"),c=document.getElementById("count");
  if(c)c.textContent=String(n);
  if(a)a.setAttribute("aria-label","Carrito de prueba: "+n+(n===1?" artículo":" artículos"));
 };
 apply();window.addEventListener("pageshow",apply);window.addEventListener("focus",apply);
 window.addEventListener("storage",e=>{if(e.key===null||e.key===k+":compartido")apply();});
})();
