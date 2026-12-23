import {isAdmin,page} from "./payphone-probe.mjs";
import {validateCustomer} from "./payphone-customer.mjs";
export const PREVIEW_ADMIN="/api/admin/datos-cliente-preparacion";
const HOST="supermuebles-cuenca.andresdelgado1984.workers.dev",ORIGIN="https://"+HOST;
const ESC=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const style='style="width:100%;padding:10px;border:1px solid #c7bcae;border-radius:6px"';
const fixture=Object.freeze({name:"Cliente de prueba 01",email:"cliente01@example.invalid",phone:"+12025550100",city:"guayaquil",address:"Dirección ficticia TEST 100",reference:"Referencia ficticia"});
export function customerFields(values=fixture,{readonly=false}={}){
 const f=(key,label,type="text",required=true)=>'<label>'+label+'<input '+style+' name="'+key+'" type="'+type+'" value="'+ESC(values[key])+'" '+(required?"required ":"")+(readonly?"readonly":"")+'></label>';
 return '<h2>Datos de contacto</h2>'+f("name","Nombre y apellido")+f("email","Correo","email")+f("phone","Teléfono","tel")+'<h2>Dirección de entrega</h2><label>Ciudad<select '+style+' name="city"><option value="guayaquil" selected>Guayaquil</option></select></label>'+f("address","Dirección")+f("reference","Referencia","text",false);
}
export async function previewCustomer(req,env){
 const u=new URL(req.url);if(u.hostname!==HOST||u.pathname.replace(/\/$/,"")!==PREVIEW_ADMIN)return null;
 if(!await isAdmin(req,env))return page("Acceso reservado","<p>Solo administradores.</p>",401);
 const extra={"Referrer-Policy":"same-origin"};
 if(req.method==="POST"){
  if(req.headers.get("Origin")!==ORIGIN||Number(req.headers.get("Content-Length")||0)>4000)return page("Solicitud no autorizada","",403,extra);
  try{const f=await req.formData();if(f.get("test")!=="yes"||Object.keys(fixture).some(k=>f.get(k)!==fixture[k]))throw Error("Solo datos ficticios");const data=validateCustomer(Object.fromEntries(Object.keys(fixture).map(k=>[k,f.get(k)])),"envio");
   return page("Formulario validado",'<p>Datos ficticios comprobados. No se guardó información de ninguna persona real, ni se envió correo o mensajes.</p><p>El formulario de producción requerirá una clave independiente de protección de datos y aprobación antes de activarse.</p><p>Ciudad: '+ESC(data.city)+' · destino de prueba.</p><a class="btn" href="'+PREVIEW_ADMIN+'">Volver a la vista previa</a>',200,extra);
  }catch{return page("Datos rechazados",'<p>Esta prueba solo acepta los valores ficticios predeterminados. No se guardaron datos.</p><a href="'+PREVIEW_ADMIN+'">Volver</a>',400,extra);}
 }
 if(req.method!=="GET")return page("Método no permitido","",405,extra);
 return page("Vista previa de datos del comprador",'<p>Vista previa de los campos de producción. En TEST solo admite datos sintéticos; no guarda datos personales. La información de pago nunca se solicita aquí.</p><form method="post" action="'+PREVIEW_ADMIN+'">'+customerFields(fixture,{readonly:true})+'<label><input type="checkbox" name="test" value="yes" required> Datos ficticios de prueba.</label><button>Validar formulario TEST</button></form><p><a href="/api/admin/preparacion-produccion">Volver a preparación</a></p>',200,extra);
}
