// RELEASE CANDIDATE ONLY. Not imported by payphone-return.js and never deployed as a live route.
// Prepares encrypted customer/order persistence. Integration, inventory reservations, reconciliation,
// invoice delivery, and explicit go-live approval are required before accepting production orders.
import {sealCustomer} from "./payphone-customer.mjs";
import {itemSellable,itemQtyAllowed} from "./payphone-catalog.mjs";
import {configuredDelivery,taxSplit} from "./payphone-settings.mjs";
const TEST_D1="c3e2a088-7bb4-4f17-842b-c9071797ed66";
export function requireLiveCandidate(env,host){
 if(env.COMMERCE_MODE!=="PRODUCTION"||env.PRODUCTION_APPROVED!=="yes"||!env.LIVE_DB||env.LIVE_DB===env.DB||!env.LIVE_DB_ID||env.LIVE_DB_ID===TEST_D1||env.COMMERCE_HOST!==host||host.endsWith(".workers.dev")||!env.CUSTOMER_DATA_KEY||!env.PAYPHONE_LIVE_TOKEN||!env.PAYPHONE_LIVE_STORE_ID)throw Error("La salida a producción sigue bloqueada");
}
export const LIVE_ORDER_SQL=`CREATE TABLE IF NOT EXISTS orders_online_live_candidate (
 id TEXT PRIMARY KEY CHECK(id LIKE 'LIVE-%'),
 request_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL,
 customer_encrypted TEXT NOT NULL,
 lines_json TEXT NOT NULL,
 delivery_city TEXT NOT NULL,
 delivery_mode TEXT NOT NULL CHECK(delivery_mode IN ('retiro','envio')),
 merchandise_cents INTEGER NOT NULL CHECK(merchandise_cents > 0),
 shipping_cents INTEGER NOT NULL CHECK(shipping_cents >= 0),
 services_cents INTEGER NOT NULL CHECK(services_cents >= 0),
 total_cents INTEGER NOT NULL CHECK(total_cents > 0),
 base_cents INTEGER NOT NULL CHECK(base_cents >= 0),
 tax_cents INTEGER NOT NULL CHECK(tax_cents >= 0),
 policy_revision TEXT NOT NULL,
 settings_revision TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('PENDING_VERIFICATION','QUOTATION_REQUIRED','PAGO_SOLICITADO','PAGO_CONFIRMADO','PAGO_CANCELADO')),
 provider_reference TEXT UNIQUE,
 provider_id INTEGER UNIQUE,
 CHECK(total_cents=merchandise_cents+shipping_cents+services_cents),
 CHECK(total_cents=base_cents+tax_cents)
);`;
export async function prepareLiveCandidate(env,{host,requestKey,items,customer,delivery,catalog,settings,policy,acceptedRevision}){
 requireLiveCandidate(env,host);
 if(!policy?.commercialConfirmed||!policy?.privacyConfirmed||!policy.revision||policy.revision!==acceptedRevision)throw Error("Condiciones no confirmadas");
 if(!settings?.freeShipping||!settings.revision)throw Error("Política de entrega no confirmada");
 if(typeof requestKey!=="string"||!/^[0-9a-f-]{36}$/i.test(requestKey)||!Array.isArray(items)||!items.length||items.length>30)throw Error("Carrito inválido");
 const seen=new Set(),lines=[];
 for(const it of items){if(!Array.isArray(it)||it.length!==2||typeof it[0]!=="string"||!/^[0-9]{1,3}-[0-9]{1,3}$/.test(it[0])||seen.has(it[0]))throw Error("Variante inválida");const [sku,qty]=it,[i,j]=sku.split("-").map(Number),p=catalog[i],v=p?.items?.[j];if(!v?.verified||!itemSellable(v,sku)||!itemQtyAllowed(v,qty)||v.availability==="POR_CONFIRMAR")throw Error("Variante comercial no confirmada");seen.add(sku);const unit=Math.round(v.price*100);lines.push({sku,qty,model:p.name,variant:v.name,unit_cents:unit,line_cents:unit*qty});}
 const merchandise=lines.reduce((n,x)=>n+x.line_cents,0);if(!Number.isSafeInteger(merchandise)||merchandise<=0||merchandise>1000000)throw Error("Importe fuera de límite");
 if(!delivery||!["retiro","envio"].includes(delivery.mode)||delivery.mode==="envio"&&delivery.city!==customer?.city)throw Error("Destino inconsistente");
 const calc=configuredDelivery(delivery,settings);if(!calc.available)throw Error("Requiere cotización manual validada; no se inicia un cobro");
 const shipping=calc.cents,services=calc.services,total=merchandise+shipping+services;if(total>1000000||shipping!==0)throw Error("Total o política inválidos");
 const {base,tax}=taxSplit(total,settings),id="LIVE-"+crypto.randomUUID().toUpperCase(),encrypted=await sealCustomer(env,id,customer,delivery.mode);
 // A candidate has no provider operation. Inventory must be reserved atomically by the final integration.
 const r=await env.LIVE_DB.prepare("INSERT INTO orders_online_live_candidate (id,request_key,created_at,customer_encrypted,lines_json,delivery_city,delivery_mode,merchandise_cents,shipping_cents,services_cents,total_cents,base_cents,tax_cents,policy_revision,settings_revision,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING_VERIFICATION') ON CONFLICT(request_key) DO NOTHING").bind(id,requestKey,new Date().toISOString(),encrypted,JSON.stringify(lines),delivery.mode==="retiro"?"retiro":delivery.city,delivery.mode,merchandise,shipping,services,total,base,tax,policy.revision,settings.revision).run();
 if(r.meta?.changes!==1)throw Error("Solicitud ya registrada. Consultar por canal seguro.");
 return {id,total,status:"PENDING_VERIFICATION"};
}
