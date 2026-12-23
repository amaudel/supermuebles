// Test-only operational fulfillment. Payment status is untouched.
const TABLE="payphone_guest_test_fulfillment";
const CREATE="CREATE TABLE IF NOT EXISTS "+TABLE+" (guest_id TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 3), state TEXT NOT NULL CHECK(state IN ('EN_PREPARACION','LISTO_RETIRO','EN_RUTA','RETIRADO','ENTREGADO')), created_at TEXT NOT NULL, PRIMARY KEY(guest_id,seq))";
export const PROFILES=Object.freeze({
 demo1:Object.freeze({name:"Cliente de prueba 01",email:"cliente01@example.invalid",phone:"+1 202-555-0100"}),
 demo2:Object.freeze({name:"Cliente de prueba 02",email:"cliente02@example.invalid",phone:"+1 202-555-0101"})
});
export function fixtureDelivery(profile,city,address){
 if(!Object.hasOwn(PROFILES,profile)||!["domicilio1","domicilio2"].includes(address))throw Error("Selecciona datos ficticios de prueba");
 const contact={...PROFILES[profile]};
 return {contact,address:city==="retiro"?"Fábrica de Turi (retiro de prueba)":(address==="domicilio1"?"Domicilio ficticio A":"Domicilio ficticio B")+" · "+({cuenca:"Cuenca",quito:"Quito",guayaquil:"Guayaquil",otro:"Otra ciudad"})[city]};
}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const fulfillmentLabel=s=>({PAGO_CONFIRMADO:"Pago TEST confirmado",EN_PREPARACION:"En preparación",LISTO_RETIRO:"Listo para retiro",EN_RUTA:"En camino",RETIRADO:"Retirado",ENTREGADO:"Entregado"})[s]||"Pendiente";
function sequence(row){const d=JSON.parse(row.delivery_json);return d.mode==="retiro"?["EN_PREPARACION","LISTO_RETIRO","RETIRADO"]:["EN_PREPARACION","EN_RUTA","ENTREGADO"];}
export function nextStage(row,events){if(row.status!=="PAGO_CONFIRMADO")return null;return sequence(row)[events.length]||null;}
export async function readTracking(db,id){
 try{return (await db.prepare("SELECT seq,state,created_at FROM "+TABLE+" WHERE guest_id=? ORDER BY seq").bind(id).all()).results||[];}
 catch(e){if(/no such table/i.test(String(e)))return [];throw e;}
}
export async function readRecentTracking(db){
 try{const rows=(await db.prepare("SELECT guest_id,seq,state,created_at FROM "+TABLE+" WHERE guest_id IN (SELECT id FROM payphone_guest_test ORDER BY created_at DESC LIMIT 50) ORDER BY guest_id,seq").all()).results||[];const by=Object.create(null);for(const r of rows)(by[r.guest_id]??=[]).push(r);return by;}
 catch(e){if(/no such table/i.test(String(e)))return {};throw e;}
}
export async function advanceTracking(db,row,target,expected){
 if(!row||row.status!=="PAGO_CONFIRMADO"||typeof expected!=="string"||!/^\d$/.test(expected))throw Error("Solo pedidos TEST pagados");
 const events=await readTracking(db,row.id),next=nextStage(row,events);
 if(!next||next!==target||String(events.length)!==expected)throw Error("Etapa inválida o vista desactualizada");
 await db.prepare(CREATE).run();
 const seq=events.length+1;
 const q=await db.prepare("INSERT INTO "+TABLE+" (guest_id,seq,state,created_at) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM payphone_guest_test WHERE id=? AND status='PAGO_CONFIRMADO') AND (SELECT count(*) FROM "+TABLE+" WHERE guest_id=?)=? ON CONFLICT(guest_id,seq) DO NOTHING").bind(row.id,seq,target,new Date().toISOString(),row.id,row.id,events.length).run();
 if(q.meta?.changes!==1)throw Error("Etapa ya registrada");
}
export function contactDetails(row){const d=JSON.parse(row.delivery_json);if(!d.contact||!d.address)return '<p>Compra TEST anterior a la captura de datos de entrega.</p>';return '<p><strong>Datos ficticios de entrega</strong><br>'+esc(d.contact.name)+'<br>'+esc(d.contact.email)+'<br>'+esc(d.contact.phone)+'<br>Destino: '+esc(d.address)+'</p>';}
export function trackingView(row,events,admin=false){
 if(row.status!=="PAGO_CONFIRMADO")return "";
 const flow=sequence(row),current=events.at(-1)?.state||"PAGO_CONFIRMADO",date=t=>new Intl.DateTimeFormat("es-EC",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Guayaquil"}).format(new Date(t));
 const timeline='<ol style="padding-left:22px">'+['PAGO_CONFIRMADO',...flow].map((s,i)=>{const event=i?events[i-1]:null,done=i===0||!!event;return '<li style="padding:7px 0;color:'+(done?'#176448':'#65594d')+'"><strong>'+(done?'✓ ':'○ ')+esc(fulfillmentLabel(s))+'</strong>'+(event?' · '+esc(date(event.created_at)):'')+'</li>';}).join("")+'</ol>';
 const next=nextStage(row,events),controls=admin&&next?'<form method="post" action="/api/admin/compras-invitado"><input type="hidden" name="action" value="track"><input type="hidden" name="id" value="'+esc(row.id)+'"><input type="hidden" name="expected" value="'+events.length+'"><input type="hidden" name="stage" value="'+next+'"><label><input type="checkbox" name="test" value="yes" required> Actualizo solo el estado logístico TEST.</label><button>Marcar: '+esc(fulfillmentLabel(next))+'</button></form>':'';
 return '<section style="background:#f7f4ee;border:1px solid #d9d1c5;border-radius:12px;padding:14px;margin:18px 0"><h2>Seguimiento de entrega TEST</h2><p>Estado actual: <strong>'+esc(fulfillmentLabel(current))+'</strong>. Simulación logística, no es una entrega real.</p>'+timeline+controls+'</section>';
}
