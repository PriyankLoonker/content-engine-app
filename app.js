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
async function put(b,name,to,tell){const {session}=await post({type:'start',name,to,mime:b.type||'audio/mp4'}),step=6*1048576;let id='';for(let a=0;a<b.size;a+=step){tell(Math.round(a/b.size*100)+'%');id=(await post({type:'chunk',session,from:a,total:b.size,data:await b64(b.slice(a,a+step))})).id}return id}
$('send').onclick=async()=>{
  const b=take;if(!b)return;$('send').disabled=true;
  try{let id='';
    const n=new Date(),p=x=>String(x).padStart(2,'0'),ext=/mp4|m4a/.test(b.type)?'m4a':/webm/.test(b.type)?'webm':(b.name||'').split('.').pop()||'m4a';
    const name=`${n.getFullYear()}-${p(n.getMonth()+1)}-${p(n.getDate())} ${p(n.getHours())}${p(n.getMinutes())} ${$('nm').value.trim()||'voice note'}.${ext}`;
    id=await put(b,name,'notes',t=>$('msg').textContent='Saving '+t);
    const title=$('nm').value.trim()||'New Reel';take=null;$('nm').value='';await kv('delete','now');show();$('msg').textContent='';await start(id,title);go('reel',id);
  }catch(e){$('msg').textContent=e.message+'. The take is still on this phone.'}
  $('send').disabled=false;
};
// Reels
const live=()=>Object.entries(reels).filter(([,r])=>!r.hidden).sort(([,a],[,b])=>(b.created||'').localeCompare(a.created||''));
const busy=r=>r.state==='working'||r.state==='writing';
const fresh=a=>{for(const r of Object.values(a)){if(r.state==='writing'){r.state='working';r.stage='write'}if(r.shots&&!r.script){r.script=r.shots.map(s=>s.say).filter(Boolean).join('\n');if(r.state==='story'||r.state==='approved')r.state='script'}}return a};
const stuck=r=>busy(r)&&Date.now()-new Date(r.updated)>(r.stage==='cut'?30:12)*6e4;
const change1=async(id,set,go)=>{reels[id]={...reels[id],...set,updated:new Date().toISOString()};await post({type:'reel',id,set,go})};
const work=(id,stage,more={})=>change1(id,{state:'working',stage,doing:'',error:'',note:'',...more},stage==='cut'?'cut':true);
const start=(id,title)=>work(id,'write',{title,created:new Date().toISOString()});
// One still out of the clip's twelve, the one nearest to that second.
async function still(t,id,sec){t.dataset.want=id+sec;t.className='tile';t.textContent='';t.style.backgroundImage='';const c=clips[id],src=c&&await pic(id);if(!src||t.dataset.want!==id+sec)return;const n=Math.max(0,Math.min(11,Math.floor(sec/c.sec*12)));t.className='tile on';t.style.backgroundImage=`url(${src})`;t.style.backgroundPosition=`${n%4/3*100}% ${(n>>2)/2*100}%`}
function shotTile(s,t=el('div',{className:'tile'})){if(s.file){t.dataset.want='';t.textContent=s.file.thumb?'':'Your shot';t.className='tile';t.style.backgroundPosition='center';t.style.backgroundImage=s.file.thumb?`url(${s.file.thumb})`:''}else if(s.kind==='clip')still(t,s.clip,s.from+s.seconds/2);else{t.dataset.want='';t.style.backgroundImage='';t.className='tile gap';t.textContent='Needs a clip'}return t}
const SAY={working:r=>stuck(r)?'Stopped. Open to try again':(r.doing||'Starting')+'…',script:()=>'Your turn: check the script',story:()=>'Your turn: check the shots',cut:()=>'Your video is ready',failed:()=>'Did not work. Open to try again'};
function home(){
  const a=live();$('hMsg').textContent=!linked()?'First link your Google Drive. You do this once.':a.length?'':'No Reels yet. Tap New Reel and say your idea.';$('new').textContent=linked()?'New Reel':'Link Google Drive';
  $('reels').replaceChildren(...a.map(([id,r])=>{const s=(r.shots||[]).find(x=>x.kind==='clip');return el('button',{className:'reel'+(/script|story|cut|failed/.test(r.state)||stuck(r)?' turn':''),onclick:()=>go('reel',id)},s?shotTile(s):el('div',{className:'tile'}),el('span',{},el('strong',{textContent:r.title}),el('span',{className:r.state==='story'?'hot':'soft',textContent:(SAY[r.state]||(()=>''))(r)})))}));
}
const STEP={write:1,match:2,cut:3},AT={script:1,story:2,cut:3};
const TAKES={write:'About two minutes.',match:'About five minutes. Every clip is looked at before it is used.',cut:'About fifteen minutes. The first one takes longer.'};
function reel(){
  const id=now,r=reels[id],box=$('reel');if(!r)return go('home');
  const step=AT[r.state]||STEP[r.stage]||1,shots=r.shots||[],mine=s=>s.kind==='clip'||s.file,gaps=shots.filter(s=>!mine(s)).length;
  $('ok').hidden=!/script|story/.test(r.state);$('yes').textContent=r.state==='script'?'Find my clips':'Make the video';$('yes').disabled=r.state==='story'&&gaps>0;
  const back=(state,t)=>el('button',{textContent:t,onclick:async()=>{const was=r.state;try{await change1(id,{state})}catch(e){reels[id].state=was}reel();scrollTo(0,0)}});
  const top=[el('div',{className:'top'},el('button',{textContent:'Back',onclick:()=>go('home')}),el('h1',{textContent:r.title})),el('ol',{className:'steps'},...['Idea','Script','Shots','Video'].map((t,i)=>el('li',{textContent:t,className:i<step?'did':i===step?'now':''})))];
  const again=()=>el('button',{className:'go',textContent:'Try again',onclick:async e=>{e.target.disabled=true;const stage=r.stage||'write',note=r.note||'';try{await work(id,stage,{note})}catch(x){reels[id]={...r,state:'failed',error:x.message}}if(now===id)reel();poll()}});
  if(busy(r)&&!stuck(r))return box.replaceChildren(...top,el('div',{className:'work',role:'status'},el('div',{className:'dot'}),el('h2',{textContent:r.doing||'Starting'}),el('p',{className:'soft',textContent:TAKES[r.stage]+' You can close the app and come back.'})),drop(id));
  if(r.state==='failed'||stuck(r))return box.replaceChildren(...top,el('p',{textContent:r.error||'It stopped halfway.'}),again(),...(r.stage==='match'?[back('script','Back to the script')]:r.stage==='cut'?[back('story','Back to the shots')]:[]),drop(id));
  const heard=el('details',{},el('summary',{textContent:'What you said, word for word'}),el('p',{className:'soft',textContent:r.transcript||''}));
  if(r.state==='script'){
    const t=el('textarea',{id:'script',value:r.script||'',rows:12}),n=el('p',{className:'soft'}),size=()=>{const w=t.value.trim().split(/\s+/).filter(Boolean).length,l=t.value.split('\n').filter(x=>x.trim()).length;n.textContent=`${l} shots, about ${Math.round(w/2.6+l*.2)} seconds`;t.style.height='auto';t.style.height=t.scrollHeight+4+'px'};t.setAttribute('aria-label','Script');t.oninput=size;
    box.replaceChildren(...top,el('p',{textContent:r.idea||''}),el('p',{className:'soft',textContent:'These are the words you will hear. Edit them here. Each line is one shot.'}),t,n,
      ...((r.left_out||[]).length?[el('h2',{textContent:'Also in your note'}),el('p',{className:'soft',textContent:'Each could be its own Reel: '+r.left_out.join('. ')+'.'})]:[]),heard,drop(id));return size()}
  if(r.state==='cut')return done(id,r,box,top,back);
  const total=shots.reduce((n,s)=>n+s.seconds,0);
  box.replaceChildren(...top,...(gaps?[el('p',{className:'warn',textContent:`${gaps} ${gaps>1?'shots need':'shot needs'} a clip before the video can be made.`})]:[]),
    el('button',{className:'go',textContent:`Play the shots, ${Math.round(total)} s`,onclick:()=>play(shots)}),
    el('div',{style:'display:grid;gap:10px'},...shots.map((s,n)=>{const c=clips[s.clip];return el('button',{className:'shot'+(mine(s)?'':' turn'),onclick:()=>edit(n)},shotTile(s),el('span',{},el('p',{className:'say',textContent:s.say}),s.text?el('p',{className:'hot small',textContent:'On screen: '+s.text}):'',
      el('p',{className:'small',textContent:s.file?'Your own shot':c?`${day(c.date)}, ${c.name.replace(/^\d{4}-\d\d-\d\d /,'')}, from ${s.from} s`:''}),el('p',{className:'soft small',textContent:s.file?s.life||'':s.picture}),
      s.kind==='clip'&&!s.file&&!s.seen&&s.why!=='Your pick'?el('p',{className:'warn small',textContent:'Other people in this clip, so it was picked from its tags. Check it.'}):'',s.life&&!s.file?el('p',{className:'hot small',textContent:'Normal-life shot goes well here. Tap to add one.'}):''))})),
    back('script','Back to the script'),heard,drop(id));
}
const day=d=>{const x=new Date(d+'T12:00');return isNaN(x)?'':x.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})};
// The finished video comes out of Drive in pieces, once, and stays in memory while the app is open.
const films={};
async function film(v,tell){if(films[v.id])return films[v.id];const parts=[],step=6*1048576;for(let a=0;a<v.size;a+=step){tell(Math.round(a/v.size*100)+'%');const d=(await post({type:'read',id:v.id,from:a,len:step})).data;parts.push(Uint8Array.from(atob(d),c=>c.charCodeAt(0)))}const b=new Blob(parts,{type:'video/mp4'});return films[v.id]={b,url:URL.createObjectURL(b)}}
function done(id,r,box,top,back){
  const v=r.video,vid=el('video',{controls:true,playsInline:true,className:'film'}),msg=el('p',{className:'soft',role:'status'}),save=el('button',{className:'go',textContent:'Save to iPhone',disabled:true});let f=null;
  const get=()=>film(v,t=>msg.textContent='Loading your video '+t).then(x=>{f=x;vid.src=x.url;save.disabled=false;msg.textContent=''}).catch(e=>{msg.replaceChildren(e.message+'. ',el('button',{textContent:'Try again',onclick:get}))});
  save.onclick=async()=>{const file=new File([f.b],r.title.replace(/[^\w -]/g,'')+'.mp4',{type:'video/mp4'});if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file]})}catch(e){}}else el('a',{href:f.url,download:file.name}).click()};
  box.replaceChildren(...top,vid,msg,save,
    ...((v.weak||[]).length?[el('p',{className:'warn',textContent:`Listen closely to line ${v.weak.join(' and ')}. Some words may not have come out right.`})]:[]),
    el('p',{className:'soft',textContent:`${Math.round(v.sec)} seconds. Saved in Drive: Content engine, Reels. The voice is an AI copy of yours, so turn on Instagram's AI label when you post.`}),
    el('h2',{textContent:'Change it'}),el('div',{className:'row'},back('script','The words'),back('story','The shots')),
    el('button',{textContent:'Same cut, new voice take',onclick:async()=>{try{await work(id,'cut')}catch(e){reels[id].state='cut';msg.textContent=e.message;return}reel();poll()}}),drop(id));get();
}
function drop(id){let sure=false;return el('button',{textContent:'Remove this Reel',onclick:async e=>{if(!sure){sure=true;return e.target.textContent='Tap again to remove. Everything stays in Drive.'}try{await change1(id,{hidden:true});go('home')}catch(x){delete reels[id].hidden;e.target.textContent=x.message}}})}
const words=()=>$('script')?$('script').value.split('\n').map(x=>x.trim()).filter(Boolean).join('\n'):reels[now].script;
$('yes').onclick=async()=>{const id=now,r={...reels[id]},script=words();if(!script)return;$('yes').disabled=true;try{r.state==='script'?await work(id,'match',{script}):await work(id,'cut')}catch(e){reels[id]={...r,script};alertLine(e.message)}$('yes').disabled=false;reel();poll();scrollTo(0,0)};
const alertLine=t=>{$('fix').textContent=t;setTimeout(()=>$('fix').textContent='Change something',4000)};
$('fix').onclick=()=>{const a=reels[now].state==='script';$('cHint').textContent=a?'Say it like you would to a writer. "Shorter. Open with the 40 line. More English."':'Say it like you would to an editor. "Use this morning\'s snatches in shot 2. Less gym."';$('cText').value='';$('cMsg').textContent='';$('c').showModal()};
$('cSend').onclick=async()=>{const note=$('cText').value.trim(),id=now,r={...reels[id]},script=words();if(!note)return $('cText').focus();$('cSend').disabled=true;$('cMsg').textContent='Sending';try{await work(id,r.state==='script'?'write':'match',{note,script});$('c').close();reel();poll()}catch(e){reels[id]={...r,script};$('cMsg').textContent=e.message}$('cSend').disabled=false};

