/* ---- GitHub repo link for avatars (paste your repo or folder URL below) ---- */
const AVATAR_REPO = 'https://github.com/MGXARNAB/Boot-Animation-Builder/tree/main/web-edition';
const AVATAR_FILES = { avAuthor: 'avatar.png', avPorter: 'avatar2.png' };

const $=i=>document.getElementById(i),ORD={intro:0,video:1,loop:2};
const ALLOWED_MEDIA=new Set(['system/product/media','system/media','system/system_ext/media']);
const ALLOWED_THEMES=new Set(['auto','dark','light','amoled']);
const ALLOWED_ACCENTS=new Set(['violet','blue','green','rose','amber','teal']);
const MAX_ZIP_BYTES=1.5*2**30,MAX_FRAME_BYTES=64*1048576;
const IC=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const setPlay=on=>{$('play').innerHTML=IC(on?'pause':'play')+(on?' Pause':' Play trimmed')};
let clips=[],act=null,busy=false,pending=0,loadingPremade=false,url=null,premade=null,donor=null;
const T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=d=>{let c=-1;for(let i=0;i<d.length;i++)c=T[(c^d[i])&255]^(c>>>8);return(c^-1)>>>0};
const safe=n=>{if(typeof n!=='string'||!n||n.length>512||n.startsWith('/')||/[\x00-\x1f\x7f\\:]/.test(n))return false;
 const parts=n.endsWith('/')?n.slice(0,-1).split('/'):n.split('/');
 return parts.length>0&&parts.every(s=>s.length>0&&s!=='.'&&s!=='..')};
function zip(files){if(files.length>65535)throw new Error('Too many files for ZIP archive.');
 const en=new TextEncoder(),out=[],cd=[];let off=0;
 for(const f of files){if(!safe(f.name))throw new Error('Unsafe entry path: '+f.name);
  const nm=en.encode(f.name),d=f.data,c=f.crc!==undefined?f.crc:crc(d),m=((f.mode||0o644)|0o100000)<<16>>>0;
  if(nm.length>65535||d.length>0xffffffff||off+30+nm.length+d.length>0xffffffff)throw new Error('Archive exceeds 4 GB ZIP limit.');
  const l=new DataView(new ArrayBuffer(30));l.setUint32(0,0x04034b50,1);l.setUint16(4,10,1);l.setUint16(6,0x800,1);l.setUint16(12,0x21,1);l.setUint32(14,c,1);l.setUint32(18,d.length,1);l.setUint32(22,d.length,1);l.setUint16(26,nm.length,1);
  out.push(l.buffer,nm,d);
  const h=new DataView(new ArrayBuffer(46));h.setUint32(0,0x02014b50,1);h.setUint16(4,0x314,1);h.setUint16(6,10,1);h.setUint16(8,0x800,1);h.setUint16(14,0x21,1);h.setUint32(16,c,1);h.setUint32(20,d.length,1);h.setUint32(24,d.length,1);h.setUint16(28,nm.length,1);h.setUint32(38,m,1);h.setUint32(42,off,1);
  cd.push(h.buffer,nm);off+=30+nm.length+d.length}
 const cs=cd.reduce((a,b)=>a+(b.byteLength),0);
 if(off+cs+22>0xffffffff)throw new Error('Archive exceeds 4 GB ZIP limit.');
 const e=new DataView(new ArrayBuffer(22));
 e.setUint32(0,0x06054b50,1);e.setUint16(8,files.length,1);e.setUint16(10,files.length,1);e.setUint32(12,cs,1);e.setUint32(16,off,1);
 return new Blob([...out,...cd,e.buffer])}
const txt=s=>new TextEncoder().encode(s);
const sq=v=>"'"+String(v||'').replace(/[\x00-\x1f\x7f]+/g,' ').trim().replace(/'/g,`'"'"'`)+"'";
const cp=v=>String(v||'').replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,256);
function log(m,c=''){const d=document.createElement('div');d.className=c;d.textContent='\u203a '+m;$('log').appendChild(d);$('log').scrollTop=1e9}
function ordered(){const o=base();const c=o[0];
 if(o.length===1&&c.role==='loop'&&c.len>=2&&$('split').checked){
  const maxLen=!c.pad&&c.dur>0?Math.min(c.len,Math.max(1,c.dur-c.start-.05)):c.len;
  if(maxLen>1){const n=Math.min(Math.floor(maxLen-.05)||1,c.len-1,Math.max(1,+$('introLen').value||1));
   if(c.pad||!c.dur||c.start+n<c.dur-.05)return[{...c,role:'intro',part:'part0',count:1,len:n},{...c,role:'loop',part:'part1',start:c.start+n,len:c.len-n}]}}
 return o}
function base(){return clips.map((c,i)=>({c,i})).sort((a,b)=>(ORD[a.c.role]-ORD[b.c.role])||a.i-b.i).map((e,k)=>({...e.c,part:'part'+k}))}
function directive(c){const tpl=$('tpl').value,l=c.role==='loop';let t='p';
 if(tpl==='complete_intro')t=c.role==='intro'?'c':'p';else if(tpl==='complete_all')t=c.role==='loop'?'p':'c';else if(tpl==='custom')t=c.ptype==='c'?'c':'p';
 return `${t} ${l?0:c.count} ${c.pause} ${c.part}`}
const fps=()=>Math.max(15,Math.min(60,+$('fps').value||30)),W=()=>Math.max(240,Math.min(2160,(+$('w').value||720)&~1)),H=()=>Math.max(240,Math.min(3840,(+$('h').value||1600)&~1));
const nFrames=c=>{const av=c.dur>0?Math.max(.1,c.dur-c.start):c.len,e=c.pad?c.len:Math.min(c.len,av);return Math.max(1,Math.round(e*fps()))};
function descText(){return [`${W()} ${H()} ${fps()}`,...ordered().map(directive)].join('\n')+'\n'}
function fmtSize(b){return (b/1048576).toFixed(2)+' MB'}
function render(){
 const sc=clips.length===1&&clips[0].role==='loop'&&clips[0].len>=2;$('splitWrap').classList.toggle('hid',!sc);if(sc)$('introLen').max=clips[0].len-1;
 const o=ordered();$('cnt').textContent=clips.length+' / 3';
 $('list').innerHTML='';
 base().forEach(c=>{const d=document.createElement('div');d.className='clip'+(c.id===act?' on':'');
  d.innerHTML='<span></span><span><b class="pill"></b> <button class="x" title="Remove" aria-label="Remove clip">'+IC('close')+'</button></span>';
  d.children[0].textContent=`${c.part} \u00b7 ${c.name}`;d.querySelector('b').textContent=c.role;
  d.onclick=e=>{if(busy)return;if(e.target.closest('.x')){URL.revokeObjectURL(c.url);clips=clips.filter(k=>k.id!==c.id);if(act===c.id)act=clips[0]?.id||null;render();pick()}else{act=c.id;render();pick()}};
  $('list').appendChild(d)});
 $('desc').textContent=descText();$('frames').textContent=o.reduce((a,c)=>a+nFrames(c),0)+' frames';
 $('typeWrap').classList.toggle('hid',$('tpl').value!=='custom');
 const ok=clips.length&&!busy;$('buildBtn').disabled=!ok;$('buildBtn').textContent=busy?'Building\u2026':clips.length?`Build module (${clips.length} clip${clips.length>1?'s':''})`:'Add a video first';
 $('play').disabled=busy||(!premade&&!clips.some(k=>k.id===act));
 $('phone').style.aspectRatio=W()+'/'+H();$('phone').style.background='#000';$('dim').textContent=`${W()}\u00d7${H()} \u00b7 ${fps()} FPS`;
 $('pv').style.objectFit='scale-down';$('pv').style.background='#000';
 $('qWrap').classList.toggle('hid',$('fmt').value!=='jpg');
 applyMode()}
