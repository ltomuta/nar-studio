import {gifWriter,videoWriter} from './animation.js';

function surface(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  return canvas;
}
export function oriented(ctx,img,angle){
  const {width,height}=ctx.canvas;
  const sideways=Math.abs(angle)===90;
  const w=sideways?height:width,h=sideways?width:height;
  ctx.save();
  ctx.translate(width/2,height/2);ctx.rotate(angle*Math.PI/180);
  ctx.drawImage(img,-w/2,-h/2,w,h);ctx.restore();
}
export function motionLayer(base,mask,angle){
  const sideways=Math.abs(angle)===90;
  const w=sideways?base.height:base.width,h=sideways?base.width:base.height;
  const paint=surface(w,h), initial=surface(w,h), still=surface(w,h);
  const pc=paint.getContext('2d'),sc=still.getContext('2d');
  if(mask){
    oriented(pc,mask,angle);
    const pixels=pc.getImageData(0,0,w,h);
    for(let i=0;i<pixels.data.length;i+=4){
      pixels.data[i+3]=pixels.data[i];pixels.data[i]=151;pixels.data[i+1]=235;pixels.data[i+2]=58;
    }
    pc.putImageData(pixels,0,0);
  }else{pc.fillStyle='#97eb3a';pc.fillRect(0,0,w,h)}
  initial.getContext('2d').drawImage(paint,0,0);
  function update(){
    sc.globalCompositeOperation='source-over';oriented(sc,base,angle);
    sc.globalCompositeOperation='destination-out';sc.drawImage(paint,0,0);
  }
  update();
  return {paint,still,update,reset(){
    pc.clearRect(0,0,w,h);pc.drawImage(initial,0,0);update();
  }};
}
export function bindBrush(canvas,s,redraw){
  let previous=null,pointer=null;
  function point(e){
    const bounds=canvas.getBoundingClientRect();
    return {x:(e.clientX-bounds.left)*canvas.width/bounds.width,y:(e.clientY-bounds.top)*canvas.height/bounds.height};
  }
  function stroke(e){
    const p=point(e),ctx=s.layer.paint.getContext('2d');
    const diameter=s.brushSize*canvas.width/canvas.getBoundingClientRect().width;
    ctx.save();ctx.globalCompositeOperation=s.freeze?'destination-out':'source-over';
    ctx.fillStyle=ctx.strokeStyle='#97eb3a';ctx.lineWidth=diameter;ctx.lineCap='round';
    ctx.beginPath();
    if(previous){ctx.moveTo(previous.x,previous.y);ctx.lineTo(p.x,p.y);ctx.stroke()}
    else{ctx.arc(p.x,p.y,diameter/2,0,2*Math.PI);ctx.fill()}
    ctx.restore();previous=p;s.layer.update();redraw();
  }
  canvas.onpointerdown=e=>{
    if(!s.editing||s.exporting||pointer!==null||e.button!==0)return;
    e.preventDefault();pointer=e.pointerId;canvas.setPointerCapture(pointer);previous=null;stroke(e);
  };
  canvas.onpointermove=e=>{if(pointer===e.pointerId&&s.editing)stroke(e)};
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>{
    if(e.pointerId===pointer){previous=null;pointer=null}
  };
}
export async function encodeLoop(s,format,read,active,progress){
  const source=s.layer.still;
  const scale=format==='gif'?Math.min(1,640/Math.max(source.width,source.height)):1;
  const output=surface(Math.round(source.width*scale),Math.round(source.height*scale));
  const ctx=output.getContext('2d',{willReadFrequently:format==='gif'});
  const writer=format==='gif'?gifWriter(output):videoWriter(output);
  const order=[];
  for(let i=s.first;i<=s.last;i++)order.push(i);
  if(s.bounce)for(let i=s.last-1;i>s.first;i--)order.push(i);
  for(let p=0;p<order.length;p++){
    if(!active())return null;
    const i=order[p],img=await read(s,s.frames[i].name);
    oriented(ctx,img,s.rotation);ctx.drawImage(source,0,0,output.width,output.height);
    await writer.add(Math.max(16,s.durations[i]||s.delay));
    progress(Math.round((p+1)*100/order.length));
    if(p%3===0)await new Promise(r=>setTimeout(r,0));
  }
  return writer.finish();
}
