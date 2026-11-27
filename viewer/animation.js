// GIF89a with a shared RGB332 palette and LZW-compressed indexed pixels.
const ascii = text => new TextEncoder().encode(text);
const le16 = n => [n & 255, n >> 8];

function compress(indices) {
  const output = [];
  let bits = 0, count = 0, width = 9, next = 258;
  const dictionary = new Map();
  function emit(code) {
    bits |= code << count;
    count += width;
    while (count >= 8) {
      output.push(bits & 255);
      bits >>>= 8;
      count -= 8;
    }
  }
  emit(256);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const color = indices[i], key = prefix * 256 + color;
    if (dictionary.has(key)) { prefix = dictionary.get(key); continue; }
    emit(prefix);
    if (next === (1 << width) && width < 12) width++;
    if (next < 4096) dictionary.set(key, next++);
    else { emit(256); dictionary.clear(); width = 9; next = 258; }
    prefix = color;
  }
  emit(prefix);
  if (next === (1 << width) && width < 12) width++;
  emit(257);
  if (count) output.push(bits & 255);
  return Uint8Array.from(output);
}

export function gifWriter(canvas) {
  const {width, height} = canvas;
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  const palette = new Uint8Array(768);
  for (let i = 0; i < 256; i++) palette.set([Math.round((i >> 5)*255/7), Math.round(((i >> 2)&7)*255/7), (i&3)*85], i*3);
  const parts = [ascii('GIF89a'), Uint8Array.of(...le16(width), ...le16(height), 247, 0, 0), palette,
    Uint8Array.of(33,255,11), ascii('NETSCAPE2.0'), Uint8Array.of(3,1,0,0,0)];
  let elapsed = 0, ticks = 0;
  return {
    async add(ms) {
      elapsed += ms;
      const delay = Math.max(1, Math.round(elapsed/10)-ticks);
      ticks += delay;
      const rgba = ctx.getImageData(0,0,width,height).data;
      const indexed = new Uint8Array(width*height);
      for (let i=0; i<indexed.length; i++) indexed[i] = (rgba[i*4]&224) | ((rgba[i*4+1]>>3)&28) | (rgba[i*4+2]>>6);
      parts.push(Uint8Array.of(33,249,4,4,...le16(delay),0,0,44,0,0,0,0,...le16(width),...le16(height),0,8));
      const data = compress(indexed);
      for (let i=0; i<data.length; i+=255) {
        const block=data.subarray(i,i+255);
        parts.push(Uint8Array.of(block.length),block);
      }
      parts.push(Uint8Array.of(0));
    },
    finish() {return new Blob([...parts,Uint8Array.of(59)],{type:'image/gif'});}
  };
}

// Each lossy WebP contains an independently decodable VP8 keyframe.
// Store those keyframes with the capture's exact timestamps in a WebM file.
function uint(n) {
  const bytes=[n%256];
  while ((n=Math.floor(n/256))>0) bytes.unshift(n%256);
  return Uint8Array.from(bytes);
}
function element(id, payload) {
  if (typeof payload==='number') payload=uint(payload);
  if (typeof payload==='string') payload=ascii(payload);
  const body=new Blob(Array.isArray(payload)?payload:[payload]);
  let width=1;
  while(body.size>=2**(7*width)-1) width++;
  return new Blob([uint(id),uint(body.size+2**(7*width)),body]);
}
async function vp8(canvas) {
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.88));
  if(blob?.type!=='image/webp')throw Error('This browser cannot encode WebM video. Choose GIF instead.');
  const data=new Uint8Array(await blob.arrayBuffer()), view=new DataView(data.buffer);
  for(let i=12;i+8<=data.length;){
    const size=view.getUint32(i+4,true);
    if(String.fromCharCode(...data.subarray(i,i+4))==='VP8 ')return data.subarray(i+8,i+8+size);
    i+=8+size+(size%2);
  }
  throw Error('This browser could not encode a VP8 picture. Choose GIF instead.');
}
export function videoWriter(canvas) {
  const clusters=[];
  let blocks=[], start=0, elapsed=0;
  function flush(){if(blocks.length)clusters.push(element(0x1f43b675,[element(0xe7,start),...blocks]));blocks=[];}
  return {
    async add(ms) {
      const time=Math.round(elapsed);
      if(time-start>=30000){flush();start=time}
      const delta=time-start;
      blocks.push(element(0xa0,[element(0xa1,[Uint8Array.of(129,delta>>8,delta&255,0),await vp8(canvas)]),element(0x9b,Math.max(1,Math.round(elapsed+ms)-time))]));
      elapsed+=ms;
    },
    finish() {
      flush();
      const duration=new Uint8Array(8);
      new DataView(duration.buffer).setFloat64(0,elapsed);
      const header=element(0x1a45dfa3,[element(0x4286,1),element(0x42f7,1),element(0x42f2,4),element(0x42f3,8),element(0x4282,'webm'),element(0x4287,2),element(0x4285,2)]);
      const info=element(0x1549a966,[element(0x2ad7b1,1000000),element(0x4d80,'NAR Studio'),element(0x5741,'NAR Studio'),element(0x4489,duration)]);
      const track=element(0x1654ae6b,[element(0xae,[element(0xd7,1),element(0x73c5,1),element(0x83,1),element(0x86,'V_VP8'),element(0xe0,[element(0xb0,canvas.width),element(0xba,canvas.height)])])]);
      return new Blob([header,element(0x18538067,[info,track,...clusters])],{type:'video/webm'});
    }
  };
}