function pick(){if(busy)return;const c=clips.find(k=>k.id===act);$('ed').classList.toggle('hid',!c);$('play').disabled=!c;setPlay(0);
 const v=$('pv');v.pause();v.playbackRate=1;v.style.opacity='';
 if(!c){v.removeAttribute('src');v.dataset.id='';return}
 $('edName').textContent=c.name;$('role').value=c.role;$('start').value=c.start;$('len').value=c.len;$('count').value=c.count;$('pause').value=c.pause;$('ptype').value=c.ptype;$('pad').checked=c.pad;$('count').disabled=c.role==='loop';
 if(v.dataset.id!==c.id){v.src=c.url;v.dataset.id=c.id}v.currentTime=c.start}
function edit(k,fn){const c=clips.find(x=>x.id===act);if(!c)return;fn(c);render();return c}
$('role').onchange=e=>{edit('role',c=>{if(e.target.value==='loop')clips.forEach(o=>{if(o.id!==c.id&&o.role==='loop')o.role=clips.some(z=>z.role==='intro'&&z.id!==o.id)?'video':'intro'});c.role=e.target.value});pick()};
$('start').oninput=e=>{const c=edit(0,c=>c.start=Math.max(0,+e.target.value||0));if(c&&!busy)$('pv').currentTime=c.start};
$('len').oninput=e=>edit(0,c=>c.len=Math.max(1,Math.min(30,+e.target.value||6)));
$('count').oninput=e=>edit(0,c=>c.count=Math.max(1,Math.min(10,+e.target.value||1)));
$('pause').oninput=e=>edit(0,c=>c.pause=Math.max(0,Math.min(120,+e.target.value||0)));
$('ptype').onchange=e=>edit(0,c=>c.ptype=e.target.value==='c'?'c':'p');
$('pad').onchange=e=>edit(0,c=>c.pad=e.target.checked);
['tpl','fps','w','h','scale','fmt','q','split','introLen'].forEach(i=>$(i).addEventListener('input',render));
$('preset').onchange=e=>{const[a,b]=e.target.value.split('x');$('w').value=a;$('h').value=b;render();save()};
$('play').onclick=()=>{if(busy)return;if(premade)return playPremade();const v=$('pv'),c=clips.find(k=>k.id===act);if(!c)return;if(!v.paused){v.pause();setPlay(0);return}v.playbackRate=1;v.currentTime=c.start;const pr=v.play();if(pr&&pr.then)pr.then(()=>setPlay(1)).catch(()=>setPlay(0));else setPlay(1)};
$('pv').ontimeupdate=()=>{if(busy)return;const c=clips.find(k=>k.id===act);if(c&&!$('pv').paused&&$('pv').currentTime>=c.start+c.len-.05)$('pv').currentTime=c.start};
$('pv').onended=()=>{if(!busy)setPlay(0)};
function addFiles(fl){if(busy)return;if(premade||loadingPremade){alert('Remove the premade ZIP first.');return}for(const f of fl){if(!f.type.startsWith('video/')&&!/\.(mp4|mkv|mov|webm|m4v|avi|3gp|ts|flv)$/i.test(f.name)){alert(f.name+' is not a video');continue}
 if(clips.length+pending>=3){alert('Maximum 3 clips.');break}
 pending++;const u=URL.createObjectURL(f),v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='metadata';
 let settled=false;const cleanup=()=>{v.onloadedmetadata=v.onerror=null;v.removeAttribute('src');v.load()};
 v.onloadedmetadata=()=>{if(settled)return;settled=true;pending--;const dur=Number.isFinite(v.duration)?v.duration:0;cleanup();
  if(busy||premade||loadingPremade||clips.length>=3){URL.revokeObjectURL(u);return}
  const id=Math.random().toString(36).slice(2);const role=!clips.some(c=>c.role==='loop')?'loop':!clips.some(c=>c.role==='intro')?'intro':'video';
  clips.push({id,name:f.name,file:f,url:u,dur,role,start:0,len:Math.max(1,Math.min(30,Math.round(dur)||6)),count:1,pause:0,ptype:'p',pad:false});act=id;render();pick()};
 v.onerror=()=>{if(settled)return;settled=true;pending--;cleanup();URL.revokeObjectURL(u);alert('Your browser cannot decode '+f.name+'. Try an MP4 (H.264) or WebM file.')};
 v.src=u;v.load()}}
$('file').onchange=e=>{const fl=[...e.target.files];e.target.value='';if(fl.length)addFiles(fl)};
const dz=$('drop');dz.ondragover=e=>{e.preventDefault();dz.classList.add('o')};dz.ondragleave=()=>dz.classList.remove('o');dz.ondrop=e=>{e.preventDefault();dz.classList.remove('o');handle(e.dataTransfer.files)};
const seek=(v,t)=>new Promise(r=>{
 const done=()=>{if(v.readyState>=2)return r();let tm2;const ok=()=>{clearTimeout(tm2);v.removeEventListener('canplay',ok);v.removeEventListener('loadeddata',ok);r()};v.addEventListener('canplay',ok);v.addEventListener('loadeddata',ok);tm2=setTimeout(ok,1000)};
 if(Math.abs(v.currentTime-t)<.001)return done();
 let tm;const f=()=>{clearTimeout(tm);v.removeEventListener('seeked',f);done()};
 v.addEventListener('seeked',f);v.currentTime=t;tm=setTimeout(f,2000)});
const prog=(p,s)=>{$('pb').style.width=p+'%';$('stage').textContent=s};
function customize(p,media,dark){const dk=dark?'true':'false';return `#!/system/bin/sh
SKIPUNZIP=0

MOD_TITLE=${sq(p.name)}
MOD_VER=${sq(p.version)}
MOD_AUTH=${sq(p.author)}
TARGET_MEDIA=${sq(media)}

ui_print "**********************************************"
ui_print "  $MOD_TITLE"
ui_print "  Version : $MOD_VER"
ui_print "  Author  : $MOD_AUTH"
ui_print "  Builder : Boot Animation Studio (@mgxarnab)"
ui_print "**********************************************"

if [ ! -f "$MODPATH/$TARGET_MEDIA/bootanimation.zip" ]; then
  abort "! bootanimation.zip missing from module package."
fi

ui_print "- Installing to /$TARGET_MEDIA/bootanimation.zip"
if [ "${dk}" = "true" ] && [ -f "$MODPATH/$TARGET_MEDIA/bootanimation-dark.zip" ]; then
  ui_print "- Installing dark theme bootanimation-dark.zip"
fi

set_perm_recursive "$MODPATH" 0 0 0755 0644
ui_print "- Done! Reboot to enjoy your new boot animation."
`}
const UPD=`#!/sbin/sh
umask 022
ui_print() { echo "$1"; }

OUTFD=$2
ZIPFILE=$3

mount /data 2>/dev/null
[ -f /data/adb/magisk/util_functions.sh ] || {
  ui_print "! Please install this module in KernelSU, KernelSU Next, APatch, or Magisk."
  exit 1
}

. /data/adb/magisk/util_functions.sh
install_module
exit 0
`;
let cancel=false;
$('cancel').onclick=()=>{cancel=true};

