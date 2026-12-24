// Content engine, phone screen. Holds no clips, names or keys: everything comes from Drive with the key kept on this phone.
const $=i=>document.getElementById(i),K='ce-link-v1';let link={url:'',key:''},clips={},reels={},filter='all',open=null;
try{link={...link,...JSON.parse(localStorage.getItem(K)||'{}')}}catch(e){}
const linked=()=>!!(link.url&&link.key);
const post=async o=>{if(!linked())throw Error('Link Google Drive first');let j;try{j=await(await fetch(link.url,{method:'POST',body:JSON.stringify({key:link.key,...o})})).json()}catch(e){throw Error('No answer from Drive. Check your signal')}if(!j.ok)throw Error(j.error||'Drive did not accept it');return j};
const el=(t,o={},...k)=>{const e=Object.assign(document.createElement(t),o);e.append(...k);return e};
const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

// One screen at a time. The Reel screens hide the tabs, so there is only one thing to do next.
let at='home',now=null;
function go(to,id=null){at=to;now=id;for(const x of ['home','make','reel','clips'])$(x).hidden=x!==to;document.querySelector('.tabs').hidden=to==='make'||to==='reel';for(const x of document.querySelectorAll('[data-tab]'))x.dataset.tab===to?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current');if(to==='home')home();if(to==='reel')reel();else $('ok').hidden=true;poll();scrollTo(0,0)}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>go(b.dataset.tab);
for(const b of document.querySelectorAll('[data-home]'))b.onclick=()=>go('home');
$('new').onclick=()=>linked()?go('make'):$('link').click();
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();

// A take is kept on the phone until Drive has it, so a lost signal does not lose the idea.
const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('ce',1);r.onupgradeneeded=()=>r.result.createObjectStore('take');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const kv=async(m,...a)=>{try{const d=await db();return await new Promise((ok,no)=>{const r=d.transaction('take','readwrite').objectStore('take')[m](...a);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}catch(e){}};
let take=null,mr=null,tick=0;
function show(){$('take').hidden=!take;$('pickRow').hidden=!!take;if(take){$('play').src=URL.createObjectURL(take);$('rec').textContent='Record again'}else $('rec').textContent='Record'}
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
  try{let id='';
    const n=new Date(),p=x=>String(x).padStart(2,'0'),ext=/mp4|m4a/.test(b.type)?'m4a':/webm/.test(b.type)?'webm':(b.name||'').split('.').pop()||'m4a';
    const name=`${n.getFullYear()}-${p(n.getMonth()+1)}-${p(n.getDate())} ${p(n.getHours())}${p(n.getMinutes())} ${$('nm').value.trim()||'voice note'}.${ext}`;
    const {session}=await post({type:'start',name,mime:b.type||'audio/mp4'}),step=6*1048576;
    for(let a=0;a<b.size;a+=step){$('msg').textContent=`Saving ${Math.round(a/b.size*100)}%`;id=(await post({type:'chunk',session,from:a,total:b.size,data:await b64(b.slice(a,a+step))})).id}
    const title=$('nm').value.trim()||'New Reel';take=null;$('nm').value='';await kv('delete','now');show();$('msg').textContent='';await start(id,title);go('reel',id);
  }catch(e){$('msg').textContent=e.message+'. The take is still on this phone.'}
  $('send').disabled=false;
};
// Reels
const live=()=>Object.entries(reels).filter(([,r])=>!r.hidden).sort(([,a],[,b])=>(b.created||'').localeCompare(a.created||''));
const stuck=r=>r.state==='writing'&&Date.now()-new Date(r.updated)>12*6e4;
const change1=async(id,set,go)=>{reels[id]={...reels[id],...set,updated:new Date().toISOString()};await post({type:'reel',id,set,go})};
const start=(id,title)=>change1(id,{state:'writing',doing:'',title,created:new Date().toISOString()},true);
// One still out of the clip's twelve, the one nearest to that second.
async function still(t,id,sec){t.dataset.want=id+sec;t.className='tile';t.textContent='';t.style.backgroundImage='';const c=clips[id],src=c&&await pic(id);if(!src||t.dataset.want!==id+sec)return;const n=Math.max(0,Math.min(11,Math.floor(sec/c.sec*12)));t.className='tile on';t.style.backgroundImage=`url(${src})`;t.style.backgroundPosition=`${n%4/3*100}% ${(n>>2)/2*100}%`}
function shotTile(s,t=el('div',{className:'tile'})){if(s.kind==='clip')still(t,s.clip,s.from+s.seconds/2);else{t.dataset.want='';t.style.backgroundImage='';t.className='tile gap';t.textContent=s.kind==='ai'?'AI shot':'Film this'}return t}
const SAY={writing:r=>stuck(r)?'Stopped. Open to try again':(r.doing||'Starting')+'…',story:()=>'Your turn: check the storyboard',approved:()=>'Approved',failed:()=>'Did not work. Open to try again'};
function home(){
  const a=live();$('hMsg').textContent=!linked()?'First link your Google Drive. You do this once.':a.length?'':'No Reels yet. Tap New Reel and say your idea.';$('new').textContent=linked()?'New Reel':'Link Google Drive';
  $('reels').replaceChildren(...a.map(([id,r])=>{const s=(r.shots||[]).find(x=>x.kind==='clip');return el('button',{className:'reel'+(/story|failed/.test(r.state)||stuck(r)?' turn':''),onclick:()=>go('reel',id)},s?shotTile(s):el('div',{className:'tile'}),el('span',{},el('strong',{textContent:r.title}),el('span',{className:r.state==='story'?'hot':'soft',textContent:(SAY[r.state]||(()=>''))(r)})))}));
}
function reel(){
  const id=now,r=reels[id],box=$('reel');if(!r)return go('home');
  const step=r.state==='approved'?2:1,shots=r.shots||[],total=shots.reduce((n,s)=>n+s.seconds,0);$('ok').hidden=r.state!=='story';
  const top=[el('div',{className:'top'},el('button',{textContent:'Back',onclick:()=>go('home')}),el('h1',{textContent:r.title})),el('ol',{className:'steps'},...['Idea','Storyboard','Edit','Ready'].map((t,i)=>el('li',{textContent:t,className:i<step?'did':i===step?'now':''})))];
  const again=()=>el('button',{className:'go',textContent:'Try again',onclick:async e=>{e.target.disabled=true;try{await change1(id,{state:'writing',doing:'',error:''},true)}catch(x){r.state='failed';reels[id]={...r,error:x.message}}if(now===id)reel();poll()}});
  if(r.state==='writing'&&!stuck(r))return box.replaceChildren(...top,el('div',{className:'work',role:'status'},el('div',{className:'dot'}),el('h2',{textContent:r.doing||'Starting'}),el('p',{className:'soft',textContent:'This takes about two minutes. You can close the app and come back.'})),drop(id));
  if(r.state==='failed'||stuck(r))return box.replaceChildren(...top,el('p',{textContent:r.error||'It stopped halfway.'}),again(),drop(id));
  let t=0;
  box.replaceChildren(...top,...(r.state==='approved'?[el('p',{textContent:'Storyboard approved. Nothing is edited yet: the edit step is being built next, and it will start from here.'}),el('button',{textContent:'Change the storyboard',onclick:async()=>{try{await change1(id,{state:'story'})}catch(e){r.state='approved'}reel()}})]:[]),
    el('p',{textContent:r.idea}),el('button',{className:'go',textContent:`Play storyboard, ${Math.round(total)} s`,onclick:()=>play(shots)}),
    el('div',{style:'display:grid;gap:10px'},...shots.map((s,n)=>{const from=t;t+=s.seconds;const b=el('button',{className:'shot',onclick:()=>r.state==='story'&&edit(n)},shotTile(s),el('span',{},el('p',{className:'soft small',textContent:`${n+1}. ${from.toFixed(1)} to ${t.toFixed(1)} s`}),el('p',{className:'say',textContent:s.say||'(no words)'}),s.text?el('p',{className:'hot small',textContent:'On screen: '+s.text}):'',el('p',{className:'soft small',textContent:(s.kind==='clip'?(clips[s.clip]||{}).name+'. ':s.kind==='ai'?'To be made with AI: ':'You film: ')+s.picture})));return b})),
    ...((r.left_out||[]).length?[el('h2',{textContent:'Also in your note'}),el('p',{className:'soft',textContent:'Each could be its own Reel: '+r.left_out.join('. ')+'.'})]:[]),
    el('details',{},el('summary',{textContent:'What you said, word for word'}),el('p',{className:'soft',textContent:r.transcript||''})),drop(id));
}
function drop(id){let sure=false;return el('button',{textContent:'Remove this Reel',onclick:async e=>{if(!sure){sure=true;return e.target.textContent='Tap again to remove. Your voice note stays in Drive.'}try{await change1(id,{hidden:true});go('home')}catch(x){delete reels[id].hidden;e.target.textContent=x.message}}})}
$('yes').onclick=async()=>{const id=now;$('yes').disabled=true;try{await change1(id,{state:'approved'})}catch(e){reels[id].state='story';alertLine(e.message)}$('yes').disabled=false;reel()};
const alertLine=t=>{$('fix').textContent=t;setTimeout(()=>$('fix').textContent='Change something',4000)};
$('fix').onclick=()=>{$('cText').value='';$('cMsg').textContent='';$('c').showModal()};
$('cSend').onclick=async()=>{const note=$('cText').value.trim(),id=now;if(!note)return $('cText').focus();$('cSend').disabled=true;$('cMsg').textContent='Sending';try{await change1(id,{state:'writing',doing:'',note},true);$('c').close();reel();poll()}catch(e){reels[id].state='story';$('cMsg').textContent=e.message}$('cSend').disabled=false};

// Change one shot by hand
let ed=null;
function edit(n){ed={n,...reels[now].shots[n]};$('sT').textContent='Shot '+(n+1);$('sSay').value=ed.say;$('sText').value=ed.text;$('sSec').value=ed.seconds;$('sQ').value='';$('sMsg').textContent='';look();picks();$('s').showModal()}
function look(){const c=ed.kind==='clip'&&clips[ed.clip];$('sFrom').disabled=!c;if(c){$('sFrom').max=Math.max(0,c.sec-ed.seconds);ed.from=Math.min(ed.from||0,+$('sFrom').max);$('sFrom').value=ed.from}$('sFromT').textContent=c?`Starts at ${ed.from} s of ${c.name}`:'No clip yet. Pick one below, or leave it';shotTile(ed,$('sTile'))}
function picks(){const w=$('sQ').value.toLowerCase().split(/\s+/).filter(Boolean),a=Object.entries(clips).filter(([,c])=>TESTS.ready(c)&&c.sec&&match(c,w)).slice(0,30);$('picks').replaceChildren(...a.map(([id,c])=>{const t=el('div',{className:'tile'});lazy(t,()=>still(t,id,(c.best||[0])[0]+1));return el('button',{className:id===ed.clip?'sel':'',onclick:()=>{ed.kind='clip';ed.clip=id;ed.from=(c.best||[0])[0];look();picks()}},t,el('span',{textContent:c.name.replace(/^\d{4}-/,'')}))}))}
$('sFrom').oninput=()=>{ed.from=+$('sFrom').value;look()};$('sSec').onchange=()=>{ed.seconds=Math.max(1,Math.min(8,+$('sSec').value||3));$('sSec').value=ed.seconds;look()};$('sQ').oninput=picks;
async function saveShots(shots){const id=now,old=reels[id].shots;$('sMsg').textContent='Saving';try{await change1(id,{shots});$('s').close();reel()}catch(e){reels[id].shots=old;$('sMsg').textContent=e.message}}
$('sSave').onclick=()=>{const {n,...x}=ed,a=[...reels[now].shots];if(x.kind==='clip'&&clips[x.clip].sec<x.seconds)return $('sMsg').textContent='The clip is shorter than the shot.';const was=a[n];x.say=$('sSay').value.trim();x.text=$('sText').value.trim();if(x.clip!==was.clip){x.picture=clips[x.clip].lift;x.why='Your pick'}a[n]=x;saveShots(a)};
$('sDel').onclick=()=>{const a=reels[now].shots.filter((_,i)=>i!==ed.n);if(!a.length)return $('sMsg').textContent='A Reel needs at least one shot.';saveShots(a)};

// Plays the stills at the real pace, so the timing can be judged before anything is edited.
let pt=0;function play(shots){let n=0;const total=shots.reduce((a,s)=>a+s.seconds,0);let gone=0;const next=()=>{if(n>=shots.length)return stop();const s=shots[n++];shotTile(s,$('pTile'));$('pText').textContent=s.text;$('pSay').textContent=s.say;gone+=s.seconds;$('pBar').style.transition='none';$('pBar').offsetWidth;$('pBar').style.transition=`width ${s.seconds}s linear`;$('pBar').style.width=gone/total*100+'%';pt=setTimeout(next,s.seconds*1000)};$('pBar').style.width=0;Promise.all(shots.filter(s=>s.kind==='clip').map(s=>pic(s.clip))).then(()=>$('player').open&&next());$('player').showModal()}
const stop=()=>{clearTimeout(pt);$('player').close()};$('pStop').onclick=stop;$('player').onclose=()=>clearTimeout(pt);

// Looks again every few seconds, only while something is being written.
let timer=0;function poll(){clearTimeout(timer);if(!document.hidden&&live().some(([,r])=>r.state==='writing'&&!stuck(r)))timer=setTimeout(async()=>{await getReels();poll()},5000)}
async function getReels(){try{const was=JSON.stringify(reels[now]),a=(await post({type:'reels'})).reels;reels=a;if(at==='home')home();if(at==='reel'&&JSON.stringify(reels[now])!==was)reel()}catch(e){if(at==='home')$('hMsg').textContent=e.message}}
// A voice note without a Reel gets one by itself.
async function claim(){try{for(const n of (await post({type:'notes'})).notes)if(!reels[n.id])await change1(n.id,{state:'writing',doing:'',title:n.name.replace(/^[\d\- ]+|\.\w+$/g,'')||'New Reel',created:n.createdTime},true);home()}catch(e){}}

// Clips
const TESTS={all:()=>true,ask:c=>c.people==='ask',ready:c=>/me|others/.test(c.people),talking:c=>/talking/.test(c.mode||''),text:c=>!!c.text,kid:c=>c.people==='child'};
const NAMES={all:'All',ask:'Needs your eyes',ready:'Can use',talking:'Talking',text:'Text on it',kid:'Kid, not used'};
const said=c=>[c.name,c.lift,c.weight&&c.weight+' kg',c.side,c.angle,c.place,c.mode,c.text,c.notes,c.quality,c.folder].join(' ').toLowerCase();
const flags=c=>[c.people==='ask'&&'Needs your eyes',c.people==='child'&&'Kid in shot, not used',c.people==='others'&&'Other people in shot',c.text&&'Text on it',c.quality&&c.quality!=='sharp'&&({usable:'720p',soft:'Soft picture','too small':'Small picture'})[c.quality]].filter(Boolean).join(' · ');
const pics={},todo=new WeakMap(),seen=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){seen.unobserve(e.target);todo.get(e.target)()}}),{rootMargin:'300px'});
const lazy=(e,f)=>{todo.set(e,f);seen.observe(e)};
const match=(c,words)=>words.every(w=>/^\d+$/.test(w)?(said(c).match(/\d+/g)||[]).includes(w):said(c).includes(w));
const pic=id=>pics[id]||=post({type:'sheet',id}).then(r=>r.data&&'data:image/jpeg;base64,'+r.data).catch(()=>{delete pics[id];return null});
function draw(){
  const words=$('q').value.toLowerCase().split(/\s+/).filter(Boolean),all=Object.entries(clips),rank={sharp:0,usable:1,soft:2,'too small':3};
  $('chips').replaceChildren(...Object.keys(TESTS).map(k=>{const b=el('button',{textContent:`${NAMES[k]} ${all.filter(([,c])=>TESTS[k](c)).length}`,onclick:()=>{filter=k;draw()}});b.setAttribute('aria-pressed',k===filter);return b}));
  const hit=all.filter(([,c])=>TESTS[filter](c)&&match(c,words)).sort(([,a],[,b])=>(rank[a.quality]??9)-(rank[b.quality]??9)||(b.date||'').localeCompare(a.date||''));
  $('count').textContent=!linked()?'Link Google Drive to see your clips.':all.length?`${hit.length} of ${all.length} clips`:'No clips yet. Tap Check for new.';
  $('list').replaceChildren(...hit.map(([id,c])=>{const i=el('img',{alt:'',className:'ph'});lazy(i,async()=>{const x=await pic(id);if(x)i.src=x});
    return el('button',{className:'clip',onclick:()=>detail(id)},i,el('span',{},el('strong',{textContent:c.name}),el('span',{textContent:[c.lift,c.weight&&(/^\d/.test(c.weight)&&!/[a-z]{3}/.test(c.weight)?c.weight+' kg':c.weight==='not confirmed'?'weight not confirmed':c.weight)].filter(Boolean).join(', ')}),el('span',{className:'soft',textContent:c.sec?`${Math.round(c.sec)} s${c.best?`, best ${c.best.join(' to ')} s`:''}`:'Could not be read yet'}),el('span',{className:/child|ask/.test(c.people)?'warn':'soft',textContent:flags(c)})))}));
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
$('scan').onclick=async()=>{$('count').textContent='Starting';try{await post({type:'run',job:'library'});$('count').textContent='Checking Drive. New clips show up here in a few minutes.'}catch(e){$('count').textContent=e.message}};
$('q').oninput=draw;
async function load(){draw();home();if(!linked())return;try{const [c]=await Promise.all([post({type:'index'}),getReels()]);clips=c.clips;draw();if(at==='home')home();if(at==='reel'&&!$('s').open)reel();await claim();poll()}catch(e){$('count').textContent=$('hMsg').textContent=e.message}}

$('link').onclick=()=>{$('lUrl').value=link.url;$('lKey').value=link.key;$('lMsg').textContent='';$('l').showModal()};
$('lSave').onclick=async()=>{const url=$('lUrl').value.trim(),key=$('lKey').value.trim(),old=link;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)&&!/^http:\/\/localhost/.test(url)||!key)return $('lMsg').textContent='Paste the web address that ends in /exec, and the key.';
  link={url,key};$('lMsg').textContent='Checking';try{await post({type:'ping'});try{localStorage.setItem(K,JSON.stringify(link))}catch(e){}$('l').close();load()}catch(e){link=old;$('lMsg').textContent=e.message}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!document.querySelector('dialog[open]')&&!mr)load()});
kv('get','now').then(t=>{if(t&&!take&&!mr){take=new Blob([t.blob],{type:t.type});show();$('msg').textContent='This take is not a Reel yet.';if(linked())go('make')}});
load();
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
