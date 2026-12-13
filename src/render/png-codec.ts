import { unzlibSync, zlibSync } from 'fflate';

const signature = new Uint8Array([137,80,78,71,13,10,26,10]);
const crcTable = Uint32Array.from({length:256},(_,n)=>{
  for (let i=0;i<8;i++) n=n&1 ? (n>>>1)^0xedb88320 : n>>>1;
  return n;
});
function crc(data:Uint8Array) {
  let c=0xffffffff;
  for (let i=0;i<data.length;i++) c=crcTable[(c^data[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function chunk(name:string,data:Uint8Array) {
  const out=new Uint8Array(data.length+12), view=new DataView(out.buffer);
  view.setUint32(0,data.length);
  out.set(new TextEncoder().encode(name),4);
  out.set(data,8);
  view.setUint32(data.length+8,crc(out.subarray(4,data.length+8)));
  return out;
}
function concat(parts:Uint8Array[]) {
  const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
  let offset=0;
  for (const p of parts) { out.set(p,offset); offset+=p.length; }
  return out;
}

/** RGB8, one IDAT. No user strings, time, palette or auxiliary chunks. */
export function encodeRgb(width:number,height:number,rgb:Uint8Array):Uint8Array {
  const stride=width*3;
  if (stride*height!==rgb.length) throw Error('Invalid RGB buffer');
  const head=new Uint8Array(13), view=new DataView(head.buffer);
  view.setUint32(0,width); view.setUint32(4,height); head[8]=8; head[9]=2;
  const data=new Uint8Array((stride+1)*height);
  for (let y=0;y<height;y++) {
    const from=y*stride, to=from+y;
    data[to]=1; // Sub
    for(let x=0;x<stride;x++) data[to+1+x]=rgb[from+x]-(x<3?0:rgb[from+x-3]);
  }
  return concat([signature,chunk('IHDR',head),chunk('IDAT',zlibSync(data,{level:3})),chunk('IEND',new Uint8Array())]);
}

function paeth(a:number,b:number,c:number) {
  const pa=Math.abs(b-c), pb=Math.abs(a-c), pc=Math.abs(a+b-c-c);
  return pa<=pb && pa<=pc?a:pb<=pc?b:c;
}
function check(valid:boolean) { if(!valid) throw Error('Invalid board asset'); }

/** The registry is restricted to 256-square noninterlaced RGBA8 assets. */
export function decodeBoardAsset(png:Uint8Array):Uint8Array {
  check(png.length<=1024*1024 && signature.every((v,i)=>png[i]===v));
  const view=new DataView(png.buffer,png.byteOffset,png.length);
  const chunks:Uint8Array[]=[];
  let end=false;
  for (let pos=8;pos<png.length;) {
    const size=view.getUint32(pos), next=pos+size+12;
    check(next<=png.length && crc(png.subarray(pos+4,next-4))===view.getUint32(next-4));
    const name=String.fromCharCode(...png.subarray(pos+4,pos+8));
    check((name==='IHDR')===(pos===8));
    if (name==='IHDR') {
      check(size===13 && view.getUint32(pos+8)===256 && view.getUint32(pos+12)===256 &&
        [8,6,0,0,0].every((v,i)=>png[pos+16+i]===v));
    } else if (name==='IDAT') chunks.push(png.subarray(pos+8,next-4));
    else if (name==='IEND') { check(size===0 && next===png.length); end=true; }
    else check(name==='PLTE' || (png[pos+4]&32)!==0);
    pos=next;
  }
  check(end && chunks.length>0);
  const row=256*4, length=(row+1)*256;
  const raw=unzlibSync(concat(chunks),{out:new Uint8Array(length+1)});
  check(raw.length===length);
  const pixels=new Uint8Array(row*256);
  for(let y=0,src=0,dst=0;y<256;y++) {
    const mode=raw[src++]; check(mode<=4);
    for(let x=0;x<row;x++,dst++) {
      const a=x>=4?pixels[dst-4]:0, b=y?pixels[dst-row]:0, c=x>=4&&y?pixels[dst-row-4]:0;
      pixels[dst]=raw[src++]+(mode===0?0:mode===1?a:mode===2?b:mode===3?(a+b)>>>1:paeth(a,b,c));
    }
  }
  return pixels;
}