/* ---- Parallel OffscreenCanvas Worker Pool + Single-Decoder Sequential Extractor ---- */
function createEncoderPool(w,h,jpg,q,sm){
 const mime=jpg?'image/jpeg':'image/png',qual=jpg?1-(q-2)*.07:undefined;
 const isMob=navigator.maxTouchPoints>0&&innerWidth<1024,lowMem=(navigator.deviceMemory||8)<=4;
 const capW=(isMob||lowMem)?2:4;
 const maxW=Math.min(Math.max(1,(navigator.hardwareConcurrency||4)-1),capW);
 const canWorker=typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap!=='undefined';
 let stageCv=document.createElement('canvas');stageCv.width=w;stageCv.height=h;
 let stageCx=stageCv.getContext('2d',{alpha:false});
 let workers=[],wUrl=null,idle=[],queue=[],active=0,closed=false,nextJobId=1;
 const inflight=new Map(),waiters=[];
 const wake=()=>{while(waiters.length)waiters.shift()()};
 const drawFit=(cx,src,vw,vh)=>{cx.fillStyle='#000';cx.fillRect(0,0,w,h);let dw=w,dh=h;
  if(sm!=='stretch'){const s=sm==='crop'?Math.max(w/vw,h/vh):Math.min(w/vw,h/vh);dw=vw*s;dh=vh*s}
  cx.drawImage(src,(w-dw)/2,(h-dh)/2,dw,dh)};
 if(canWorker){try{
  const code=`const T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=d=>{let c=-1;for(let i=0;i<d.length;i++)c=T[(c^d[i])&255]^(c>>>8);return(c^-1)>>>0};
let cv,cx,M,Q;
self.onmessage=async e=>{const m=e.data;if(m.init){M=m.mime;Q=m.qual;cv=new OffscreenCanvas(m.w,m.h);cx=cv.getContext('2d',{alpha:false});return}
const{id,bmp}=m;try{cx.drawImage(bmp,0,0);bmp.close();
const blob=await cv.convertToBlob({type:M,quality:Q}),buf=await blob.arrayBuffer(),u8=new Uint8Array(buf);
self.postMessage({id,buf,crc:crc(u8)},[buf])}catch(er){try{bmp.close()}catch{}self.postMessage({id,err:er&&er.message?er.message:String(er)})}};`;
  wUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  for(let i=0;i<maxW;i++){const wk=new Worker(wUrl);wk.postMessage({init:true,w,h,mime,qual});workers.push(wk);idle.push(wk)}
 }catch{workers.forEach(wk=>wk.terminate());workers=[];idle=[];if(wUrl){URL.revokeObjectURL(wUrl);wUrl=null}}}
 const pump=()=>{while(!closed&&idle.length&&queue.length){const wk=idle.pop(),job=queue.shift();active++;inflight.set(job.id,{wk,resolve:job.resolve,reject:job.reject});wk.postMessage({id:job.id,bmp:job.bmp},[job.bmp])}};
 workers.forEach(wk=>{
  wk.onmessage=e=>{const{id,buf,crc:c,err}=e.data,en=inflight.get(id);if(!en)return;inflight.delete(id);active--;if(!closed)idle.push(wk);
   err?en.reject(new Error(err)):en.resolve({data:new Uint8Array(buf),crc:c});pump();wake()};
  wk.onerror=e=>{for(const[id,en]of inflight){if(en.wk===wk){inflight.delete(id);active--;en.reject(new Error(e.message||'Worker encode failed'))}}wake()}});
 const maxInFlight=workers.length?workers.length+2:1;
 const capture=async v=>{if(closed)throw new Error('Build cancelled.');
  drawFit(stageCx,v,v.videoWidth,v.videoHeight);
  if(workers.length){try{
   const bmp=await createImageBitmap(stageCv);
   if(closed){bmp.close();throw new Error('Build cancelled.')}
   const job=new Promise((resolve,reject)=>{queue.push({id:nextJobId++,bmp,resolve,reject});pump()});
   return{job};
  }catch(err){if(closed)throw err;if(!active&&!queue.length){workers.forEach(wk=>wk.terminate());workers.length=0;idle.length=0}}}
  const blob=await new Promise((r,j)=>stageCv.toBlob(b=>b?r(b):j(new Error('Canvas encode failed')),mime,qual));
  const data=new Uint8Array(await blob.arrayBuffer());return{job:Promise.resolve({data,crc:crc(data)})}};
 const pendingCount=()=>active+queue.length;
 const waitSlot=()=>pendingCount()<maxInFlight?Promise.resolve():new Promise(r=>waiters.push(r));
 const destroy=()=>{closed=true;queue.forEach(j=>{try{j.bmp.close()}catch{}j.reject(new Error('Build cancelled.'))});queue.length=0;
  for(const en of inflight.values())en.reject(new Error('Build cancelled.'));inflight.clear();
  workers.forEach(wk=>wk.terminate());workers.length=0;idle.length=0;
  if(wUrl){URL.revokeObjectURL(wUrl);wUrl=null}if(stageCv){stageCv.width=stageCv.height=0;stageCv=stageCx=null}wake()};
 return{capture,pendingCount,maxInFlight,waitSlot,destroy,workersCount:workers.length}}

async function prepareVideo(v,c){
 const errMsg=()=>{const e=v.error,codes=['','ABORTED','NETWORK','DECODE','SRC_NOT_SUPPORTED'];
  return `Cannot decode ${c.name}${e?` (${codes[e.code]||e.code}${e.message?': '+e.message:''})`:''}`};
 const loadSrc=async src=>{
  v.pause();v.muted=true;v.playsInline=true;v.preload='auto';
  await new Promise((r,j)=>{
   let done=false;
   const fin=(ok,err)=>{if(done)return;done=true;clearTimeout(tm);v.removeEventListener('loadeddata',onOk);v.removeEventListener('canplay',onOk);v.removeEventListener('error',onErr);ok?r():j(err)};
   const onOk=()=>fin(true);
   const onErr=()=>fin(false,new Error(errMsg()));
   const tm=setTimeout(()=>v.readyState>=2?fin(true):fin(false,new Error(`Timed out loading ${c.name}`)),15000);
   v.addEventListener('loadeddata',onOk);v.addEventListener('canplay',onOk);v.addEventListener('error',onErr);
   v.src=src;v.load();
  });
 };
 if(v.dataset.id===c.id&&v.src&&v.readyState>=2&&!v.error)return;
 v.dataset.id=c.id;
 try{await loadSrc(c.url)}
 catch(firstErr){
  if(c.file){
   const fresh=URL.createObjectURL(c.file);
   try{await loadSrc(fresh);URL.revokeObjectURL(c.url);c.url=fresh;return}
   catch{URL.revokeObjectURL(fresh)}
  }
  throw firstErr;
 }
}