// Change one shot by hand
let ed=null;
function edit(n){ed={n,...reels[now].shots[n]};$('sT').textContent='Shot '+(n+1);$('sSay').textContent=ed.say;$('lifeBox').hidden=!!ed.proof;$('lifeT').textContent=ed.life||'A normal moment from your day';$('lifeDrop').hidden=!ed.file;$('lifeMsg').textContent='';$('sText').value=ed.text||'';$('sQ').value='';$('sMsg').textContent='';look();picks();$('s').showModal()}
function look(){const c=ed.kind==='clip'&&clips[ed.clip];$('sFrom').disabled=!c||!!ed.file;if(c){$('sFrom').max=Math.max(0,c.sec-ed.seconds);ed.from=Math.min(ed.from||0,+$('sFrom').max);$('sFrom').value=ed.from}$('sFromT').textContent=ed.file?'Using your own shot':c?`Starts at ${ed.from} s of ${c.name}`:ed.picture;shotTile(ed,$('sTile'))}
function picks(){const w=$('sQ').value.toLowerCase().split(/\s+/).filter(Boolean),a=Object.entries(clips).filter(([,c])=>TESTS.ready(c)&&c.sec&&match(c,w)).slice(0,30);$('picks').replaceChildren(...a.map(([id,c])=>{const t=el('div',{className:'tile'});lazy(t,()=>still(t,id,(c.best||[0])[0]+1));return el('button',{className:id===ed.clip?'sel':'',onclick:()=>{ed.kind='clip';ed.file=null;$('lifeDrop').hidden=true;ed.clip=id;ed.from=(c.best||[0])[0];look();picks()}},t,el('span',{textContent:c.name.replace(/^\d{4}-/,'')}))}))}
$('sFrom').oninput=()=>{ed.from=+$('sFrom').value;look()};$('sQ').oninput=picks;
async function saveShots(shots){const id=now,old=reels[id].shots;$('sMsg').textContent='Saving';try{await change1(id,{shots});$('s').close();reel()}catch(e){reels[id].shots=old;$('sMsg').textContent=e.message}}
$('sSave').onclick=()=>{const {n,...x}=ed,a=[...reels[now].shots];const was=a[n];if(!x.file)delete x.file;x.text=$('sText').value.trim();if(x.clip&&(x.clip!==was.clip||x.from!==was.from)){x.picture=clips[x.clip].lift;x.why='Your pick'}a[n]=x;saveShots(a)};
// A normal-life shot: filmed on the phone, or made in an AI video tool from a photo of him.
const PROMPT=t=>`Vertical 9:16 video, 5 seconds, realistic, natural light, handheld phone look. The man in my reference photo, same face, beard, hair and build, everyday clothes. ${t} One continuous shot, small natural movement. No other faces, no children, no exercise, no weights, no text, no logos.`;
$('lifeCopy').onclick=async()=>{try{await navigator.clipboard.writeText(PROMPT(ed.life||'He drinks chai on his balcony in the morning.'));$('lifeMsg').textContent='Copied. Paste it with a clear photo of you.'}catch(e){$('lifeMsg').textContent=PROMPT(ed.life||'')}};
$('lifeAdd').onclick=()=>$('lifeFile').click();$('lifeDrop').onclick=()=>{ed.file=null;$('lifeDrop').hidden=true;look()};
const thumb=f=>new Promise(ok=>{const v=el('video',{muted:true,playsInline:true,src:URL.createObjectURL(f)}),end=x=>{URL.revokeObjectURL(v.src);ok(x)};setTimeout(()=>end(''),6000);v.onloadeddata=()=>v.currentTime=Math.min(1,v.duration/2);v.onseeked=()=>{try{const c=el('canvas',{width:120,height:213}),k=Math.max(120/v.videoWidth,213/v.videoHeight),w=v.videoWidth*k,h=v.videoHeight*k;c.getContext('2d').drawImage(v,(120-w)/2,(213-h)/2,w,h);end(c.toDataURL('image/jpeg',.6))}catch(e){end('')}};v.onerror=()=>end('');v.load()});
$('lifeFile').onchange=async()=>{const f=$('lifeFile').files[0],mine=ed;$('lifeFile').value='';if(!f)return;$('sSave').disabled=true;try{const pic=await thumb(f),id=await put(f,new Date().toISOString().slice(0,10)+' '+(mine.life||f.name).slice(0,60)+'.'+(f.name.split('.').pop()||'mp4'),'broll',t=>$('lifeMsg').textContent='Saving '+t);mine.file={id,size:f.size,thumb:pic};if(ed===mine){$('lifeMsg').textContent='Saved to Drive. Tap Save shot to use it.';$('lifeDrop').hidden=false;look()}}catch(e){$('lifeMsg').textContent=e.message}$('sSave').disabled=false};

