(()=>{
'use strict'
const box=document.getElementById('cotizador')
if(!box)return
const api='/api/admin/cotizaciones-test/solicitud',admin='/api/admin/cotizaciones-test'
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const options=(a,v)=>a.map(x=>'<option '+(x===v?'selected':'')+'>'+esc(x)+'</option>').join('')
const fields={tipo:'Proyecto',ciudad:'Ciudad',ancho:'Ancho',alto:'Alto',fondo:'Profundidad',unidad:'Unidad',espacio:'Espacio',modelo:'Modelo',estilo:'Estilo',color:'Color',material:'Material preferido',notas:'Observaciones',perfil:'Contacto de prueba'}
const summary=d=>Object.keys(fields).filter(k=>d[k]).map(k=>'<div><dt>'+fields[k]+'</dt><dd>'+esc(d[k])+'</dd></div>').join('')
const event=name=>(window.dataLayer=window.dataLayer||[]).push({event:name,environment:'test'})
async function request(path,body){
 const res=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'cotizaciones-test'},body:JSON.stringify(body)}:{})
 if(!res.ok)throw Error(res.status===409?'Revisa la transición de estado o recarga antes de guardar.':'No se pudo completar la operación. Revisa la conexión y tu sesión.')
 return res.json()
}
const q=s=>box.querySelector(s)
if(box.hasAttribute('data-panel')){panel();return}
const params=new URLSearchParams(location.search),persist=params.get('test')==='local'
const types=['Sala','Comedor','Dormitorio','Oficina','Armario','Otro proyecto']
const model=(params.get('modelo')||'').replace(/-/g,' ').slice(0,80)
const initial=/^(cama|litera)\b/i.test(model)?"Dormitorio":types.find(x=>model.toLowerCase().startsWith(x.toLowerCase()))||types[0]
const input=k=>'<label>'+fields[k]+'<input name="'+k+'" maxlength="80" value="'+(k==='modelo'?esc(model):'')+'"></label>'
const notes=k=>'<label>'+fields[k]+'<textarea name="'+k+'" rows="2" maxlength="500"></textarea></label>'
const titles=['¿Qué deseas fabricar?','Cuéntanos sobre tu espacio','Diseño y acabados','Referencias visuales','¿A quién contactamos?','Revisa tu solicitud']
box.innerHTML=`<form novalidate autocomplete="off">
 <small>SIMULADOR · <span id="q-count"></span></small>
 <h2 tabindex="-1"></h2>
 <p>Usa datos ficticios. ${persist?'Solo para el equipo de prueba local.':'Esta práctica se queda en tu navegador hasta que salgas.'}</p>
 <section class="q-grid">${types.map(t=>'<label class="q-card"><input type="radio" name="tipo" value="'+t+'" '+(t===initial?'checked':'')+'>'+t+'</label>').join('')}</section>
 <section hidden>
 <label class="q-check"><input type="checkbox" id="q-unknown">Todavía no tengo las medidas</label>
 <div class="q-grid" id="q-dims">${['ancho','alto','fondo'].map(k=>'<label>'+fields[k]+'<input name="'+k+'" type="number" inputmode="decimal" min="0.001" max="3000" step="0.001"></label>').join('')}
 <label>Unidad de medida<select name="unidad"><option>cm</option><option>m</option></select></label></div>
 ${input('ciudad')}${notes('espacio')}</section>
 <section hidden><p>Todo es opcional. La fábrica confirmará los materiales y acabados.</p><div class="q-grid">${['modelo','estilo','color','material'].map(input).join('')}</div>${notes('notas')}</section>
 <section hidden><label>Hasta 3 imágenes de prueba, JPG o PNG de hasta 5 MB cada una<input type="file" accept="image/jpeg,image/png" multiple></label>
 <div id="q-preview"></div><p>Usa solo imágenes autorizadas sin personas ni datos privados. Puedes continuar sin fotos.</p></section>
 <section hidden><label>Contacto de prueba<select name="perfil"><option>Cliente TEST A</option><option>Cliente TEST B</option></select></label><p>Simulamos el contacto sin pedirte tu teléfono ni tu correo.</p></section>
 <section hidden><dl></dl><p>La fábrica confirma viabilidad, precio, materiales y plazo. Esta simulación no genera una proforma ni un pedido.</p><div id="q-edit"></div></section>
 <p role="alert"></p>
 <div class="q-foot"><button type="button" id="q-back">Atrás</button><button type="submit">Continuar</button></div>
 </form>`