async function extractClipFrames(v,c,f,jpg,pool,onDone){
 const n=nFrames(c),dur=Number.isFinite(v.duration)?v.duration:0,maxT=dur>0?Math.max(0,dur-.04):Infinity;
 const ts=new Float64Array(n);let lastUnique=0;
 for(let i=0;i<n;i++){const t=Math.min(c.start+i/f,maxT);ts[i]=t;if(i===0||t>ts[i-1]+1e-6)lastUnique=i}
 const out=new Array(n),jobs=[],step=1/f;
 const dispatch=async indices=>{if(cancel)throw new Error('Build cancelled.');
  const {job}=await pool.capture(v);
  const p=job.then(res=>{for(const idx of indices)out[idx]=res;onDone(indices.length)});
  jobs.push(p);if(pool.pendingCount()>=pool.maxInFlight)await pool.waitSlot()};
 try{
  await seek(v,ts[0]);if(cancel)throw new Error('Build cancelled.');await dispatch([0]);
  const missed=[];let nextIdx=1,pauseHits=0;
  const canRVFC=typeof v.requestVideoFrameCallback==='function'&&lastUnique>2&&!document.hidden;
  if(canRVFC){try{
   let rate=jpg?(f<=30?2:1):1;v.playbackRate=rate;await v.play();
   await new Promise((resolve,reject)=>{
    let finished=false,rvfcId=0,watch=0;
    const stop=err=>{if(finished)return;finished=true;clearTimeout(watch);
     if(rvfcId&&v.cancelVideoFrameCallback){try{v.cancelVideoFrameCallback(rvfcId)}catch{}}
     v.removeEventListener('ended',onEnd);v.pause();err?reject(err):resolve()};
    const onEnd=()=>{while(nextIdx<=lastUnique)missed.push(nextIdx++);stop()};
    v.addEventListener('ended',onEnd);
    const bump=()=>{clearTimeout(watch);watch=setTimeout(()=>{while(nextIdx<=lastUnique)missed.push(nextIdx++);stop()},1800)};
    bump();
    const onFrame=async(_now,meta)=>{rvfcId=0;if(finished)return;if(cancel)return stop(new Error('Build cancelled.'));bump();
     const mt=meta.mediaTime;
     if(nextIdx<=lastUnique&&mt>ts[nextIdx]+step*1.15){
      if(rate>.5){rate=rate>1?1:.5;v.playbackRate=rate}
      while(nextIdx<=lastUnique&&mt>ts[nextIdx]+step*1.15)missed.push(nextIdx++)}
     if(nextIdx<=lastUnique&&mt>=ts[nextIdx]-step*.45){
      const batch=[];while(nextIdx<=lastUnique&&ts[nextIdx]<=mt+step*.55)batch.push(nextIdx++);
      if(batch.length){
       const needPause=pool.pendingCount()>=pool.maxInFlight-1&&!v.paused;
       if(needPause){v.pause();clearTimeout(watch);if(++pauseHits>=2&&rate>.5){rate=rate>1?1:.5;v.playbackRate=rate}}
       try{
        const {job}=await pool.capture(v);
        const p=job.then(res=>{for(const idx of batch)out[idx]=res;onDone(batch.length)});
        jobs.push(p);
       }catch(err){return stop(err)}
       if(finished)return;
       if(needPause){await pool.waitSlot();if(finished)return;if(cancel)return stop(new Error('Build cancelled.'));
        if(nextIdx<=lastUnique&&!v.ended){bump();try{await v.play()}catch{while(nextIdx<=lastUnique)missed.push(nextIdx++);return stop()}}}}}
     if(nextIdx>lastUnique||v.ended)return stop();
     if(document.hidden){while(nextIdx<=lastUnique)missed.push(nextIdx++);return stop()}
     rvfcId=v.requestVideoFrameCallback(onFrame)};
    rvfcId=v.requestVideoFrameCallback(onFrame)});
  }catch(err){if(cancel)throw err;while(nextIdx<=lastUnique)missed.push(nextIdx++)}}
  else{while(nextIdx<=lastUnique)missed.push(nextIdx++)}
  v.playbackRate=1;
  for(const idx of missed){if(cancel)throw new Error('Build cancelled.');await seek(v,ts[idx]);await dispatch([idx])}
  await Promise.all(jobs);if(cancel)throw new Error('Build cancelled.');
  const tail=n-1-lastUnique;
  if(tail>0){const lastRes=out[lastUnique];for(let i=lastUnique+1;i<n;i++)out[i]=lastRes;onDone(tail)}
  return out;
 }catch(err){v.playbackRate=1;jobs.forEach(p=>p.catch(()=>{}));throw err}}

async function build(){
 if(premade)return buildPremade();if(busy||!clips.length)return;stopPremade();
 const v=$('pv');v.pause();setPlay(0);v.style.opacity='.001';
 busy=true;cancel=false;document.body.classList.add('is-building');$('cancel').classList.remove('hid');$('log').innerHTML='';$('res').classList.add('hid');render();
 let pool=null;
 try{
  const w=W(),h=H(),f=fps(),jpg=$('fmt').value==='jpg',ext=jpg?'jpg':'png',q=Math.max(2,Math.min(8,+$('q').value||3)),sm=$('scale').value;
  pool=createEncoderPool(w,h,jpg,q,sm);
  const parts=ordered(),total=parts.reduce((a,c)=>a+nFrames(c),0);let done=0,lastUi=0;const desc=descText(),bf=[{name:'desc.txt',data:txt(desc)}],t0=performance.now();
  log(`Rendering ${total} frames at ${w}\u00d7${h} @ ${f} FPS (.${ext})${pool.workersCount?` \u00b7 ${pool.workersCount} workers`:''}`);
  const onDone=inc=>{done+=inc;const now=performance.now();if(done===total||now-lastUi>60){lastUi=now;prog(5+done/total*80,`Rendering frames ${done}/${total}`)}};
  for(const c of parts){
   await prepareVideo(v,c);
   if(!v.videoWidth||!v.videoHeight)throw new Error(c.name+': no decodable video track.');
   if(Number.isFinite(v.duration)&&c.start>=v.duration)throw new Error(`${c.name}: start offset exceeds video length`);
   const frames=await extractClipFrames(v,c,f,jpg,pool,onDone);
   for(let i=0;i<frames.length;i++)bf.push({name:`${c.part}/${String(i).padStart(5,'0')}.${ext}`,data:frames[i].data,crc:frames[i].crc});
   log(`Rendered ${c.part} (${c.role}): ${frames.length} frames from ${c.name}`,'k');
  }
  pool.destroy();pool=null;
  prog(88,'Packing bootanimation.zip (ZIP_STORED)\u2026');
  const ba=new Uint8Array(await zip(bf).arrayBuffer());bf.length=0;
  await finish(ba,{total,f,desc,t0});
 }catch(e){if(pool)pool.destroy();log(e.message||String(e),'e');prog(0,'Failed')}
 v.pause();v.playbackRate=1;v.style.opacity='';if(v.error)v.dataset.id='';
 busy=false;document.body.classList.remove('is-building');$('cancel').classList.add('hid');render();pick()}
