// Original five-column, seven-row shapes, encoded top to bottom.
const rows:Record<string,string> = {
  A:'0e11111f111111', B:'1e11111e11111e', C:'0f10101010100f', D:'1e11111111111e',
  E:'1f10101e10101f', F:'1f10101e101010', G:'0e11101711110e', H:'1111111f111111',
  I:'0e04040404040e', J:'0702020202120c', K:'11121418141211', L:'1010101010101f',
  M:'111b1515111111', N:'11191513111111', O:'0e11111111110e', P:'1e11111e101010',
  Q:'0e11111115120d', R:'1e11111e141211', S:'0f10100e01011e', T:'1f040404040404',
  U:'1111111111110e', V:'11111111110a04', W:'1111111515150a', X:'11110a040a1111',
  Y:'11110a04040404', Z:'1f01020408101f',
  '0':'0e11131519110e', '1':'040c040404040e', '2':'0e11010204081f', '3':'1e01010601011e',
  '4':'02060a121f0202', '5':'1f10101e01011e', '6':'0e10101e11110e', '7':'1f010204080808',
  '8':'0e11110e11110e', '9':'0e11110f01010e', '-':'0000001f000000', ',':'00000000040408',
  '!':'04040404040004','⚡':'03060c1f060c08','×':'00110a040a1100','▲':'04040e0e1f1f1f','▣':'1f11151515111f',
};
export const textWidth=(s:string,scale=2)=>Math.max(0,s.length*6-1)*scale;
export function bitmap(rgb:Uint8Array,width:number,height:number) {
  function rect(x:number,y:number,w:number,h:number,color:number) {
    const right=Math.min(width,x+w),bottom=Math.min(height,y+h);
    for(let j=Math.max(0,y);j<bottom;j++) for(let i=Math.max(0,x);i<right;i++) {
      const k=(j*width+i)*3;
      rgb[k]=color>>16; rgb[k+1]=color>>8; rgb[k+2]=color;
    }
  }
  function text(s:string,x:number,y:number,color:number,scale=2) {
    x=Math.floor(x-textWidth(s,scale)/2+.5); y=Math.floor(y-3.5*scale+.5);
    for(const char of s) {
      const glyph=rows[char];
      if(glyph) for(let j=0;j<7;j++) {
        const mask=parseInt(glyph.slice(j*2,j*2+2),16);
        for(let i=0;i<5;i++) if(mask&(16>>i)) rect(x+i*scale,y+j*scale,scale,scale,color);
      }
      x+=6*scale;
    }
  }
  return {rect,text};
}
