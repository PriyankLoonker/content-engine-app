// Content engine, phone screen. Holds no clips, names or keys: everything comes from Drive with the key kept on this phone.
const $=i=>document.getElementById(i),K='ce-link-v1';let link={url:'',key:''},clips={},filter='all',open=null;
try{link={...link,...JSON.parse(localStorage.getItem(K)||'{}')}}catch(e){}
const linked=()=>!!(link.url&&link.key);
const post=async o=>{if(!linked())throw Error('Link Google Drive first');let j;try{j=await(await fetch(link.url,{method:'POST',body:JSON.stringify({key:link.key,...o})})).json()}catch(e){throw Error('No answer from Drive. Check your signal')}if(!j.ok)throw Error(j.error||'Drive did not accept it');return j};
const el=(t,o={},...k)=>{const e=Object.assign(document.createElement(t),o);e.append(...k);return e};
const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{for(const x of document.querySelectorAll('[data-tab]')){const on=x===b;$(x.dataset.tab).hidden=!on;on?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current')}scrollTo(0,0)};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();

// A take is kept on the phone until Drive has it, so a lost signal does not lose the idea.
const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('ce',1);r.onupgradeneeded=()=>r.result.createObjectStore('take');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const kv=async(m,...a)=>{try{const d=await db();return await new Promise((ok,no)=>{const r=d.transaction('take','readwrite').objectStore('take')[m](...a);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}catch(e){}};
let take=null,mr=null,tick=0;
function show(){$('take').hidden=!take;if(take){$('play').src=URL.createObjectURL(take);$('rec').textContent='Record again'}else $('rec').textContent='Record'}
async function keep(b){take=b;show();$('msg').textContent='';await kv('put',{blob:new Uint8Array(await b.arrayBuffer()),type:b.type},'now')}
$('rec').onclick=async()=>{
  if(mr){mr.stop();return}
  $('msg').textContent='';
  try{
    const s=await navigator.mediaDevices.getUserMedia({audio:true}),parts=[];
    const type=['audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));mr=new MediaRecorder(s,type?{mimeType:type}:{});
    let lock=null;try{lock=await navigator.wakeLock.request('screen')}catch(e){}
    mr.ondataavailable=e=>parts.push(e.data);
    mr.onstop=()=>{clearInterval(tick);const t=mr.mimeType;mr=null;s.getTracks().forEach(x=>x.stop());if(lock)lock.release();$('rec').classList.remove('on');keep(new Blob(parts,{type:t}))};
    mr.start();const t0=Date.now(),up=()=>$('rec').textContent='Stop  '+mmss((Date.now()-t0)/1000);up();tick=setInterval(up,500);$('rec').classList.add('on');$('take').hidden=true;
  }catch(e){mr=null;$('msg').textContent='The microphone is off for this app. Allow it, or record in Voice Memos and add the file here.'}
};
$('pick').onclick=()=>$('file').click();$('file').onchange=()=>{const f=$('file').files[0];if(f)keep(f);$('file').value=''};
$('drop').onclick=()=>{take=null;kv('delete','now');show()};
const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>no(Error('Could not read the recording'));r.readAsDataURL(b)});
$('send').onclick=async()=>{
  const b=take;if(!b)return;$('send').disabled=true;
  try{
    const n=new Date(),p=x=>String(x).padStart(2,'0'),ext=/mp4|m4a/.test(b.type)?'m4a':/webm/.test(b.type)?'webm':(b.name||'').split('.').pop()||'m4a';
    const name=`${n.getFullYear()}-${p(n.getMonth()+1)}-${p(n.getDate())} ${p(n.getHours())}${p(n.getMinutes())} ${$('nm').value.trim()||'voice note'}.${ext}`;
    const {session}=await post({type:'start',name,mime:b.type||'audio/mp4'}),step=6*1048576;
    for(let a=0;a<b.size;a+=step){$('msg').textContent=`Saving ${Math.round(a/b.size*100)}%`;await post({type:'chunk',session,from:a,total:b.size,data:await b64(b.slice(a,a+step))})}
    take=null;$('nm').value='';await kv('delete','now');show();$('msg').textContent='Saved in Drive.';notes();
  }catch(e){$('msg').textContent=e.message+'. The take is still on this phone.'}
  $('send').disabled=false;
};
async function notes(){if(!linked())return $('notes').replaceChildren(el('p',{className:'soft',textContent:'Link Google Drive to save voice notes.'}));
  try{const a=(await post({type:'notes'})).notes.reverse();$('notes').replaceChildren(...(a.length?a.map(n=>el('div',{className:'note',textContent:n.name.replace(/\.\w+$/,'')})):[el('p',{className:'soft',textContent:'None yet.'})]))}catch(e){$('notes').replaceChildren(el('p',{className:'soft',textContent:e.message}))}}

// Clips
const TESTS={all:()=>true,ask:c=>c.people==='ask',ready:c=>c.people==='me'&&!c.text&&/sharp|usable/.test(c.quality),talking:c=>/talking/.test(c.mode||''),people:c=>/others|child/.test(c.people),text:c=>!!c.text};
const NAMES={all:'All',ask:'Needs your eyes',ready:'Ready to use',talking:'Talking',people:'Other people',text:'Text on it'};
const said=c=>[c.name,c.lift,c.weight&&c.weight+' kg',c.side,c.angle,c.place,c.mode,c.text,c.notes,c.quality,c.folder].join(' ').toLowerCase();
const flags=c=>[c.people==='ask'&&'Needs your eyes',c.people==='child'&&'Child in shot',c.people==='others'&&'Other people in shot',c.text&&'Text on it',c.quality&&c.quality!=='sharp'&&({usable:'720p',soft:'Soft picture','too small':'Too small for full screen'})[c.quality]].filter(Boolean).join(' · ');
const pics={};const seen=new IntersectionObserver(es=>es.forEach(async e=>{if(!e.isIntersecting)return;seen.unobserve(e.target);const src=await pic(e.target.dataset.id);if(src)e.target.src=src}),{rootMargin:'300px'});
const pic=id=>pics[id]||=post({type:'sheet',id}).then(r=>r.data&&'data:image/jpeg;base64,'+r.data).catch(()=>{delete pics[id];return null});
function draw(){
  const words=$('q').value.toLowerCase().split(/\s+/).filter(Boolean),all=Object.entries(clips),rank={sharp:0,usable:1,soft:2,'too small':3};
  $('chips').replaceChildren(...Object.keys(TESTS).map(k=>{const b=el('button',{textContent:`${NAMES[k]} ${all.filter(([,c])=>TESTS[k](c)).length}`,onclick:()=>{filter=k;draw()}});b.setAttribute('aria-pressed',k===filter);return b}));
  const hit=all.filter(([,c])=>TESTS[filter](c)&&words.every(w=>/^\d+$/.test(w)?(said(c).match(/\d+/g)||[]).includes(w):said(c).includes(w))).sort(([,a],[,b])=>(rank[a.quality]??9)-(rank[b.quality]??9)||(b.date||'').localeCompare(a.date||''));
  $('count').textContent=!linked()?'Link Google Drive to see your clips.':all.length?`${hit.length} of ${all.length} clips`:'No clips yet. Tap Check for new.';
  $('list').replaceChildren(...hit.map(([id,c])=>{const i=el('img',{alt:'',className:'ph'});i.dataset.id=id;seen.observe(i);
    return el('button',{className:'clip',onclick:()=>detail(id)},i,el('span',{},el('strong',{textContent:c.name}),el('span',{textContent:[c.lift,c.weight&&(/^\d/.test(c.weight)&&!/[a-z]{3}/.test(c.weight)?c.weight+' kg':c.weight==='not confirmed'?'weight not confirmed':c.weight)].filter(Boolean).join(', ')}),el('span',{className:'soft',textContent:c.sec?`${Math.round(c.sec)} s${c.best?`, best ${c.best.join(' to ')} s`:''}`:'Could not be read yet'}),el('span',{className:'warn',textContent:flags(c)})))}));
}
async function detail(id){
  const c=clips[open=id];$('dName').textContent=c.name;$('dSheet').removeAttribute('src');$('dSpec').textContent=c.sec?`${c.w}×${c.h}, ${c.sec} s. ${flags(c)}`:'This clip could not be read yet.';$('ask').hidden=c.people!=='ask';
  $('dNote').textContent=[c.text&&`On-screen text: ${c.text}`,c.notes].filter(Boolean).join('\n');$('dNote').style.whiteSpace='pre-line';
  $('eLift').value=c.lift||'';$('eWeight').value=c.weight||'';$('eSide').value=c.side||'';$('eBest').value=(c.best||[]).join(' to ');$('dOpen').href=`https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;$('dMsg').textContent='';$('d').showModal();
  const s=await pic(id);if(s&&open===id)$('dSheet').src=s;
}
async function change(id,o){await post({type:'merge',clips:{[id]:o}});Object.assign(clips[id],o);draw()}
$('dSave').onclick=async()=>{
  const n=($('eBest').value.match(/\d+(\.\d+)?/g)||[]).map(Number),best=n.length===2&&n[0]<n[1]&&n[1]<=clips[open].sec+.5?n:null;
  if(!best)return $('dMsg').textContent='Best seconds needs a start and an end inside the clip, like 13 to 24.';
  $('dMsg').textContent='Saving';try{await change(open,{lift:$('eLift').value.trim(),weight:$('eWeight').value.trim(),side:$('eSide').value.trim(),best});$('d').close()}catch(e){$('dMsg').textContent=e.message}};
for(const b of document.querySelectorAll('[data-who]'))b.onclick=async()=>{const id=open,who=b.dataset.who;$('dMsg').textContent='Saving';
  try{await change(id,{people:who});$('ask').hidden=true;$('dMsg').textContent=who==='me'?'Saved. Tap Check for new when you are done, and Gemini tags it.':'Saved. This clip will not go to Gemini. Fill in the tags yourself.'}catch(e){$('dMsg').textContent=e.message}};
$('scan').onclick=async()=>{$('count').textContent='Starting';try{await post({type:'run'});$('count').textContent='Checking Drive. New clips show up here in a few minutes.'}catch(e){$('count').textContent=e.message}};
$('q').oninput=draw;
async function load(){draw();if(!linked())return;$('count').textContent='Loading clips';try{clips=(await post({type:'index'})).clips;draw()}catch(e){$('count').textContent=e.message}}

$('link').onclick=()=>{$('lUrl').value=link.url;$('lKey').value=link.key;$('lMsg').textContent='';$('l').showModal()};
$('lSave').onclick=async()=>{const url=$('lUrl').value.trim(),key=$('lKey').value.trim(),old=link;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)&&!/^http:\/\/localhost/.test(url)||!key)return $('lMsg').textContent='Paste the web address that ends in /exec, and the key.';
  link={url,key};$('lMsg').textContent='Checking';try{await post({type:'ping'});try{localStorage.setItem(K,JSON.stringify(link))}catch(e){}$('l').close();load();notes()}catch(e){link=old;$('lMsg').textContent=e.message}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('d').open)load()});
kv('get','now').then(t=>{if(t&&!take&&!mr){take=new Blob([t.blob],{type:t.type});show();$('msg').textContent='This take is not in Drive yet.'}});
load();notes();
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