$('buildBtn').onclick=()=>{if(innerWidth<820)tab('preview');build()};

/* ---- Theme, cutout, preferences, shortcuts ---- */
const root=document.documentElement,PREF='bas_prefs_v1',PIDS=['tpl','fps','w','h','scale','fmt','q','media','dark','oname','pid','pauth','pname','pver','pcode','pdesc','cut','introLen','split'];
function save(){try{const p={theme:$('theme').value,accent:root.dataset.accent};PIDS.forEach(i=>p[i]=$(i).type==='checkbox'?$(i).checked:$(i).value);localStorage.setItem(PREF,JSON.stringify(p))}catch{}}
function load(){try{const p=JSON.parse(localStorage.getItem(PREF)||'{}');if(!p||typeof p!=='object')return;
 if(ALLOWED_THEMES.has(p.theme))$('theme').value=p.theme;
 if(ALLOWED_ACCENTS.has(p.accent)){root.dataset.accent=p.accent;$('accent').value=p.accent}
 PIDS.forEach(i=>{if(!Object.prototype.hasOwnProperty.call(p,i)||p[i]===undefined)return;
  const el=$(i);if(el.type==='checkbox')el.checked=!!p[i];
  else if(el.tagName==='SELECT'){if([...el.options].some(o=>o.value===String(p[i])))el.value=String(p[i])}
  else el.value=String(p[i])});
 const pr=$('w').value+'x'+$('h').value;if([...$('preset').options].some(o=>o.value===pr))$('preset').value=pr}catch{}}
function cutout(){$('cutEl').dataset.c=$('cut').value}
const mq=matchMedia('(prefers-color-scheme: light)');
function applyTheme(){const v=$('theme').value;root.dataset.theme=v==='auto'?(mq.matches?'light':'dark'):v;
 $('tc').content=getComputedStyle(root).getPropertyValue('--bg').trim()||'#141218'}
