import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHmac} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {cotizaciones} from '../worker/cotizaciones.mjs'
const admin='/api/admin/cotizaciones-test',api=admin+'/solicitud'
const email='asesora@example.invalid',exp=Math.floor(Date.now()/1000)+60
const sig=createHmac('sha256','local').update('admin.'+exp+'.'+email).digest('hex')
const cookie='sm_admin='+exp+'.'+Buffer.from(email).toString('base64url')+'.'+sig
const image=readFileSync(new URL('../../deploy/img/fabrica-poster-4.jpg',import.meta.url)).toString('base64')
function setup(){
 const sql=new DatabaseSync(':memory:'),files=new Map()
 sql.exec("CREATE TABLE admin_users(id TEXT,email TEXT,active INTEGER,name TEXT,role TEXT); INSERT INTO admin_users VALUES ('a','asesora@example.invalid',1,'A','asesora')")
 const DB={prepare(query){
  const st=sql.prepare(query)
  const bind=(...args)=>({async first(){return st.get(...args)},async run(){return {meta:st.run(...args)}},async all(){return {results:st.all(...args)}}})
  return {...bind(),bind}
 }}
 const env={ADMIN_CODE:'local',COTIZACIONES_TEST:'local',DB,COMPROBANTES:{put:(key,body)=>files.set(key,{body}),get:key=>files.get(key),delete:keys=>keys.forEach(k=>files.delete(k))}}
 const run=(path,obj,extra={})=>{
  const body=JSON.stringify(obj)
  return cotizaciones(new Request('http://localhost'+path,{method:body?'POST':'GET',body,headers:{cookie,'X-Requested-With':'cotizaciones-test','Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body||'')),...extra}}),env)
 }
 const draft={id:crypto.randomUUID(),data:{tipo:'Sala',perfil:'Cliente TEST A',ciudad:'Cuenca',ancho:'',alto:'',fondo:'',unidad:'cm',espacio:'',modelo:'',estilo:'',color:'',material:'',notas:''},photos:[image]}
 return {sql,env,files,run,draft}
}
test('Cerrado por defecto, sin sesión, sin cabecera propia y para usuarias desactivadas',async()=>{
 const {env,sql,run,draft}=setup()
 assert.equal(await run('/api/pedidos'),null)
 assert.equal((await run(api,draft,{cookie:''})).status,401)
 assert.equal((await run(api,draft,{'X-Requested-With':''})).status,403)
 assert.equal((await run(api,draft,{'Sec-Fetch-Site':'cross-site'})).status,403)
 sql.exec('UPDATE admin_users SET active=0')
 assert.equal((await run(admin)).status,401)
 delete env.COTIZACIONES_TEST
 assert.equal((await run(admin)).status,404)
})
test('Rechaza importes, tamaños, fotos inválidas y contactos fuera del simulador',async()=>{
 const {run,draft,files}=setup()
 for(const v of [{ancho:'0'},{ancho:'9999'},{precio:1},{perfil:'otro'},{tipo:'cualquiera'}])assert.equal((await run(api,{...draft,data:{...draft.data,...v}})).status,400)
 for(const photos of [['YWJj'],[image,image,image,image],['A'.repeat(800001)]])assert.equal((await run(api,{...draft,photos})).status,400)
 assert.equal(files.size,0)
})
test('Sin medidas, imagen privada, reintento seguro, conflicto y recuperación de foto',async()=>{
 const {run,draft,files}=setup()
 const saved=await run(api,draft)
 assert.equal(saved.status,201)
 const {code}=await saved.json()
 assert.equal((await (await run(api,draft)).json()).code,code)
 assert.equal((await run(api,{...draft,photos:[]})).status,409)
 assert.equal(files.size,1)
 assert.equal((await (await run(admin+'/datos')).json()).rows.length,1)
 const path=admin+'/foto/'+code+'/0'
 assert.equal((await run(path,undefined,{cookie:''})).status,401)
 const response=await run(path)
 assert.match(response.headers.get('cache-control'),/no-store/)
 assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'),image)
})
test('Historial y revisión concurrente. Solo una aceptada asignada permite borrador',async()=>{
 const {run,draft}=setup()
 const {code}=await (await run(api,draft)).json()
 let revision=1
 const save=(state,extra={})=>run(admin,{code,revision,state,advisor:'a',note:'prueba',convert:false,...extra})
 assert.equal((await save('Nueva solicitud',{convert:true})).status,409)
 assert.equal((await save('Aceptada')).status,409)
 assert.equal((await save('En revisión',{advisor:'otro'})).status,400)
 for(const state of ['En revisión','Información pendiente','En revisión','Cotización preparada','Cotización enviada','Aceptada']){
  assert.equal((await save(state)).status,200)
  assert.equal((await save(state)).status,409)
  revision++
 }
 assert.equal((await save('Aceptada',{convert:true})).status,200)
 revision++
 assert.equal((await save('Aceptada',{convert:true})).status,409)
 assert.equal((await save('Cerrada')).status,200)
 const row=(await (await run(admin+'/datos')).json()).rows[0]
 assert.equal(row.history.length,9)
 assert.match(row.candidate,/^BORRADOR-TEST-/)
})
test('Si falla la escritura de D1, se retiran las fotos sin referencia',async()=>{
 const {sql,run,files,draft}=setup()
 await run(admin+'/datos')
 sql.exec("CREATE TRIGGER fail BEFORE INSERT ON cotizaciones_local_test BEGIN SELECT RAISE(FAIL,'fixture'); END")
 assert.equal((await run(api,draft)).status,503)
 assert.equal(files.size,0)
 sql.exec("DROP TRIGGER fail")
 assert.equal((await run(api,draft)).status,201)
 assert.equal(files.size,1)
})