const form=q('form'),steps=[...form.querySelectorAll('section')],back=q('#q-back'),next=q('[type=submit]'),alert=q('[role=alert]')
let index=0,started=false,photos=[],id=crypto.randomUUID(),busy=false
const data=()=>Object.fromEntries(Object.keys(fields).map(k=>[k,q('#q-unknown').checked && ['ancho','alto','fondo'].includes(k)?'':form.elements[k].value.trim()]))
function show(i,focus=true){
 index=i
 steps.forEach((s,j)=>s.hidden=i!==j)
 q('#q-count').textContent='PASO '+(i+1)+' DE 6'
 q('h2').textContent=titles[i]
 back.hidden=!i
 next.textContent=i===5?'Simular solicitud':i===4?'Revisar solicitud':'Continuar'
 alert.textContent=''
 if(i===5){
  const d=data()
  q('dl').innerHTML=summary(d)+(!d.ancho&&!d.alto&&!d.fondo?'<div><dt>Medidas</dt><dd>Por confirmar</dd></div>':'')+'<div><dt>Imágenes</dt><dd>'+photos.length+'</dd></div>'
  q('#q-edit').innerHTML=titles.slice(0,5).map((t,j)=>'<button type="button" data-edit="'+j+'">Editar '+(j+1)+' · '+t+'</button>').join('')
 }
 if(focus){q('h2').focus({preventScroll:true});box.scrollIntoView({block:'start'})}
}
show(0,false)
form.oninput=()=>{id=crypto.randomUUID()}
q('#q-edit').onclick=e=>{if(!busy && e.target.hasAttribute('data-edit'))show(+e.target.dataset.edit)}
back.onclick=()=>{if(!busy)show(index-1)}
q('#q-unknown').onchange=e=>q('#q-dims').hidden=e.target.checked
form.elements.unidad.onchange=e=>q('#q-dims').querySelectorAll('input').forEach(x=>x.max=e.target.value==='m'?30:3000)
async function compress(file){
 if(file.size>5000000 || !['image/jpeg','image/png'].includes(file.type))throw Error()
 const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer())
 if(!(file.type==='image/jpeg'?bytes[0]===255 && bytes[1]===216:bytes.join()==='137,80,78,71,13,10,26,10'))throw Error()
 const img=await createImageBitmap(file)
 try{
  if(img.width*img.height>30000000)throw Error()
  const scale=Math.min(1,1280/Math.max(img.width,img.height)),canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
  for(const quality of [.82,.64,.45]){
   const b64=canvas.toDataURL('image/jpeg',quality).split(',')[1]
   if(b64.length<=800000)return b64
  }
  throw Error()
 }finally{img.close()}
}
q('[type=file]').onchange=async e=>{
 const el=e.target
 busy=el.disabled=next.disabled=true
 alert.textContent='';photos=[];q('#q-preview').replaceChildren()
 try{
  if(el.files.length>3)throw Error()
  for(const file of el.files)photos.push(await compress(file))
  q('#q-preview').innerHTML=photos.map(p=>'<img width="90" alt="Referencia" src="data:image/jpeg;base64,'+p+'">').join('')+(photos.length?'<button type="button">Quitar fotos</button>':'')
  if(photos.length)q('#q-preview button').onclick=()=>{photos=[];el.value='';id=crypto.randomUUID();q('#q-preview').replaceChildren()}
 }catch{el.value='';photos=[];alert.textContent='No pudimos leer las imágenes. Elige hasta 3 archivos JPG o PNG de máximo 5 MB cada uno.'}
 finally{busy=el.disabled=next.disabled=false}
}
form.onsubmit=async e=>{
 e.preventDefault()
 if(busy)return
 if(!started){started=true;event('start_custom_quote')}
 if(index===1&&!q('#q-unknown').checked){
  for(const el of q('#q-dims').querySelectorAll('input')){
   if(!el.reportValidity())return
   if(el.value)el.value=String(+el.value)
  }
 }
 if(index<5)return show(index+1)
 busy=next.disabled=true
 try{
  const d=data(),{code}=persist?await request(api,{data:d,id,photos}):{code:'DEMO-'+id.slice(0,8).toUpperCase()}
  const dims=['ancho','alto','fondo'].filter(k=>d[k]).map(k=>fields[k]+' '+d[k]+' '+d.unidad)
  const draft='Hola, quisiera consultar el proyecto de prueba '+code+' · '+[d.tipo,d.modelo,d.ciudad,...dims,d.estilo,d.color,d.material].filter(Boolean).join(' · ')
  box.innerHTML='<small>SIMULACIÓN · SIN PEDIDO</small><h2 tabindex="-1">'+esc(code)+'</h2><p>'+(persist?'Guardada en el panel TEST local.':'Resumen local. La fábrica no ha recibido una solicitud.')+' No se enviaron mensajes ni fotos por WhatsApp. Este enlace solo abrirá un borrador sin adjuntos.</p><a href="https://wa.me/593999880023?text='+encodeURIComponent(draft)+'" target="_blank" rel="noopener noreferrer">Continuar por WhatsApp</a>'
  const recap=document.createElement('textarea')
  recap.readOnly=true
  recap.rows=6
  recap.setAttribute('aria-label','Resumen para copiar')
  recap.value=[draft,d.espacio,d.notas].filter(Boolean).join('\n')
  const copy=document.createElement('button')
  copy.textContent='Copiar resumen'
  copy.onclick=async()=>{
    recap.select()
    try{await navigator.clipboard.writeText(recap.value);copy.textContent='Resumen copiado'}
    catch{copy.textContent='Seleccionado. Usa la opción de copiar'}
  }
  box.append(recap,copy)
  q('h2').focus()
  if(persist)event('custom_quote_submitted')
  else event('custom_quote_demo_completed')
 }catch(error){alert.textContent=error.message;busy=next.disabled=false}
}
async function panel(focusCode,filters={},drafts=new Map()){
 box.innerHTML='<a href="/admin">Volver al panel</a> <a href="/a-medida?test=local#cotizador">Nueva simulación</a><h1>Cotizaciones TEST</h1><p role="alert"></p>'
 try{
 const {states,users,rows}=await request(admin+'/datos')
 box.insertAdjacentHTML('beforeend','<div class="q-grid"><label>Buscar código, asesora o modelo<input type="search"></label><label>Estado<select><option value="">Todos</option>'+options(states)+'</select></label></div><div id="q-list"></div>')
 q('input').value=filters.text||''
 q('select').value=filters.state||''
 function filter(){
  const list=q('#q-list'),s=q('select').value,t=q('input').value.toLowerCase()
  list.replaceChildren()
  for(const r of rows.filter(r=>(!s||r.state===s)&&[r.code,r.state,r.advisor,users.find(u=>u.id===r.advisor)?.name,...Object.values(r.data)].join(' ').toLowerCase().includes(t))){
   const detail=document.createElement('details')
   detail.innerHTML=`<summary>${esc(r.code)} · ${esc(r.data.tipo)} · ${esc(r.state)} · ${esc(r.data.ciudad||'Ciudad pendiente')} · ${esc(users.find(u=>u.id===r.advisor)?.name||r.advisor||'Sin asignar')}</summary>
   <dl>${summary(r.data)}</dl>
   ${Array.from({length:r.photos},(_,i)=>'<a target="_blank" rel="noopener" href="'+admin+'/foto/'+encodeURIComponent(r.code)+'/'+i+'">Referencia '+(i+1)+'</a>').join(' ')}
   <h2>Historial</h2>${r.history.map(h=>'<p>'+[h.at,h.actor,h.state,h.advisor,h.note,h.candidate].filter(Boolean).map(esc).join(' · ')+'</p>').join('')}
   <form><label>Estado<select name="state">${options(r.choices,r.state)}</select></label>
   <label>Asesora<select name="advisor"><option value="">Sin asignar</option>${users.map(u=>'<option value="'+esc(u.id)+'" '+(u.id===r.advisor?'selected':'')+'>'+esc(u.name||u.id)+'</option>').join('')}</select></label>
   <label>Nota de seguimiento<textarea name="note" maxlength="500"></textarea></label>
   ${r.state==='Aceptada'&&!r.candidate?'<label class="q-check"><input type="checkbox" name="convert">Crear borrador TEST sin cobro ni pedido real</label>':''}
   <button>Guardar cambios</button><p role="alert"></p></form>`
   const form=detail.querySelector('form')
   detail.dataset.code=r.code
   const previous=drafts.get(r.code)
   if(previous){
    for(const key of ['advisor','state','note'])form.elements[key].value=previous[key]
    if(form.elements.convert)form.elements.convert.checked=!!previous.convert
    detail.open=true
   }
   form.oninput=()=>drafts.set(r.code,Object.fromEntries(new FormData(form)))
   form.onsubmit=async e=>{
    e.preventDefault()
    const f=e.target
    try{await request(admin,{code:r.code,revision:r.revision,...Object.fromEntries(new FormData(f)),convert:!!f.elements.convert?.checked})
      drafts.delete(r.code)
      panel(r.code,{text:q('input').value,state:q('select').value},drafts)}
    catch(error){f.querySelector('p').textContent=error.message}
   }
   list.append(detail)
  }
  if(!list.children.length)list.textContent='No hay solicitudes con estos criterios.'
 }
 q('input').oninput=q('select').onchange=filter
 filter()
 if(focusCode){
  q('[role=alert]').textContent='Cambios guardados en '+focusCode
  const saved=[...q('#q-list').children].find(d=>d.dataset.code===focusCode)
  ;(saved?.querySelector('summary')||q('input')).focus()
 }
 }catch(error){q('[role=alert]').textContent=error.message}
}
})()