$('theme').onchange=()=>{applyTheme();save()};mq.addEventListener('change',applyTheme);
$('accent').onchange=e=>{if(ALLOWED_ACCENTS.has(e.target.value)){root.dataset.accent=e.target.value;applyTheme();save()}};
$('cut').onchange=()=>{cutout();save()};
document.addEventListener('input',save);
document.addEventListener('change',save);
document.addEventListener('keydown',e=>{if(!$('creditsView').classList.contains('hid'))return;
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();build()}
 else if(e.code==='Space'&&!/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName)&&!$('play').disabled){e.preventDefault();$('play').click()}});
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});
async function finish(ba,{total,f,desc,t0}){
  const media=$('media').value,dark=$('dark').checked;
  if(!ALLOWED_MEDIA.has(media))throw new Error('Invalid target partition.');
  const p={id:cp($('pid').value)||'custom_bootanim',name:cp($('pname').value)||'Custom Boot Animation',version:cp($('pver').value)||'v1.0',code:cp($('pcode').value)||'1',author:cp($('pauth').value)||'Custom',desc:cp($('pdesc').value)};
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(p.id)||p.id.includes('..'))throw new Error("Module ID must start with a letter/number and only contain letters, numbers, '.', '_', '-' (no '..').");
  if(!/^\d{1,10}$/.test(p.code)||+p.code<1||+p.code>2147483647)throw new Error('Version code must be a valid positive integer.');
  const baCrc=crc(ba);
  if(donor&&(donor.customize||donor.uninstall))log(`Using donor script(s) from ${donor.name}`);
  const mf=[{name:'module.prop',data:txt(donor?mergeProps(p,donor.lines):`id=${p.id}\nname=${p.name}\nversion=${p.version}\nversionCode=${p.code}\nauthor=${p.author}\ndescription=${p.desc}\n`)},
   {name:'customize.sh',data:txt(donor&&donor.customize?donorSh(donor.customize):customize(p,media,dark)),mode:0o755},{name:'uninstall.sh',data:txt(donor&&donor.uninstall?donor.uninstall.replace(/\r\n?/g,'\n').trimEnd()+'\n':'#!/system/bin/sh\n# Clean uninstall hook\n'),mode:0o755},
   {name:'META-INF/com/google/android/update-binary',data:txt(UPD),mode:0o755},{name:'META-INF/com/google/android/updater-script',data:txt('#MAGISK\n')},
   {name:media+'/bootanimation.zip',data:ba,crc:baCrc}];
  if(dark)mf.push({name:media+'/bootanimation-dark.zip',data:ba,crc:baCrc});
  prog(95,'Packaging module\u2026');
  let on=($('oname').value.trim().replace(/[<>:"/\\|?*\x00-\x1f\x7f]+/g,'_').replace(/^\.+/, '')||'Custom_BootAnimation_KSU.zip');if(!/\.zip$/i.test(on))on+='.zip';
  const mod=zip(mf);let sha='n/a';try{if(mod.size<=268435456)sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await mod.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('')}catch{}
  if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(mod);$('dl').href=url;$('dl').download=on;
  $('resTxt').textContent=`File    : ${on}\nSize    : ${fmtSize(mod.size)}\nFrames  : ${total} (${(total/f).toFixed(1)}s @ ${f} FPS)\nTarget  : ${media}\nSHA-256 : ${sha}\n\n${desc}`;
  $('res').classList.remove('hid');prog(100,`Done in ${((performance.now()-t0)/1000).toFixed(1)}s`);log('Module ready \u2014 click Download.','k');
}

function mergeProps(p,lines){const L=[...lines],pos=Object.create(null);L.forEach((l,i)=>{const m=l.match(/^\s*([A-Za-z0-9_.-]+)\s*=/);if(m)pos[m[1]]=i});
 for(const[k,v]of[['id',p.id],['name',p.name],['version',p.version],['versionCode',p.code],['author',p.author],['description',p.desc]]){const ln=k+'='+v;k in pos?L[pos[k]]=ln:L.push(ln)}
 return L.join('\n').replace(/\s+$/,'')+'\n'}
function donorSh(s){s=s.replace(/\r\n?/g,'\n').trimEnd()+'\n';return /@mgxarnab/i.test(s)?s:s+'\nui_print "- Packaged with Boot Animation Studio (@mgxarnab)"\n'}
const RISKY_SH=/(?:rm\s+-[^\n]*r[^\n]*\s+\/(?:\s|$|\*)|\/dev\/block\/|\bdd\s+if=|\b(?:curl|wget|nc|netcat)\s|\beval\s|\bbase64\s+-d|\bsetenforce\s+0|\bchmod\s+(?:-R\s+)?777\s+\/)/i;

/* ---- ZIP reader (central directory, bounded deflate stream, duplicate & bounds checks) ---- */
async function readBounded(stream,limit){
 const rd=stream.getReader(),chunks=[];let total=0;
 try{while(true){const{value,done}=await rd.read();if(done)break;
  total+=value.byteLength;
  if(total>limit){try{await rd.cancel()}catch{}throw new Error('ZIP entry exceeds safety size limit (possible decompression bomb).')}
  chunks.push(value)}
 }finally{try{rd.releaseLock()}catch{}}
 const out=new Uint8Array(total);let off=0;for(const c of chunks){out.set(c,off);off+=c.byteLength}return out}
async function openZip(file){
 if(file.size<22)throw new Error('Not a valid ZIP archive.');
 const tail=new DataView(await file.slice(Math.max(0,file.size-65557)).arrayBuffer());let i=tail.byteLength-22;
 while(i>=0&&(tail.getUint32(i,true)!==0x06054b50||tail.getUint16(i+20,true)!==tail.byteLength-22-i))i--;if(i<0)throw new Error('Not a valid ZIP archive.');
 const n=tail.getUint16(i+10,true),cs=tail.getUint32(i+12,true),co=tail.getUint32(i+16,true);
 if(n===0xffff||co===0xffffffff||cs===0xffffffff)throw new Error('ZIP64 archives are not supported.');
 if(n>50000||co+cs>file.size)throw new Error('Corrupted ZIP directory.');
 const cd=new DataView(await file.slice(co,co+cs).arrayBuffer()),dec=new TextDecoder(),ents=[],map=new Map();let p=0;
 for(let k=0;k<n;k++){if(p+46>cd.byteLength||cd.getUint32(p,true)!==0x02014b50)throw new Error('Corrupted ZIP directory.');
  const nl=cd.getUint16(p+28,true),el=cd.getUint16(p+30,true),cl=cd.getUint16(p+32,true);
  if(p+46+nl+el+cl>cd.byteLength)throw new Error('Corrupted ZIP directory.');
  const name=dec.decode(new Uint8Array(cd.buffer,p+46,nl)).replace(/\\/g,'/');
  const ent={name,m:cd.getUint16(p+10,true),csz:cd.getUint32(p+20,true),usz:cd.getUint32(p+24,true),lo:cd.getUint32(p+42,true),dir:name.endsWith('/')};
  if(!ent.dir&&map.has(name))throw new Error('ZIP contains duplicate entry: '+name);
  ents.push(ent);map.set(name,ent);p+=46+nl+el+cl}
 const read=async(e,maxBytes=MAX_FRAME_BYTES)=>{
  if(e.lo+30>file.size)throw new Error('Corrupted ZIP entry header.');
  const lh=new DataView(await file.slice(e.lo,e.lo+30).arrayBuffer());
  if(lh.getUint32(0,true)!==0x04034b50)throw new Error('Invalid ZIP entry header.');
  const st=e.lo+30+lh.getUint16(26,true)+lh.getUint16(28,true);
  if(st+e.csz>file.size)throw new Error('Corrupted ZIP entry bounds.');
  const limit=Math.min(maxBytes,e.m===0?e.csz:Math.max(e.usz,0)+65536);
  const raw=file.slice(st,st+e.csz);
  if(e.m===0){if(e.csz>limit)throw new Error('ZIP entry exceeds safety size limit.');return new Uint8Array(await raw.arrayBuffer())}
  if(e.m!==8||!window.DecompressionStream)throw new Error('Unsupported ZIP compression (needs a modern browser).');
  return readBounded(raw.stream().pipeThrough(new DecompressionStream('deflate-raw')),limit)};
 return{ents,map,read}}

/* ---- Premade bootanimation.zip ---- */
async function inspectPremade(z,file){
 if(file.size>MAX_ZIP_BYTES)throw new Error('ZIP exceeds the 1.5 GB safety limit.');
 if(z.ents.length>12000)throw new Error('ZIP has too many entries.');
 if(z.ents.reduce((a,e)=>a+e.usz,0)>MAX_ZIP_BYTES)throw new Error('ZIP exceeds the 1.5 GB safety limit.');
 if(z.ents.some(e=>!safe(e.name)))throw new Error('Unsafe path inside ZIP.');
 const de=z.map.get('desc.txt');if(!de||de.dir||de.usz>262144)throw new Error('Not a valid bootanimation.zip: missing root desc.txt.');
 const raw=new TextDecoder().decode(await z.read(de,262144));
 if(raw.includes('\0'))throw new Error('Invalid desc.txt content.');
 const lines=raw.replace(/\r\n?/g,'\n').split('\n').map(s=>s.trim()).filter(Boolean),hd=(lines[0]||'').split(/\s+/);
 if(hd.length<3||!hd.slice(0,3).every(x=>/^\d+$/.test(x)))throw new Error('Invalid desc.txt header.');
 const w=+hd[0],h=+hd[1],fpsVal=+hd[2];
 if(w<1||w>8192||h<1||h>8192||fpsVal<1||fpsVal>120)throw new Error('desc.txt dimensions or FPS are out of valid range.');
 const parts=[];for(const l of lines.slice(1)){const t=l.split(/\s+/);if(t.length>=4&&/^[pcf]$/.test(t[0])&&safe(t[3])&&!t[3].endsWith('/'))parts.push({type:t[0],count:Math.max(0,Math.min(1000,+t[1]||0)),pause:Math.max(0,Math.min(600,+t[2]||0)),path:t[3]})}
 if(!parts.length)throw new Error('desc.txt defines no animation parts.');
 parts.forEach(p=>p.frames=z.ents.filter(e=>!e.dir&&e.name.startsWith(p.path+'/')&&!e.name.slice(p.path.length+1).includes('/')&&/\.(png|jpe?g|webp)$/i.test(e.name)).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0));
 const total=parts.reduce((a,p)=>a+p.frames.length,0);if(!total)throw new Error('No image frames found in the part folders.');
 return{z,file,name:file.name,w,h,fps:fpsVal,parts,total,desc:lines.join('\n'),fix:!z.ents.every(e=>e.dir||e.m===0)||raw.includes('\r')||!raw.endsWith('\n'),size:file.size}}
async function loadPremade(file,z){
 if(busy||loadingPremade)return;
 if(clips.length||pending){alert('Remove video before uploading boot animation zip.');return}
 loadingPremade=true;
 try{z=z||await openZip(file);const P=await inspectPremade(z,file);
  if(busy)return;
  if(clips.length||pending){alert('Remove video before uploading boot animation zip.');return}
  clearPremade();premade=P;pick();render();
  $('premInfo').textContent=`${P.name} \u00b7 ${P.w}\u00d7${P.h} @ ${P.fps} FPS \u00b7 ${P.total} frames \u00b7 ${fmtSize(P.size)}${P.fix?' \u00b7 will be repacked as ZIP_STORED':' \u00b7 already ZIP_STORED'}`;
  const f0=P.parts.find(p=>p.frames.length);$('pi').src=await frameUrl(P,f0,0)}catch(e){alert(e.message)}finally{loadingPremade=false}}
function clearPremade(){if(busy)return;stopPremade();if(premade)premade.z.ents.forEach(e=>{if(e.u){URL.revokeObjectURL(e.u);e.u=null}});premade=null;$('pi').removeAttribute('src');pick();render();$('play').disabled=!clips.length}
$('premClear').onclick=clearPremade;
let pplay=0;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function frameUrl(P,part,i){const e=part.frames[i];if(!e.u)e.u=URL.createObjectURL(new Blob([await P.z.read(e,MAX_FRAME_BYTES)],{type:/\.png$/i.test(e.name)?'image/png':/\.jpe?g$/i.test(e.name)?'image/jpeg':'image/webp'}));return e.u}
function stopPremade(){pplay=0;setPlay(0)}
async function playPremade(){if(pplay)return stopPremade();const my=pplay=Date.now();setPlay(1);const P=premade;if(!P)return stopPremade();
 const playFps=Math.max(1,Math.min(P.fps,30));
 try{for(const part of P.parts){if(!part.frames.length)continue;for(let r=0;part.count===0||r<part.count;r++){for(let i=0;i<part.frames.length;i++){if(pplay!==my)return;const u=await frameUrl(P,part,i);if(pplay!==my)return;$('pi').src=u;await sleep(1000/playFps)}
  for(let k=0;k<part.pause;k++){if(pplay!==my)return;await sleep(1000/Math.max(1,P.fps))}}}}catch{}
 if(pplay===my)stopPremade()}
function applyMode(){const P=premade;
 ['clipsCard','canvasCard'].forEach(i=>$(i).classList.toggle('hid',!!P));document.querySelectorAll('.tw').forEach(e=>e.classList.toggle('hid',!!P));
 $('premCard').classList.toggle('hid',!P);$('pv').classList.toggle('hid',!!P);$('pi').classList.toggle('hid',!P);
 $('donorNote').textContent='Template: '+(donor?donor.name+' (donor module)':'built-in KernelSU / Magisk');
 if(!P)return;$('ed').classList.add('hid');$('desc').textContent=P.desc+'\n';$('frames').textContent=P.total+' frames';
 $('phone').style.aspectRatio=P.w+'/'+P.h;$('phone').style.background='#000';$('dim').textContent=`${P.w}\u00d7${P.h} \u00b7 ${P.fps} FPS`;$('pi').style.objectFit='scale-down';$('pi').style.background='#000';
 $('play').disabled=busy;$('buildBtn').disabled=busy;$('buildBtn').textContent=busy?'Building\u2026':'Build premade module'}
async function buildPremade(){
 if(busy)return;stopPremade();busy=true;cancel=false;document.body.classList.add('is-building');$('log').innerHTML='';$('res').classList.add('hid');$('cancel').classList.remove('hid');render();
 try{const P=premade,t0=performance.now();let ba;
  if(P.fix){log('Repacking as ZIP_STORED with LF desc.txt\u2026','k');const ents=P.z.ents.filter(e=>!e.dir).sort((a,b)=>(b.name==='desc.txt')-(a.name==='desc.txt')),fl=[];let i=0,bytes=0;
   for(const e of ents){if(cancel)throw new Error('Build cancelled.');
    const data=e.name==='desc.txt'?txt(P.desc+'\n'):await P.z.read(e,MAX_FRAME_BYTES);
    bytes+=data.byteLength;if(bytes>MAX_ZIP_BYTES)throw new Error('Extracted ZIP exceeds 1.5 GB safety limit.');
    fl.push({name:e.name,data});prog(5+(++i/ents.length)*80,`Repacking ${i}/${ents.length}`)}
   ba=new Uint8Array(await zip(fl).arrayBuffer())}
  else{if(P.file.size>MAX_ZIP_BYTES)throw new Error('ZIP exceeds the 1.5 GB safety limit.');
   log('Premade ZIP is already ZIP_STORED \u2014 packaging as-is.','k');ba=new Uint8Array(await P.file.arrayBuffer())}
  await finish(ba,{total:P.total,f:P.fps,desc:P.desc+'\n',t0})
 }catch(e){log(e.message||String(e),'e');prog(0,'Failed')}
 busy=false;document.body.classList.remove('is-building');$('cancel').classList.add('hid');render()}

/* ---- Donor module ZIP ---- */
async function loadDonor(file,z){
 if(busy)return;
 try{z=z||await openZip(file);const mp=z.map.get('module.prop');if(!mp||mp.dir||mp.usz>1048576)throw new Error('Donor ZIP needs a root module.prop.');
  const td=new TextDecoder(),rd=async n=>{const e=z.map.get(n);if(!e||e.dir||e.usz>1048576)return null;const s=td.decode(await z.read(e,1048576));if(s.includes('\0'))throw new Error(n+' contains binary/NUL bytes.');return s};
  const mpTxt=await rd('module.prop'),cust=await rd('customize.sh'),uninst=await rd('uninstall.sh');
  if(busy)return;
  if((cust&&RISKY_SH.test(cust))||(uninst&&RISKY_SH.test(uninst))){
   if(!confirm(`Warning: "${file.name}" contains shell scripts (customize.sh/uninstall.sh) with potentially dangerous root commands. Only use donor ZIPs from trusted sources.\n\nLoad this donor ZIP anyway?`))return}
  const lines=mpTxt.replace(/\r\n?/g,'\n').split('\n'),pr=Object.create(null);lines.forEach(l=>{const m=l.match(/^\s*([A-Za-z0-9_.-]+)\s*=(.*)$/);if(m)pr[m[1]]=cp(m[2])});
  donor={name:file.name,lines:lines.filter(l=>l.trim()),customize:cust,uninstall:uninst};
  [['pid','id'],['pname','name'],['pver','version'],['pcode','versionCode'],['pauth','author'],['pdesc','description']].forEach(([i,k])=>{if(pr[k])$(i).value=pr[k]});
  render();drawEx();save()}catch(e){alert(e.message)}}

/* ---- Routing for dropped / chosen files ---- */
async function zipRoute(f){if(busy)return;try{const z=await openZip(f);
 if(z.map.has('module.prop')&&!z.map.has('desc.txt'))return loadDonor(f,z);
 if(z.map.has('desc.txt')){if(clips.length||pending){alert('Remove video before uploading boot animation zip.');return}return loadPremade(f,z)}
 alert(f.name+' is neither a bootanimation.zip (desc.txt) nor a module (module.prop).')}catch(e){alert(e.message)}}
function handle(fl){if(busy)return;const vids=[],zips=[];for(const f of fl)/\.zip$/i.test(f.name)?zips.push(f):vids.push(f);
 if(vids.length)addFiles(vids);for(const z of zips)zipRoute(z)}
$('bootIn').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)zipRoute(f)};

