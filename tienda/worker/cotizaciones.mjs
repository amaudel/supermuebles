// Solo laboratorio local. Nunca crea pedidos ni usa la pasarela.
import {isAdmin} from './storefront/payphone-probe.mjs'
const root='/api/admin/cotizaciones-test/solicitud', admin='/api/admin/cotizaciones-test'
const states=['Nueva solicitud','En revisión','Información pendiente','Cotización preparada','Cotización enviada','Aceptada','Rechazada','Cerrada']
const allowed=[[1,2,6,7],[2,3,6,7],[1,6,7],[1,4,6],[1,5,6],[7],[7],[]]
const types=['Sala','Comedor','Dormitorio','Oficina','Armario','Otro proyecto']
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}
const json=(data,status=200)=>Response.json(data,{status,headers})
const err=(status=400)=>json({error:status},status)
const uuid=()=>crypto.randomUUID()
const text=(s,max)=>typeof s==='string' && s.length<=max
function valid(d){
  return d && Object.keys(d).every(k=>['tipo','ciudad','ancho','alto','fondo','unidad','espacio','modelo','estilo','color','material','notas','perfil'].includes(k)) &&
    types.includes(d.tipo) && ['Cliente TEST A','Cliente TEST B'].includes(d.perfil) &&
    ['cm','m'].includes(d.unidad) && ['ancho','alto','fondo'].every(k=>d[k]===''||(
      typeof d[k]==='string' && /^\d{1,4}(\.\d{1,3})?$/.test(d[k]) && +d[k]>0 && +d[k]<=(d.unidad==='cm'?3000:30))) &&
    ['ciudad','modelo','estilo','color','material'].every(k=>text(d[k],80)) &&
    ['espacio','notas'].every(k=>text(d[k],500))
}
// Las imágenes se decodifican y recodifican en el navegador. Aquí solo JPEG
// con marco, dimensiones limitadas, segmento de escaneo y fin de imagen.
function jpeg(b){
  if(b.length<32 || b.length>600000 || b[0]!==255 || b[1]!==216 || b.at(-2)!==255 || b.at(-1)!==217)return false
  let frame=false
  const word=i=>256*b[i]+b[i+1]
  for(let i=2;i<b.length-4;){
    if(b[i]!==255)return false
    const m=b[i+1],n=word(i+2)
    if(n<2 || i+2+n>=b.length-2)return false
    if(m===192 || m===194){
      if(n<11 || !word(i+5) || !word(i+7) || word(i+5)>1600 || word(i+7)>1600)return false
      frame=true
    }
    if(m===218)return frame && n>=8
    i+=2+n
  }
  return false
}
const schema=`CREATE TABLE IF NOT EXISTS cotizaciones_local_test (
 code TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, digest TEXT NOT NULL,
 data TEXT NOT NULL, photos TEXT NOT NULL, state TEXT NOT NULL, advisor TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 1, history TEXT NOT NULL, updated TEXT NOT NULL, candidate TEXT
)`
async function create(db,bucket,body,actor){
  const {id,data,photos}=body
  if(Object.keys(body).some(k=>!['id','data','photos'].includes(k)))return err()
  if(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||!valid(data)||!Array.isArray(photos)||photos.length>3)return err()
  const files=[]
  for(const photo of photos){
    if(!text(photo,800000)||!/^([a-zA-Z0-9+/]+)={0,2}$/.test(photo))return err()
    let bytes
    try{bytes=Uint8Array.from(atob(photo),c=>c.charCodeAt(0))}catch{return err()}
    if(!jpeg(bytes))return err()
    files.push(bytes)
  }
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([data,photos,actor]))))).join('-')
  const prior=async()=>db.prepare('SELECT code,digest,photos FROM cotizaciones_local_test WHERE request_id=?').bind(id).first()
  const replay=r=>r?.digest===digest?json({code:r.code}):err(409)
  const found=await prior()
  if(found)return replay(found)
  const code='TEST-'+uuid().slice(0,13).toUpperCase(),now=new Date().toISOString()
  const keys=files.map(()=> 'cotizaciones-local-test/'+uuid()+'.jpg')
  // Claves únicas por intento. Una carrera nunca borra las fotos del ganador.
  try{
    for(const [i,key] of keys.entries())await bucket.put(key,files[i],{httpMetadata:{contentType:'image/jpeg'}})
  }catch{
    if(keys.length)await bucket.delete(keys)
    return err(503)
  }
  try{
  const result=await db.prepare(`INSERT INTO cotizaciones_local_test (code,request_id,digest,data,photos,state,history,updated)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING`)
    .bind(code,id,digest,JSON.stringify(data),JSON.stringify(keys),states[0],JSON.stringify([{at:now,state:states[0],actor}]),now).run()
  if(result.meta.changes)return json({code},201)
  }catch{
    // Si D1 respondió tarde, conservar únicamente los objetos de la fila confirmada.
    // Si la lectura también falla, no borrar objetos de estado desconocido.
    const row=await prior()
    const saved=new Set(row?JSON.parse(row.photos):[])
    const unused=keys.filter(k=>!saved.has(k))
    if(unused.length)await bucket.delete(unused)
    return row?replay(row):err(503)
  }
  if(keys.length)await bucket.delete(keys)
  return replay(await prior())
}
async function update(db,body,actor){
  const {code,revision,state,advisor,note,convert}=body
  if(!text(code,24)||!Number.isInteger(revision)||!states.includes(state)||!text(note,500)||!text(advisor,100)||typeof convert!=='boolean')return err()
  if(state==='Aceptada'&&!advisor)return err()
  if(advisor && !await db.prepare('SELECT id FROM admin_users WHERE active=1 AND id=?').bind(advisor).first())return err()
  const row=await db.prepare('SELECT * FROM cotizaciones_local_test WHERE code=?').bind(code).first()
  if(!row || row.revision!==revision)return err(409)
  if(state!==row.state && !allowed[states.indexOf(row.state)].includes(states.indexOf(state)))return err(409)
  if(convert && (row.candidate || row.state!==states[5] || state!==states[5] || !advisor))return err(409)
  const candidate=convert?'BORRADOR-TEST-'+uuid().slice(0,8):row.candidate
  const history=JSON.parse(row.history),at=new Date().toISOString()
  history.push({at,state,advisor,note,actor,candidate})
  const saved=await db.prepare(`UPDATE cotizaciones_local_test SET state=?,advisor=?,history=?,candidate=?,updated=?,revision=revision+1 WHERE code=? AND revision=?`)
    .bind(state,advisor,JSON.stringify(history),candidate,at,code,revision).run()
  return saved.meta.changes?json({code,candidate}):err(409)
}
export async function cotizaciones(req,env){
  const url=new URL(req.url),p=url.pathname.replace(/\/$/,'')
  if(p!==root && p!==admin && !p.startsWith(admin+'/'))return null
  if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||env.COTIZACIONES_TEST!=='local'||!env.DB||!env.COMPROBANTES)return err(404)
  if(!await isAdmin(req,env))return err(401)
  const db=env.DB
  try{
    const user=req.headers.get('cookie').split(';').map(s=>s.trim()).find(s=>s.startsWith('sm_admin=')).split('.')[1]
    const actor=new TextDecoder().decode(Uint8Array.from(atob(user.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)))
    if(req.method==='GET'&&p===root)return json({mode:'local'})
    if(req.method==='GET'&&p===admin)return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cotizaciones TEST</title><link rel="stylesheet" href="/cotizador.css"><main id="cotizador" data-panel></main><script src="/cotizador.js" defer></script></html>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
    if(req.method==='POST' && (p===root||p===admin)){
      if(req.headers.get('X-Requested-With')!=='cotizaciones-test'||req.headers.get('Content-Type')!=='application/json'||req.headers.get('Sec-Fetch-Site')==='cross-site')return err(403)
      const length=Number(req.headers.get('Content-Length'))
      if(!length || length>2450000)return err(413)
      let body
      try{body=await req.json()}catch{return err()}
      if(!body||typeof body!=='object')return err()
      await db.prepare(schema).run()
      return p===root?await create(db,env.COMPROBANTES,body,actor):await update(db,body,actor)
    }
    if(req.method!=='GET')return err(405)
    if(p===admin+'/datos'){
      await db.prepare(schema).run()
      const rows=(await db.prepare('SELECT code,data,photos,state,advisor,revision,history,updated,candidate FROM cotizaciones_local_test ORDER BY updated DESC').all()).results
      const users=(await db.prepare('SELECT id,name FROM admin_users WHERE active=1').all()).results
      return json({states,users,rows:rows.map(row=>({...row,choices:[row.state,...allowed[states.indexOf(row.state)].map(i=>states[i])],data:JSON.parse(row.data),history:JSON.parse(row.history),photos:JSON.parse(row.photos).length}))})
    }
    const match=p.slice(admin.length).match(/^\/foto\/(TEST-[A-F0-9]{8}-[A-F0-9]{4})\/([012])$/)
    if(match){
      const row=await db.prepare('SELECT photos FROM cotizaciones_local_test WHERE code=?').bind(match[1]).first()
      const key=row && JSON.parse(row.photos)[+match[2]]
      const file=key && await env.COMPROBANTES.get(key)
      if(file)return new Response(file.body,{headers:{...headers,'Content-Type':'image/jpeg'}})
    }
    return err(404)
  }catch{return err(503)}
}
