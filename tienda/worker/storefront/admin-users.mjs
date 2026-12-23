/* Account management for TEST. Legacy administrator retains owner access.
 * New users use individual passwords and revocable, opaque sessions.
 */
const enc = new TextEncoder();
const USER_PATH='/api/admin/usuarios', ACTIVATE='/api/admin/activar-usuario';
export const PERSONAL_ROLES=['operational_admin','seller'];
const schema=[
 'CREATE TABLE IF NOT EXISTS sm_admin_credentials (email TEXT PRIMARY KEY, salt TEXT, password_hash TEXT, invite_hash TEXT UNIQUE, invite_expires INTEGER, generation TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS sm_admin_sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, generation TEXT NOT NULL, expires INTEGER NOT NULL)',
 'CREATE INDEX IF NOT EXISTS sm_admin_sessions_email ON sm_admin_sessions(email)'
];
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const hex=x=>Array.from(new Uint8Array(x),b=>b.toString(16).padStart(2,'0')).join('');
const sha=async x=>hex(await crypto.subtle.digest('SHA-256',enc.encode(x)));
const eq=(a,b)=>{if(!a||!b||a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0};
const now=()=>Math.floor(Date.now()/1000);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function isPersonalRole(role){return PERSONAL_ROLES.includes(role);}
export async function passwordHash(password,salt){
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256));
}
export async function installUsers(db){await db.batch(schema.map(x=>db.prepare(x)))}
export function personalToken(req){return (req.headers.get('Cookie')||'').match(/(?:^|;\s*)sm_admin=v2\.([0-9a-f]{64})(?:;|$)/)?.[1]||''}
export async function personalSession(req,db){
 const token=personalToken(req);if(!token)return null;
 try{return await db.prepare('SELECT u.id,u.email,u.name,u.role FROM sm_admin_sessions s JOIN admin_users u ON u.email=s.email JOIN sm_admin_credentials c ON c.email=s.email AND c.generation=s.generation WHERE s.token_hash=? AND s.expires>? AND u.active=1 AND u.role IN (\'operational_admin\',\'seller\')').bind(await sha(token),now()).first()}catch{return null}
}
export async function personalLogin(db,email,password){
 if(typeof password!=='string'||password.length<12||password.length>128)return null;
 const row=await db.prepare('SELECT c.salt,c.password_hash,c.generation FROM sm_admin_credentials c JOIN admin_users u ON u.email=c.email WHERE c.email=? AND u.active=1 AND u.role IN (\'operational_admin\',\'seller\')').bind(email).first().catch(()=>null);
 if(!row?.password_hash||!eq(row.password_hash,await passwordHash(password,row.salt)))return null;
 const token=random();await db.batch([db.prepare('DELETE FROM sm_admin_sessions WHERE expires<=?').bind(now()),db.prepare('INSERT INTO sm_admin_sessions(token_hash,email,generation,expires) VALUES(?,?,?,?)').bind(await sha(token),email,row.generation,now()+43200)]);
 return 'v2.'+token;
}
export async function revokePersonal(req,db){const token=personalToken(req);if(token)await db.prepare('DELETE FROM sm_admin_sessions WHERE token_hash=?').bind(await sha(token)).run().catch(()=>{})}
const audit=(db,actor,action,detail)=>actor?[db.prepare('INSERT INTO admin_log(id,at,actor,accion,detalle_json) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),new Date().toISOString(),actor,action,JSON.stringify(detail))]:[];
export async function createInvite(db,email,name,role,reset=false,actor=null){
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>160||(!reset&&!name)||name.length>120||!isPersonalRole(role))throw Error('Datos no válidos.');
 await installUsers(db);
 const user=await db.prepare('SELECT id,role,active FROM admin_users WHERE email=?').bind(email).first();
 if((!reset&&user)||(reset&&(!user||!isPersonalRole(user.role)||!user.active)))throw Error('No se puede modificar ese usuario.');
 const token=random(),gen=random(),digest=await sha(token);
 if(reset){
 await db.batch([db.prepare('UPDATE sm_admin_credentials SET salt=NULL,password_hash=NULL,invite_hash=?,invite_expires=?,generation=? WHERE email=?').bind(digest,now()+86400,gen,email),db.prepare('DELETE FROM sm_admin_sessions WHERE email=?').bind(email),...audit(db,actor,'usuario_restablecer',{email})]);
 }else{
 await db.batch([db.prepare('INSERT INTO admin_users(id,email,name,role,active) VALUES(?,?,?,?,1)').bind(crypto.randomUUID(),email,name,role),db.prepare('INSERT INTO sm_admin_credentials(email,invite_hash,invite_expires,generation) VALUES(?,?,?,?)').bind(email,digest,now()+86400,gen),...audit(db,actor,'usuario_crear',{email,role})]);
 }return token;
}
export async function activateInvite(db,token,password){
 if(!/^[0-9a-f]{64}$/.test(token)||typeof password!=='string'||password.length<12||password.length>128)return false;
 const digest=await sha(token); const eligible=await db.prepare('SELECT email FROM sm_admin_credentials WHERE invite_hash=? AND invite_expires>? AND password_hash IS NULL').bind(digest,now()).first().catch(()=>null);if(!eligible)return false; const salt=random(),hash=await passwordHash(password,salt);
 try{const res=await db.prepare('UPDATE sm_admin_credentials SET salt=?,password_hash=?,invite_hash=NULL,invite_expires=NULL WHERE invite_hash=? AND invite_expires>? AND password_hash IS NULL AND email IN (SELECT email FROM admin_users WHERE active=1 AND role IN (\'operational_admin\',\'seller\'))').bind(salt,hash,digest,now()).run();return res.meta?.changes===1}catch{return false}
}
export async function changePersonal(db,email,role,active,name=null,actor=null){
 if(!isPersonalRole(role)||(name!==null&&(!name||name.length>120)))throw Error('Datos no válidos.');
 const user=await db.prepare('SELECT role FROM admin_users WHERE email=?').bind(email).first();if(!user||!isPersonalRole(user.role))throw Error('Usuario no disponible.');
 const results=await db.batch([db.prepare('UPDATE admin_users SET role=?,active=?,name=COALESCE(?,name) WHERE email=? AND role IN (\'operational_admin\',\'seller\')').bind(role,active?1:0,name,email),db.prepare('UPDATE sm_admin_credentials SET generation=?,invite_hash=NULL,invite_expires=NULL WHERE email=?').bind(random(),email),db.prepare('DELETE FROM sm_admin_sessions WHERE email=?').bind(email),...audit(db,actor,'usuario_modificar',{email,role,active})]);
 if(results[0].meta?.changes!==1)throw Error('Usuario no disponible.');
}
export function allowedPersonal(role,path){
 if(!isPersonalRole(role))return false;
 const p=path.replace(/\/$/,'');
 if(/^\/api\/admin\/(yo|salir|pedidos(?:\/.*)?|pedidos-prueba)$/.test(p))return role==='operational_admin'||!p.endsWith('/montos');
 return role==='operational_admin'&&(/^\/api\/admin\/(fichas(?:\/.*)?|productos(?:\/.*)?|modelos(?:\/.*)?|tienda-fotos\/.*|catalogo-preparacion|fichas-comerciales)$/.test(p));
}
const response=(title,body,status=200,extra={})=>new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+esc(title)+'</title><style>*{box-sizing:border-box}body{margin:0;background:#efeee9;color:#293e4f;font:16px/1.5 system-ui;padding:24px}main{max-width:950px;margin:auto;background:white;padding:clamp(20px,5vw,40px);border-radius:16px}h1{font-size:clamp(25px,5vw,36px)}label{display:block;margin:10px 0}input,select{width:100%;padding:12px;border:1px solid #b9c2c6;border-radius:6px;font:inherit}button,.btn{background:#293e4f;color:#fff;padding:12px 16px;border:0;border-radius:6px;font:inherit;cursor:pointer;text-decoration:none}article{border-top:1px solid #ccc;padding:12px 0}.row{display:flex;gap:12px;flex-wrap:wrap}.row>label{flex:1;min-width:150px}.badge{color:#a94633;font-weight:bold}textarea{width:100%;min-height:80px;overflow-wrap:anywhere;font:inherit}</style><main><small>SUPERMUEBLES · ADMINISTRACIÓN TEST</small><h1>'+esc(title)+'</h1>'+body+'</main></html>',{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'same-origin','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",...extra}});
const roles=(role='operational_admin')=>'<select name="role"><option value="operational_admin"'+(role==='operational_admin'?' selected':'')+'>Administrador</option><option value="seller"'+(role==='seller'?' selected':'')+'>Vendedor</option></select>';
const back='<p><a href="/admin/">Volver al panel</a></p>';
export async function usersRoute(req,env,ownerSession){
 const u=new URL(req.url),p=u.pathname.replace(/\/$/,'');if(p!==USER_PATH&&p!==ACTIVATE)return null; if(!['supermuebles-cuenca.andresdelgado1984.workers.dev','localhost','127.0.0.1'].includes(u.hostname))return response('No encontrado','',404);
 if(req.method!=='GET'&&req.method!=='POST')return response('Método no permitido','',405);
 if(req.method==='POST'&&(req.headers.get('Origin')!==u.origin||Number(req.headers.get('Content-Length')||0)>8192))return response('Solicitud no permitida','<p>Abre el panel de nuevo y vuelve a enviar el formulario desde la misma página.</p>'+back,403);
 if(p===ACTIVATE){
   if(req.method==='GET'){
     const nonce=random();return response('Activa tu cuenta','<p>Elige una contraseña individual de 12 a 128 caracteres. El enlace solo se utiliza una vez.</p><form method="post"><input type="hidden" name="token" id="token"><label>Contraseña<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><button id="activate">Activar cuenta</button></form><script nonce="'+nonce+'">const t=document.getElementById("token");t.value=location.hash.slice(1);history.replaceState(null,"",location.pathname);if(!/^[a-f0-9]{64}$/.test(t.value))document.getElementById("activate").disabled=true;</script>',200,{'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
   }
   if(env.LIMITE_PEDIDOS&&!(await env.LIMITE_PEDIDOS.limit({key:'activate:'+(req.headers.get('CF-Connecting-IP')||'local')})).success)return response('Espera un momento','',429);
   const f=await req.formData().catch(()=>null);const ok=await activateInvite(env.DB,String(f?.get('token')||''),String(f?.get('password')||''));
   return ok?response('Cuenta activada','<p>Ya puedes ingresar con tu correo y tu nueva contraseña.</p>'+back):response('No se pudo activar','<p>El enlace no es válido, expiró o ya se utilizó. Pide una nueva invitación.</p>',400);
 }
 if(!await ownerSession(req,env))return response('Acceso reservado','<p>Solo el propietario puede administrar usuarios.</p>'+back,403);
 try{
  let invite='';
  if(req.method==='POST'){
   const f=await req.formData(),email=String(f.get('email')||'').trim().toLowerCase(),role=String(f.get('role')||''),act=f.get('act');
   const encoded=(req.headers.get('Cookie')||'').match(/(?:^|;\s*)sm_admin=([^;]+)/)?.[1].split('.')[1];
   const actor=new TextDecoder().decode(Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)));
   if(act==='create'||act==='reset'){
    const token=await createInvite(env.DB,email,String(f.get('name')||'').trim(),role,act==='reset',actor);
    invite='<article><p class="badge">Invitación válida durante 24 horas. Copia y envía el enlace de forma privada a '+esc(email)+'.</p><textarea readonly>'+esc(u.origin+ACTIVATE+'#'+token)+'</textarea></article>';
   }else if(act==='change')await changePersonal(env.DB,email,role,f.get('active')==='yes',String(f.get('name')||'').trim(),actor);
   else throw Error('Acción no válida.');
  }
  const {results}=await env.DB.prepare("SELECT email,name,role,active FROM admin_users WHERE role IN ('operational_admin','seller') ORDER BY email").all();
  const cards=results.map(x=>'<article><strong>'+esc(x.name)+'</strong> · '+esc(x.email)+'<form method="post"><input type="hidden" name="email" value="'+esc(x.email)+'"><div class="row"><label>Nombre<input name="name" value="'+esc(x.name)+'" maxlength="120" required></label><label>Rol'+roles(x.role)+'</label><label>Estado<select name="active"><option value="yes"'+(x.active?' selected':'')+'>Activo</option><option value="no"'+(!x.active?' selected':'')+'>Inactivo</option></select></label></div><button name="act" value="change">Guardar permisos</button> <button name="act" value="reset">Restablecer acceso</button></form></article>').join('');
  return response('Usuarios y roles','<p>Administrador: catálogo, fichas y pedidos. Vendedor: pedidos y registro de cotizaciones TEST. Solo el propietario controla usuarios, ajustes y PayPhone. El panel de fabricación a medida sigue en laboratorio.</p>'+invite+'<h2>Nuevo usuario</h2><form method="post"><div class="row"><label>Nombre<input name="name" maxlength="120" required></label><label>Correo<input name="email" type="email" maxlength="160" required></label><label>Rol'+roles()+'</label></div><button name="act" value="create">Crear invitación</button></form><h2>Usuarios del equipo</h2>'+(cards||'<p>Aún no hay usuarios individuales.</p>')+back);
 }catch(e){return response('No se guardó el cambio','<p>'+esc(e?.message==='No se puede modificar ese usuario.'?e.message:'Revisa los datos y vuelve a intentar.')+'</p><a href="'+USER_PATH+'">Volver a usuarios</a>',400)}
}