/* ---- Folder explorer (File System Access API, with folder-input fallback) ---- */
let ex={stack:[],node:null,dirs:[],vids:[],boots:[],donors:[]},scanId=0;
const FSA=!!window.showDirectoryPicker;$('exNote').textContent=FSA?'Browse folders on this device \u2014 nothing is uploaded.':'Your browser can\u2019t browse folders live; picking a folder loads its whole tree (use Chrome/Edge for live browsing).';
$('openDir').onclick=async()=>{if(FSA){try{const h=await showDirectoryPicker();ex={stack:[],node:{h,name:h.name}};scan()}catch{}}else $('dirIn').click()};
$('dirIn').onchange=e=>{if(!e.target.files.length)return;const root={name:'folder',dirs:new Map(),files:[]};
 for(const f of e.target.files){const ps=(f.webkitRelativePath||f.name).split('/').filter(Boolean);if(!ps.length)continue;root.name=ps[0];let n=root;ps.slice(1,-1).forEach(d=>{if(!n.dirs.has(d))n.dirs.set(d,{name:d,dirs:new Map(),files:[]});n=n.dirs.get(d)});n.files.push(f)}
 e.target.value='';ex={stack:[],node:{t:root,name:root.name}};scan()};
$('upDir').onclick=()=>{if(ex.stack.length){ex.node=ex.stack.pop();scan()}};
$('exFilter').oninput=()=>drawEx();
async function listDir(n){if(n.h){const dirs=[],files=[];for await(const[k,h]of n.h.entries()){if(k.startsWith('.'))continue;h.kind==='directory'?dirs.push({name:k,node:{h,name:k}}):files.push({name:k,get:()=>h.getFile()})}return{dirs,files}}
 return{dirs:[...n.t.dirs].map(([k,t])=>({name:k,node:{t,name:k}})),files:n.t.files.map(f=>({name:f.name,get:async()=>f}))}}
