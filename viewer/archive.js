// ZIP central-directory sizes also work for entries with trailing data descriptors.
export async function readArchive(file) {
  if (file.size > 512*1024*1024) throw Error('Archive exceeds the 512 MB viewer limit.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const u16 = p => view.getUint16(p,true), u32 = p => view.getUint32(p,true);
  let end = bytes.length-22;
  for (;end>=Math.max(0,bytes.length-65557);end--) {
    if (u32(end)===0x06054b50 && end+22+u16(end+20)===bytes.length) break;
  }
  if (end<Math.max(0,bytes.length-65557)) throw Error('This file is not a complete ZIP-based Nokia archive.');
  let pos=u32(end+16);
  const count=u16(end+10), entries=new Map();
  if(count>4096 || u32(end+4)!==0) throw Error('Unsupported archive layout.');
  for(let i=0;i<count;i++){
    if(pos+46>end || u32(pos)!==0x02014b50) throw Error('Invalid archive directory.');
    const length=u16(pos+28), name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+length));
    const local=u32(pos+42), packed=u32(pos+20), size=u32(pos+24), method=u16(pos+10), flags=u16(pos+8);
    pos+=46+length+u16(pos+30)+u16(pos+32);
    if(name.endsWith('/')) continue;
    if(local+30>end || u32(local)!==0x04034b50 || entries.has(name)) throw Error('Invalid or duplicate archive entry.');
    const start=local+30+u16(local+26)+u16(local+28);
    if(start+packed>end) throw Error('Truncated archive entry.');
    async function blob(type='application/octet-stream'){
      if(size>80*1024*1024 || flags&1) throw Error('Entry is too large or encrypted.');
      const raw=new Blob([bytes.subarray(start,start+packed)],{type});
      if(method===0 && size===packed)return raw;
      if(method!==8)throw Error('Unsupported ZIP compression.');
      const reader=raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let total=0;const chunks=[];
      while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>size){await reader.cancel();throw Error('Invalid uncompressed size.')}chunks.push(value)}
      if(total!==size)throw Error('Incomplete archive entry.');
      return new Blob(chunks,{type});
    }
    entries.set(name,{name,size,blob});
  }
  return entries;
}
