const SM_DELIVERY=(()=>{
 const origin={lat:-2.9472789,lon:-78.9971495};
 const cityName={cuenca:"Cuenca",guayaquil:"Guayaquil",quito:"Quito",otro:"Otra ciudad"};
 const waiting=reason=>({available:false,cents:null,reason});
 const cents=value=>{const v=String(value??"").trim().replace(",",".");if(!/^\d{1,4}(?:\.\d{1,2})?$/.test(v))return null;const [whole,decimal=""]=v.split(".");return 100*Number(whole)+Number(decimal.padEnd(2,"0"));};
 const bound=(v,min,max)=>{const s=String(v??"").replace(",",".").trim();if(!/^-?\d+(?:\.\d{1,8})?$/.test(s))return null;const n=Number(s);return Number.isFinite(n)&&n>=min&&n<=max?n:null;};
 function km(lat,lon){
  lat=bound(lat,-90,90);lon=bound(lon,-180,180);
  if(lat===null||lon===null)return null;
  const rad=n=>n*Math.PI/180;
  const a=Math.sin(rad(lat-origin.lat)/2)**2+Math.cos(rad(origin.lat))*Math.cos(rad(lat))*Math.sin(rad(lon-origin.lon)/2)**2;
  return 2*6371*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
 }
 function quote(x){
  if(x.mode==="retiro"&&!x.custom)return {available:true,cents:0,label:"Retiro de prueba en Turi"};
  if(x.mode!=="retiro"&&x.special)return waiting("Requiere cotización: acceso o maniobras especiales.");
  if(x.custom)return waiting("Requiere cotización: hay una pieza sin especificar o se pidió un juego completo.");
  const c=cityName[x.city];
  if(!c||x.city==="otro")return waiting("Requiere cotización: ese destino no tiene una ruta configurada.");
  if(x.city!=="cuenca")return waiting("Requiere cotización: flete y fecha de entrega a "+c+" por confirmar.");
  if(x.service!=="puerta")return waiting("Requiere cotización: entrega interior o armado por revisar.");
  const d=km(x.lat,x.lon);
  if(d===null)return waiting("Requiere cotización: elige un punto de prueba o ingresa coordenadas válidas.");
  const zones=(x.zones??[]).map((z,i)=>({id:i+1,max:bound(z.max,0.01,250),fee:cents(z.fee)}));
  if(zones.some(z=>z.max===null))return waiting("Requiere cotización: revisa los límites de las zonas.");
  zones.sort((a,b)=>a.max-b.max);
  if(zones.some((z,i)=>i&&z.max===zones[i-1].max))return waiting("Requiere cotización: dos zonas tienen el mismo alcance.");
  const zone=zones.find(z=>d<=z.max);
  if(!zone)return waiting("Requiere cotización: el destino queda fuera de cobertura ("+d.toFixed(1)+" km en línea recta).");
  if(zone.fee===null)return waiting("Requiere cotización: falta la tarifa de esa zona.");
  return {available:true,cents:zone.fee,label:"Zona "+zone.id+" de prueba, "+d.toFixed(1)+" km en línea recta"};
 }
 return {quote,km,cents};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=SM_DELIVERY;