async function scan(){const my=++scanId,n=ex.node,{dirs,files}=await listDir(n),by=(a,b)=>a.name.localeCompare(b.name);
 if(my!==scanId)return;
 $('exPath').textContent=[...ex.stack.map(s=>s.name),n.name].join(' / ');$('upDir').disabled=!ex.stack.length;
 const vids=[],boots=[],donors=[],zs=[];
 for(const f of files.sort(by)){if(/\.(mp4|mkv|mov|webm|m4v|avi|3gp|ts|flv)$/i.test(f.name))vids.push(f);else if(/\.zip$/i.test(f.name))zs.push(f)}
 const capZs=zs.slice(0,80);
 for(let i=0;i<capZs.length;i+=6){if(my!==scanId)return;
  await Promise.all(capZs.slice(i,i+6).map(async f=>{try{const z=await openZip(await f.get());if(z.map.has('desc.txt')&&!z.map.has('module.prop'))boots.push(f);else if(z.map.has('module.prop')&&!z.map.has('desc.txt'))donors.push(f)}catch{}}))}
 if(my!==scanId)return;
 ex.dirs=dirs.sort(by);ex.vids=vids;ex.boots=boots.sort(by);ex.donors=donors.sort(by);drawEx()}
function row(box,name,tag,on,fn){const d=document.createElement('div');d.className='clip'+(on?' on':'');d.innerHTML='<span></span><b class="pill"></b>';d.children[0].textContent=name;d.children[1].textContent=tag;d.onclick=fn;box.appendChild(d)}
function drawEx(){const q=$('exFilter').value.trim().toLowerCase(),ok=f=>!q||f.name.toLowerCase().includes(q),sd=$('subdirs');
 sd.innerHTML='';ex.dirs.slice(0,40).forEach(d=>{const b=document.createElement('button');b.innerHTML=IC('folder');b.append(d.name);b.onclick=()=>{ex.stack.push(ex.node);ex.node=d.node;scan()};sd.appendChild(b)});
 const V=$('exVideos'),B=$('exBoot'),D=$('exDonor');[V,B,D].forEach(x=>x.innerHTML='');
 const vs=ex.vids.filter(ok),bs=ex.boots.filter(ok),ds=ex.donors.filter(ok);
 vs.length?vs.forEach(f=>row(V,f.name,'add',false,async()=>addFiles([await f.get()]))):V.innerHTML='<p class="mu">'+(ex.node?'No videos here':'Open a folder to begin')+'</p>';
 bs.length?bs.forEach(f=>row(B,f.name,'zip',premade&&premade.name===f.name,async()=>loadPremade(await f.get()))):B.innerHTML='<p class="mu">None found</p>';
 row(D,'Built-in KernelSU / Magisk template','default',!donor,()=>{if(busy)return;donor=null;render();drawEx()});
 ds.forEach(f=>row(D,f.name,'donor',donor&&donor.name===f.name,async()=>loadDonor(await f.get())))}
drawEx();

/* ---- Embedded credits + GitHub avatar loader ---- */
function repoRawBase(u){
 u=String(u||'').trim().replace(/\/+$/,'');
 if(!u||/PASTE_YOUR_GITHUB_REPO_LINK_HERE/i.test(u))return '';
 const m=u.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/(?:tree|blob)\/(.+))?$/i);
 if(m)return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]||'HEAD'}`;
 return /^https:\/\//i.test(u)?u:''}
let avLoaded=false;
function loadAvatars(){
 if(avLoaded)return;avLoaded=true;
 const base=repoRawBase(AVATAR_REPO);
 Object.entries(AVATAR_FILES).forEach(([id,file])=>{
  const img=$(id);if(!img)return;
  img.onerror=()=>{img.onerror=null;if(img.getAttribute('src')!==file)img.src=file};
  img.src=base?`${base}/${file}`:file})}
const cvEl=$('creditsView');
function showCredits(o){
 if(o){menu(false);loadAvatars();cvEl.scrollTop=0}
 cvEl.classList.toggle('hid',!o);
 document.body.classList.toggle('credits-open',o);
 if(o)$('closeCredits').focus()}
$('openCredits').onclick=()=>showCredits(true);
$('openCreditsFoot').onclick=()=>showCredits(true);
$('closeCredits').onclick=()=>showCredits(false);

/* ---- Burger menu ---- */
const mb=$('menuBtn'),mn=$('menu');
function menu(o){mn.classList.toggle('hid',!o);mb.setAttribute('aria-expanded',o);mb.innerHTML=IC(o?'close':'menu')}
mb.onclick=e=>{e.stopPropagation();menu(mn.classList.contains('hid'))};
document.addEventListener('click',e=>{if(!mn.contains(e.target)&&!mb.contains(e.target))menu(false)});
addEventListener('keydown',e=>{if(e.key!=='Escape')return;
 if(!cvEl.classList.contains('hid')){showCredits(false);return}
 if(!mn.classList.contains('hid')){menu(false);mb.focus()}});
/* ---- Responsive tabs (narrow screens) ---- */
function tab(n){document.body.dataset.tab=n;document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===n));scrollTo({top:0})}
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>tab(b.dataset.t));

/* ---- Material 3 Expressive tactile ink ripple ---- */
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('pointerdown',e=>{
 if(reduceMotion.matches||e.button>0)return;
 const el=e.target.closest('button:not(:disabled):not(.link-btn), .btn, .clip');
 if(!el)return;
 const r=el.getBoundingClientRect(),sz=Math.hypot(r.width,r.height)*2.1,s=document.createElement('span');
 s.className='m3-rip';s.style.cssText=`width:${sz}px;height:${sz}px;left:${e.clientX-r.left-sz/2}px;top:${e.clientY-r.top-sz/2}px`;
 el.appendChild(s);s.addEventListener('animationend',()=>s.remove(),{once:true});
},{passive:true});

load();applyTheme();cutout();render();