// Plays the stills at the real pace, so the timing can be judged before anything is edited.
let pt=0;function play(shots){let n=0;const total=shots.reduce((a,s)=>a+s.seconds,0);let gone=0;const next=()=>{if(n>=shots.length)return stop();const s=shots[n++];shotTile(s,$('pTile'));$('pText').textContent=s.text;$('pSay').textContent=s.say;gone+=s.seconds;$('pBar').style.transition='none';$('pBar').offsetWidth;$('pBar').style.transition=`width ${s.seconds}s linear`;$('pBar').style.width=gone/total*100+'%';pt=setTimeout(next,s.seconds*1000)};$('pBar').style.width=0;Promise.all(shots.filter(s=>s.kind==='clip'&&!s.file).map(s=>pic(s.clip))).then(()=>$('player').open&&next());$('player').showModal()}
const stop=()=>{clearTimeout(pt);$('player').close()};$('pStop').onclick=stop;$('player').onclose=()=>clearTimeout(pt);

// Looks again every few seconds, only while something is being written.
let timer=0;function poll(){clearTimeout(timer);if(!document.hidden&&live().some(([,r])=>busy(r)&&!stuck(r)))timer=setTimeout(async()=>{await getReels();poll()},5000)}
async function getReels(){try{const was=JSON.stringify(reels[now]),a=fresh((await post({type:'reels'})).reels);reels=a;if(at==='home')home();if(at==='reel'&&JSON.stringify(reels[now])!==was)reel()}catch(e){if(at==='home')$('hMsg').textContent=e.message}}
// A voice note without a Reel gets one by itself.
async function claim(){try{for(const n of (await post({type:'notes'})).notes)if(!reels[n.id])await work(n.id,'write',{title:n.name.replace(/^[\d\- ]+|\.\w+$/g,'')||'New Reel',created:n.createdTime});home()}catch(e){}}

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
