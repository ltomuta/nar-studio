import {motionLayer,bindBrush,oriented,encodeLoop} from './motion.js';
import {readArchive} from './archive.js';
const $=id=>document.getElementById(id);
const canvas=$('photo'), ctx=canvas.getContext('2d');
let session, generation=0;
function error(e){$('status').textContent=e.message||String(e)}
function active(s){return session===s}
function stop(s){if(!s)return;s.play=false;s.playId=(s.playId||0)+1;clearTimeout(s.timer);if(s.playButton)s.playButton.textContent='Play'}
function button(label,handler,parent=$('controls')){
 const el=document.createElement('button');el.textContent=label;
 el.onclick=()=>Promise.resolve(handler()).catch(error);parent.append(el);return el;
}
function integer(value,fallback){return value!=null && value!=='' && Number.isInteger(Number(value))?Number(value):fallback}
async function xml(entries,name){
 if(!entries.has(name))return null;
 const doc=new DOMParser().parseFromString(await (await entries.get(name).blob()).text(),'application/xml');
 if(doc.querySelector('parsererror'))throw Error('Invalid '+name);
 return doc;
}
async function openFile(file){
 if(!file)return;
 const id=++generation;stop(session);session=null;
 $('editor').hidden=true;$('welcome').hidden=false;$('status').textContent='Opening '+file.name+'…';
 try{
 const entries=await readArchive(file);
 const [doc,cine,smart]=await Promise.all(['content.xml','cinemagraph.xml','smarteditsettings.xml'].map(n=>xml(entries,n)));
 let frames=Array.from((doc||cine)?.querySelectorAll('content > image')||[],n=>({name:n.textContent.trim(),label:n.getAttribute('properties')}));
 if(!frames.length)frames=Array.from(entries.keys()).filter(n=>/\.jpe?g$/i.test(n)&&!/(?:_rlv|mask)\.jpg$/i.test(n)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(name=>({name}));
 if(!frames.length || frames.some(f=>!entries.has(f.name)))throw Error('No complete image sequence found in this archive.');
 const get=tag=>cine?.querySelector(tag)?.textContent.trim();
 const focus=doc?.querySelector('application')?.textContent==='Refocus'||entries.has('SelectedFocusPositions.bin');
 const mode=focus?'Refocus':cine?'Cinemagraph':smart?'Smart capture':entries.has('richsettings.xml')?'Rich capture':'Photo';
 if(id!==generation)return;
 const s=session={entries,frames,mode,focus,cine:!!cine,cache:new Map(),request:0,index:0,buttons:[],stem:file.name.replace(/\.nar$/i,''),rotation:({PortraitUp:90,PortraitDown:-90,LandscapeLeft:0,LandscapeRight:180})[get('captureOrientation')]||0};
 const last=frames.length-1;
 s.first=Math.max(0,Math.min(last,integer(get('startFrame'),0)));
 s.last=Math.max(s.first,Math.min(last,integer(get('endFrame'),last)));
 s.bounce=get('bounceBack')?.toLowerCase()==='true';s.durations=get('frameDurationInMilliseconds')?.split(/\s+/).map(Number)||[];
 s.delay=1000/(Number(get('captureFrameRate'))||15);
 const first=smart?integer(smart.querySelector('BestFrame')?.textContent,0):cine?s.first:Math.max(0,frames.findIndex(f=>f.label==='Flash'));
 $('name').textContent=file.name;$('mode').textContent=mode;$('target').hidden=true;
 // Older installed pages can predate the motion editor. Build its panels
 // when opening a capture so the controls always belong to this session.
 const editor=$('editor');
 for(const id of ['controls','brush']){
   let panel=$(id);
   if(!panel){panel=document.createElement('div');panel.id=id;editor.append(panel)}
   panel.replaceChildren();
   panel.hidden=id==='brush';
 }
 $('entries')?.closest('details')?.remove();
 $('caption')?.remove();
 canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=null;
 canvas.classList.remove('painting');$('save').hidden=!!cine;
 $('hint').textContent=focus?'Tap a detail to focus.':smart?'Choose the moment you want to keep.':'';
 if(cine){
   const maskName=get('mask');
   const [base,mask]=await Promise.all([bitmap(s,frames[s.first].name),entries.has(maskName)?bitmap(s,maskName):null]);
   if(!active(s))return;
   s.layer=motionLayer(base,mask,s.rotation);
   setupMotion(s);
 }else if(!focus && frames.length>1){
   if(mode==='Rich capture' && frames.every(f=>['Flash','NoFlash'].includes(f.label))){
     frames.forEach((f,i)=>s.buttons.push(button(f.label==='Flash'?'Flash on':'Flash off',()=>render(s,i))));
   }else{
     const step=dir=>render(s,(s.index+dir+frames.length)%frames.length);
     button('← Previous moment',()=>step(-1));button('Next moment →',()=>step(1));
   }
 }
 await render(s,Math.min(last,Math.max(0,first)));
 if(!active(s))return;
 $('editor').hidden=false;$('welcome').hidden=true;$('status').textContent='';canvas.style.cursor=focus?'crosshair':'';
 if(cine&&!matchMedia('(prefers-reduced-motion: reduce)').matches)play(s);
 if(focus)await refocus(s,.5,.5);
 }catch(e){if(id===generation){session=null;error(e)}}
}
async function bitmap(s,name){
 if(!s.cache.has(name)){
 const p=s.entries.get(name).blob('image/jpeg').then(b=>createImageBitmap(b));
 s.cache.set(name,p);if(s.cache.size>4)s.cache.delete(s.cache.keys().next().value);
 }
 return s.cache.get(name);
}
async function render(s,index){
 const ticket=++s.request;
 const img=await bitmap(s,s.frames[index].name);
 if(!active(s)||ticket!==s.request)return;
 s.current=img;s.index=index;
 const sideways=Math.abs(s.rotation)===90;
 const width=sideways?img.height:img.width,height=sideways?img.width:img.height;
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
 draw(s);
 s.buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
}
function draw(s){
 if(!active(s)||!s.current)return;
 oriented(ctx,s.current,s.rotation);
 if(s.layer)ctx.drawImage(s.layer.still,0,0);
 if(s.editing){ctx.globalAlpha=.43;ctx.drawImage(s.layer.paint,0,0);ctx.globalAlpha=1}
}
function play(s){if(s.play)return;s.play=true;s.direction=1;s.playButton.textContent='Pause';tick(s)}
function setupMotion(s){
 s.playButton=button('Play',()=>s.play?stop(s):play(s));
 const panel=$('brush');
 const edit=button('Edit motion',()=>{
   s.editing=!s.editing;
   panel.hidden=!s.editing;canvas.classList.toggle('painting',s.editing);
   edit.textContent=s.editing?'Done editing':'Edit motion';edit.setAttribute('aria-expanded',s.editing);
   $('hint').textContent=s.editing?'Brush the photo. Green areas move.':'';
   draw(s);
 });
 edit.setAttribute('aria-expanded','false');edit.setAttribute('aria-controls','brush');
 const animate=button('Animate',()=>select(false),panel),freeze=button('Freeze',()=>select(true),panel);
 function select(f){s.freeze=f;animate.setAttribute('aria-pressed',!f);freeze.setAttribute('aria-pressed',f)}
 select(false);s.brushSize=32;
 const label=document.createElement('label');label.textContent='Brush size ';
 const size=document.createElement('input');Object.assign(size,{type:'range',min:4,max:100,value:s.brushSize});
 size.oninput=()=>s.brushSize=Number(size.value);label.append(size);panel.append(label);
 button('Restore original mask',()=>{s.layer.reset();draw(s)},panel);
 bindBrush(canvas,s,()=>draw(s));
 for(const [label,format] of [['Save GIF','gif'],['Save video','webm']]){
   button(label,async()=>{
     if(s.exporting)return;
     const resume=s.play;s.exporting=true;stop(s);
     const controls=[...document.querySelectorAll('#controls button,#brush button,#brush input')];
     controls.forEach(el=>el.disabled=true);
     const progress=p=>{if(active(s))$('status').textContent='Exporting '+format.toUpperCase()+' · '+p+'%'};
     try{progress(0);const blob=await encodeLoop(s,format,bitmap,()=>active(s),progress);
       if(blob&&active(s)){download(blob,s.stem+'.'+format);$('status').textContent=''}
     }finally{s.exporting=false;controls.forEach(el=>el.disabled=false);if(active(s)&&resume)play(s)}
   });
 }
}
async function tick(s){
 if(!active(s)||!s.play)return;
 const playId=s.playId;
 const delay=s.durations[s.index]||s.delay;
 s.timer=setTimeout(async()=>{
 if(!active(s)||!s.play)return;
 let i=s.index+s.direction;
 if(i>s.last || i<s.first){if(s.bounce){s.direction*=-1;i=s.index+s.direction}else i=s.first}
 try{await render(s,Math.max(s.first,Math.min(s.last,i)));if(s.playId===playId)tick(s)}catch(e){stop(s);error(e)}
 },Math.max(16,delay));
}
// Compare local edge energy at two scales to reduce sensitivity to JPEG noise.
function sharpness(img,x,y){
 const patch=document.createElement('canvas');patch.width=patch.height=48;
 const size=Math.min(img.width,img.height,Math.max(48,Math.min(img.width,img.height)*0.05));
 const sx=Math.max(0,Math.min(img.width-size,x*img.width-size/2));
 const sy=Math.max(0,Math.min(img.height-size,y*img.height-size/2));
 const c=patch.getContext('2d');c.drawImage(img,sx,sy,size,size,0,0,48,48);
 const data=c.getImageData(0,0,48,48).data,luma=new Float32Array(48*48);
 for(let i=0;i<luma.length;i++)luma[i]=(data[i*4]*.299+data[i*4+1]*.587+data[i*4+2]*.114);
 let score=0;
 for(let y=2;y<46;y++)for(let x=2;x<46;x++){const i=y*48+x;
 for(const d of [1,2])score+=(luma[i+d]-luma[i-d])**2+(luma[i+d*48]-luma[i-d*48])**2}
 return score;
}
canvas.onclick=async e=>{
 const s=session;if(!s?.focus)return;
 const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
 const t=$('target');t.style.left=x*100+'%';t.style.top=y*100+'%';t.hidden=false;
 await refocus(s,x,y);
};
async function refocus(s,x,y){
 const ticket=++s.request;
 try{let best=s.index,high=-1;
 for(let i=0;i<s.frames.length;i++){
 const img=await bitmap(s,s.frames[i].name);if(!active(s)||s.request!==ticket)return;
 const score=sharpness(img,x,y);if(score>high){best=i;high=score}
 }await render(s,best)
 }catch(err){if(active(s))error(err)}
};
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
$('save').href='#';$('save').onclick=async e=>{e.preventDefault();const s=session;if(!s)return;const f=s.frames[s.index];
 try{download(await s.entries.get(f.name).blob('image/jpeg'),s.stem+'.jpg')}catch(err){error(err)}};
$('choose').onclick=()=>$('file').click();$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''};
window.ondragover=e=>e.preventDefault();window.ondrop=e=>{e.preventDefault();openFile(e.dataTransfer.files[0])};
window.launchQueue?.setConsumer(async params=>{if(params.files.length)openFile(await params.files[0].getFile())});
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{$('status').textContent='Offline installation is unavailable in this browser.'});
