// Server-only adapter, no production data, no browser-side credentials.
const ROOT = "https://pay.payphonetodoesposible.com/api/button";
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const allowedOrigin = "https://pay.payphonetodoesposible.com";
function requireTest(env) {
  if (env.PAYPHONE_MODE !== "TEST" || !env.PAYPHONE_TOKEN || !env.PAYPHONE_STORE_ID) throw new Error("Prueba no configurada");
}
function cents(n) { return Number.isSafeInteger(n) && n >= 0; }
async function post(env, path, body, fetcher) {
  requireTest(env);
  let r;
  try {
    r = await fetcher(ROOT + path, {
      method:"POST", redirect:"manual",
      headers:{Authorization:"Bearer "+env.PAYPHONE_TOKEN,"Content-Type":"application/json"},
      body:JSON.stringify(body), signal:AbortSignal.timeout(10000)
    });
  } catch {
    throw Object.assign(new Error("PayPhone no respondió"),{code:"PAYPHONE_NETWORK"});
  }
  if (!r.ok) {
    // Only expose machine-readable numeric codes; never remote messages or credentials.
    let code = "";
    try {
      const e = await r.json();
      const c = String(e?.errorCode ?? e?.ErrorCode ?? "");
      if (/^\d{1,6}$/.test(c)) code = " · código " + c;
    } catch {}
    throw new Error("PayPhone rechazó la solicitud (HTTP " + r.status + code + ")");
  }
  let result;
  try { result = await r.json(); } catch { throw new Error("Respuesta de PayPhone inválida"); }
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("Respuesta de PayPhone inválida");
  return result;
}
export async function prepareTest(env, tx, fetcher=fetch) {
  if (!ID.test(tx.id)||!cents(tx.base)||!cents(tx.tax)||!cents(tx.exempt)|| !cents(tx.total) || tx.total<=0 || tx.base+tx.tax+tx.exempt!==tx.total) throw new Error("Total inválido");
  const host = "https://supermuebles-cuenca.andresdelgado1984.workers.dev";
  const result=await post(env,"/Prepare",{
    amount:tx.total, amountWithTax:tx.base, tax:tx.tax, amountWithoutTax:tx.exempt,
    clientTransactionId:tx.id, storeId:env.PAYPHONE_STORE_ID, currency:"USD",
    reference:tx.id.startsWith("GUEST")?"SUPERMUEBLES - INVITADO TEST":tx.id.startsWith("CART")?"SUPERMUEBLES - CARRITO TEST":"SUPERMUEBLES - PRUEBA SIN PEDIDO", responseUrl:host+"/pago/resultado",
    cancellationUrl:tx.id.startsWith("GUEST")&&/^[a-f0-9]{64}$/.test(tx.cancelProof||"")?host+"/pago/resultado?guestCancel=1&ref="+encodeURIComponent(tx.id)+"&proof="+tx.cancelProof:tx.id.startsWith("CART")&&/^[a-f0-9]{64}$/.test(tx.cancelProof||"")?host+"/pago/resultado?cancelCart=1&ref="+encodeURIComponent(tx.id)+"&proof="+tx.cancelProof:host+"/pedido/prueba-milton/checkout", timeZone:-5
  },fetcher);
  function safeURL(s) {
    if (typeof s!=="string") return null;
    try { const u = new URL(s); return u.origin===allowedOrigin && !u.username && !u.password ? u.href:null; } catch { return null; }
  }
  const card=safeURL(result.payWithCard), phone=safeURL(result.payWithPayPhone);
  if (!result.paymentId || (!card && !phone)) throw new Error("No existe un enlace de pago seguro");
  return {card,phone};
}
export async function confirmTest(env, expected, received, fetcher=fetch) {
  if (!ID.test(expected.id)||expected.id!==received.clientTxId||!cents(expected.total)||expected.total<=0||!Number.isSafeInteger(received.id)||received.id<=0) throw new Error("Referencia no válida");
  const r=await post(env,"/V2/Confirm",{id:received.id,clientTxId:expected.id},fetcher);
  if(r.clientTransactionId!==expected.id||Number(r.transactionId)!==received.id) throw new Error("Identificador de transacción no coincide");
  if(r.statusCode===2 && r.transactionStatus==="Canceled") return {status:"cancelled"};
  if(r.statusCode!==3||r.transactionStatus!=="Approved"||r.amount!==expected.total||r.currency!=="USD") throw new Error("Pago no confirmado o importe no coincide");
  // Only return a minimal status; never card, customer, authorization or token.
  return {status:"approved",amount:r.amount,currency:r.currency};
}
