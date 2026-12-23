import {personalToken,personalSession,allowedPersonal} from './admin-users.mjs';
import {prepareTest,confirmTest} from "./payphone.mjs";
const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev";
const ORIGIN="https://"+HOST;
const START="/api/admin/payphone-prueba";
const RETURN="/pago/resultado";
const STATE="sm_pp_test";
const AMOUNT=115; // A fixed, clearly labeled fictitious charge; never a store order.
const ttl=20*60;
const txt=new TextEncoder();
const H={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://pay.payphonetodoesposible.com; base-uri 'none'; frame-ancestors 'none'"};
const now=()=>Math.floor(Date.now()/1000);
function cookie(request,name){return (request.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="))?.slice(name.length+1)||"";}
async function mac(secret,message){const k=await crypto.subtle.importKey("raw",txt.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return [...new Uint8Array(await crypto.subtle.sign("HMAC",k,txt.encode(message)))].map(x=>x.toString(16).padStart(2,"0")).join("");}
function eq(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function isAdmin(req,env){
 if(!env.ADMIN_CODE||!env.DB)return false;
 if(personalToken(req)){const u=await personalSession(req,env.DB);return !!u&&allowedPersonal(u.role,new URL(req.url).pathname);}
 const [exp,encoded,sig,...rest]=cookie(req,"sm_admin").split(".");
 if(rest.length||!/^\d{1,12}$/.test(exp||"")||Number(exp)<now()||!encoded||!sig)return false;
 try {const email=new TextDecoder().decode(Uint8Array.from(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0)));
 if(!eq(sig,await mac(env.ADMIN_CODE,"admin."+exp+"."+email)))return false;
 return !!await env.DB.prepare("SELECT id FROM admin_users WHERE email = ? AND active = 1 AND role NOT IN ('operational_admin','seller')").bind(email).first();}
 catch{return false;}
}
async function isOwner(req,env){
 if(personalToken(req)||!await isAdmin(req,env))return false;
 try{const encoded=cookie(req,"sm_admin").split(".")[1];const email=new TextDecoder().decode(Uint8Array.from(atob(encoded.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0)));return !!await env.DB.prepare("SELECT id FROM admin_users WHERE email=? AND active=1 AND role='admin'").bind(email).first()}catch{return false}
}
function page(title,body,status=200,extra={}){
 return new Response('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+' | Supermuebles</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#f4f1ec;color:#30281f;font:16px/1.6 system-ui,sans-serif}main{width:min(100%,520px);background:#fff;padding:clamp(22px,6vw,42px);border-radius:18px;border:1px solid #d9d1c5}small{font-weight:700;letter-spacing:.12em;color:#735335}h1{font-size:clamp(26px,5vw,36px);line-height:1.16;margin:12px 0}b.badge{display:inline-block;margin:8px 0;background:#ffefc7;color:#644b18;padding:6px 10px;font-size:13px;border-radius:6px}button,a.btn{display:inline-block;border:0;background:#594431;color:white;padding:12px 18px;border-radius:8px;text-decoration:none;font:inherit;font-weight:700;cursor:pointer}label{display:block;margin:16px 0}a{color:#594431}p{margin:12px 0}</style></head><body><main><small>SUPERMUEBLES CUENCA</small><h1>'+title+'</h1><b class="badge">PRUEBA PRIVADA · SIN PEDIDOS REALES</b>'+body+'</main></body></html>',{status,headers:{...H,...extra}});
}
function signedCookie(value){return STATE+"="+value+"; Path="+RETURN+"; Max-Age="+ttl+"; HttpOnly; Secure; SameSite=Lax";}
const pendingPage=()=>page("Pago no confirmado","<p>No tenemos una transacción de prueba válida en este navegador. No se registró ningún pedido.</p><a class=\"btn\" href=\""+START+"\">Volver a la prueba</a>",400);
const apiEnv=env=>({PAYPHONE_MODE:"TEST",PAYPHONE_TOKEN:env.PAYPHONE_TOKEN,PAYPHONE_STORE_ID:env.PAYPHONE_STORE_ID});
async function signed(env,parts){const message=parts.join(".");return message+"."+await mac(env.PAYPHONE_TOKEN,"supermuebles-payphone-test-v1."+message);}
async function verified(env,req){const fields=cookie(req,STATE).split(".");if(fields.length!==6||!env.PAYPHONE_TOKEN)return null;const sig=fields.pop();const [expiration,tx,phase,processor,status]=fields;if(!/^\d+$/.test(expiration)||Number(expiration)<now()||!/^TEST[a-f0-9]{24}$/.test(tx)||!eq(sig,await mac(env.PAYPHONE_TOKEN,"supermuebles-payphone-test-v1."+fields.join("."))))return null;return {expiration,tx,phase,processor,status};}
export async function payphoneProbe(request,env,fetcher=fetch){
 const url=new URL(request.url);if(url.hostname!==HOST)return null;
 const path=url.pathname.replace(/\/$/,"");
 if(path!==START&&path!==RETURN)return null;
 if(path===RETURN&&!url.searchParams.has("id")&&!url.searchParams.has("clientTransactionId"))return null;
 if(path===START){
  if(!await isAdmin(request,env))return page("Acceso reservado","<p>Inicia sesión con tu usuario de administración y vuelve a esta página.</p><a class=\"btn\" href=\"/admin/\">Entrar al panel</a>",401);
  if(!env.PAYPHONE_TOKEN||!env.PAYPHONE_STORE_ID)return page("Credenciales pendientes","<p>Falta completar la configuración segura del servidor.</p>",503);
  if(request.method==="GET")return page("Prueba de PayPhone","<p>Esta prueba usa un importe fijo ficticio de <strong>$1,15</strong>. No utiliza el carrito ni registra pedidos. Verifica que la aplicación WEB de PayPhone sigue en <strong>Prueba</strong>.</p><form method=\"post\" action=\""+START+"\"><label><input type=\"checkbox\" name=\"test\" value=\"yes\" required> Confirmo que PayPhone está en modo Prueba.</label><button>Comenzar simulación en PayPhone</button></form><p><a href=\"/pedido/prueba-milton/checkout\">Volver al checkout</a></p>");
  if(request.method!=="POST")return page("Método no permitido","",405);
  if(request.headers.get("Origin")!==ORIGIN||Number(request.headers.get("Content-Length")||0)>1000)return page("Solicitud no autorizada","",403);
  if((await request.formData().catch(()=>null))?.get("test")!=="yes")return page("Confirma el modo de prueba","<p>No se ha iniciado ningún pago.</p>",400);
  if(env.LIMITE_PEDIDOS && !(await env.LIMITE_PEDIDOS.limit({key:"payphone-probe:"+ (request.headers.get("CF-Connecting-IP")||"local")})).success)return page("Espera un momento","<p>Demasiados intentos de prueba.</p>",429);
  try{
   const tx="TEST"+crypto.randomUUID().replace(/-/g,"").slice(0,24);
   const result=await prepareTest(apiEnv(env),{id:tx,base:100,tax:15,exempt:0,total:AMOUNT},fetcher);
   const state=await signed(env,[String(now()+ttl),tx,"pending","0","none"]);
   const payURL=result.card||result.phone;
   // A top-level browser navigation from our domain, not an iframe.
   return new Response(null,{status:303,headers:{...H,Location:payURL,"Set-Cookie":signedCookie(state)}});
  }catch(e){const safe = /^PayPhone rechazó la solicitud \(HTTP [1-5]\d{2}( · código \d{1,6})?\)$/.test(e?.message||"") || ["PayPhone no respondió","Respuesta de PayPhone inválida","No existe un enlace de pago seguro","Prueba no configurada","Total inválido"].includes(e?.message) ? e.message : "Error interno al iniciar la prueba"; return page("PayPhone no inició la prueba","<p><strong>"+safe+"</strong></p><p>Comprueba que la aplicación WEB esté en modo Prueba, que el dominio y la URL de respuesta coincidan, y que las credenciales sean correctas.</p><a href=\""+START+"\">Volver a intentar</a>",502);}
 }
 if(request.method==="HEAD")return new Response(null,{status:200,headers:H});
 if(request.method!=="GET")return page("Método no permitido","",405);
 const state=await verified(env,request);
 const idStr=url.searchParams.get("id")||"";
 const tx=url.searchParams.get("clientTransactionId")||"";
 if(!state||state.tx!==tx||!/^\d{1,15}$/.test(idStr)||Number(idStr)<=0||url.searchParams.getAll("id").length!==1||url.searchParams.getAll("clientTransactionId").length!==1)return pendingPage();
 const describe=(status)=>page(status==="approved"?"Prueba aprobada por PayPhone":"Prueba cancelada por PayPhone",status==="approved"?"<p>PayPhone confirmó el importe de prueba de <strong>$1,15 USD</strong>. No se ha registrado ningún pedido de tienda.</p><a class=\"btn\" href=\""+START+"\">Volver a pruebas</a>":"<p>El proveedor confirmó una cancelación. No se registró ningún pedido.</p><a class=\"btn\" href=\""+START+"\">Volver a pruebas</a>");
 if(state.phase==="finished"){if(state.processor!==idStr||!["approved","cancelled"].includes(state.status))return pendingPage();return describe(state.status);}
 if(state.phase!=="pending")return pendingPage();
 try {
  const result=await confirmTest(apiEnv(env),{id:tx,total:AMOUNT},{id:Number(idStr),clientTxId:tx},fetcher);
  const out=describe(result.status);
  out.headers.append("Set-Cookie",signedCookie(await signed(env,[state.expiration,tx,"finished",idStr,result.status])));
  return out;
 }catch{return page("No se pudo confirmar la prueba","<p>No se ha marcado ningún pago como aprobado. Comprueba el estado en PayPhone antes de volver a intentar.</p><a href=\""+START+"\">Volver</a>",502);}
}

export {isAdmin,isOwner,mac,eq,page};
