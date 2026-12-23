// Production-ready validation and encryption primitives; no production route is enabled.
// Never use payment tokens or administrative codes as customer-data keys.
const enc=new TextEncoder(),dec=new TextDecoder();
const text=(v,min,max,label)=>{if(typeof v!=="string")throw Error(label+" inválido");const s=v.trim().replace(/\s+/g," ");if(s.length<min||s.length>max||/[\u0000-\u001f\u007f<>]/.test(s))throw Error(label+" inválido");return s;};
const allowedCities=["cuenca","quito","guayaquil","otro","retiro"];
export function validateCustomer(input,mode){
 if(!["envio","retiro"].includes(mode)||!input||typeof input!=="object")throw Error("Entrega inválida");
 const name=text(input.name,3,100,"Nombre");
 const email=text(input.email,5,150,"Correo").toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("Correo inválido");
 const phone=text(input.phone,9,24,"Teléfono").replace(/[\s()-]/g,"");if(!/^\+?[0-9]{9,15}$/.test(phone))throw Error("Teléfono inválido");
 const city=mode==="retiro"?"retiro":input.city;
 if(!allowedCities.includes(city)||mode==="envio"&&city==="retiro")throw Error("Ciudad inválida");
 const locality=city==="otro"?text(input.locality,2,80,"Ciudad o cantón"):null;
 const address=mode==="envio"?text(input.address,8,180,"Dirección"):null;
 const reference=mode==="envio"&&input.reference?text(input.reference,2,120,"Referencia"):null;
 return {name,email,phone,city,locality,address,reference};
}
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=v=>Uint8Array.from(atob(v.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(v.length/4)*4,"=")),c=>c.charCodeAt(0));
async function encryptionKey(env){
 if(env.COMMERCE_MODE!=="PRODUCTION"||env.PRODUCTION_APPROVED!=="yes"||typeof env.CUSTOMER_DATA_KEY!=="string")throw Error("Producción no habilitada");
 const raw=unb64(env.CUSTOMER_DATA_KEY);if(raw.length!==32)throw Error("Clave de protección inválida");return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
const aad=orderID=>{if(typeof orderID!=="string"||!/^[A-Z0-9-]{10,80}$/i.test(orderID))throw Error("Referencia inválida");return enc.encode("supermuebles-customer-v1:"+orderID);};
export async function sealCustomer(env,orderID,input,mode){
 const data=validateCustomer(input,mode),key=await encryptionKey(env),iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(orderID)},key,enc.encode(JSON.stringify(data))));
 return "v1."+b64(iv)+"."+b64(encrypted);
}
export async function openCustomer(env,orderID,sealed,{authorized=false}={}){
 if(!authorized)throw Error("Acceso no autorizado");const key=await encryptionKey(env),parts=String(sealed).split(".");if(parts.length!==3||parts[0]!=="v1")throw Error("Formato inválido");
 return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(parts[1]),additionalData:aad(orderID)},key,unb64(parts[2]))));
}
// TEST simulates the actual form, but stores only allowlisted fictional fixtures.
export const TEST_PROFILES=Object.freeze({
 demo1:Object.freeze({name:"Cliente de prueba 01",email:"cliente01@example.invalid",phone:"+12025550100"}),
 demo2:Object.freeze({name:"Cliente de prueba 02",email:"cliente02@example.invalid",phone:"+12025550101"})
});
export function validateFixtureInputs(form,profile){
 if(!Object.hasOwn(TEST_PROFILES,profile))throw Error("Perfil de prueba inválido");
 const p=TEST_PROFILES[profile];
 // If an actual input differs from the reserved fixture, reject it before persistence.
 for(const k of ["name","email","phone"]){const val=form.get("customer_"+k);if(val!==null&&val!==p[k])throw Error("Solo puedes utilizar datos ficticios del perfil seleccionado");}
 return p;
}
