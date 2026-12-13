import { AXES, WORLD_ORIGIN, type Point } from '../ui/board-scene';
import type { BoardGraphics } from '../ui/board-drawing';

/** World-space graphics sink. Four samples per pixel on a fixed grid, composited
 * in layer order. Coordinates describe pixel edges, samples lie at their centers. */
export class Raster implements BoardGraphics {
  private readonly pixels:Uint8Array;
  private readonly w:number;
  private readonly h:number;
  private readonly scale:number;
  private fill=0; private fa=1;
  private stroke=0; private sa=1; private pen=1;
  private last:Point={x:0,y:0};
  constructor(readonly width:number,readonly height:number,private origin:Point,zoom:number) {
    this.w=width*2; this.h=height*2;
    this.scale=zoom*2;
    this.pixels=new Uint8Array(this.w*this.h*3);
    for(let i=0;i<this.pixels.length;i+=3) {
      this.pixels[i]=7; this.pixels[i+1]=16; this.pixels[i+2]=25;
    }
  }
  private x(n:number) {return (n-WORLD_ORIGIN.x)*this.scale+this.origin.x*2;}
  private y(n:number) {return (n-WORLD_ORIGIN.y)*this.scale+this.origin.y*2;}
  private dot(x:number,y:number,c:number,a:number) {
    const i=(y*this.w+x)*3, p=this.pixels;
    if(a===1){ p[i]=c>>16; p[i+1]=c>>8; p[i+2]=c; return; }
    p[i]=p[i]*(1-a)+(c>>16)*a+.5;
    p[i+1]=p[i+1]*(1-a)+((c>>8)&255)*a+.5;
    p[i+2]=p[i+2]*(1-a)+(c&255)*a+.5;
  }
  finish() {
    const rgb=new Uint8Array(this.width*this.height*3), p=this.pixels, row=this.w*3;
    for(let y=0,j=0;y<this.h;y+=2) for(let x=0;x<this.w;x+=2) {
      let i=y*row+x*3;
      for(let k=0;k<3;k++,i++) rgb[j++]=(p[i]+p[i+3]+p[i+row]+p[i+row+3]+2)>>>2;
    }
    return rgb;
  }
  fillStyle(c:number,a:number){this.fill=c;this.fa=a;}
  lineStyle(width:number,c:number,a:number){this.stroke=c;this.sa=a;this.pen=width*this.scale/2;}
  fillPoints(points:Point[]) {
    // All board fills are convex. Intersect the scanline with the two sides.
    const xs=points.map(p=>this.x(p.x)),ys=points.map(p=>this.y(p.y));
    const top=Math.max(0,Math.ceil(Math.min(...ys)-.5)),bottom=Math.min(this.h,Math.ceil(Math.max(...ys)-.5));
    for(let y=top;y<bottom;y++) {
      let left=this.w,right=0;
      for(let i=0,j=xs.length-1;i<xs.length;j=i++) {
        if((ys[i]>y+.5)===(ys[j]>y+.5)) continue;
        const x=xs[i]+(xs[j]-xs[i])*(y+.5-ys[i])/(ys[j]-ys[i]);
        left=Math.min(left,x); right=Math.max(right,x);
      }
      const end=Math.min(this.w,Math.ceil(right-.5));
      for(let x=Math.max(0,Math.ceil(left-.5));x<end;x++) this.dot(x,y,this.fill,this.fa);
    }
  }
  strokePoints(ps:Point[],close:boolean){
    for(let i=close?0:1;i<ps.length;i++){
      const a=ps[(i+ps.length-1)%ps.length],b=ps[i];this.lineBetween(a.x,a.y,b.x,b.y);
    }
  }
  lineBetween(x:number,y:number,u:number,v:number) {
    const ax=this.x(x),ay=this.y(y),bx=this.x(u),by=this.y(v);
    const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy||1,r=this.pen;
    const x0=Math.max(0,Math.floor(Math.min(ax,bx)-r)),x1=Math.min(this.w,Math.ceil(Math.max(ax,bx)+r));
    const y0=Math.max(0,Math.floor(Math.min(ay,by)-r)),y1=Math.min(this.h,Math.ceil(Math.max(ay,by)+r));
    for(let j=y0;j<y1;j++) for(let i=x0;i<x1;i++) {
      const px=i+.5-ax,py=j+.5-ay,t=Math.max(0,Math.min(1,(px*dx+py*dy)/len));
      const a=px-t*dx,b=py-t*dy;
      if(a*a+b*b<=r*r) this.dot(i,j,this.stroke,this.sa);
    }
  }
  beginPath() {}
  moveTo(x:number,y:number){this.last={x,y};}
  lineTo(x:number,y:number){this.lineBetween(this.last.x,this.last.y,x,y);this.moveTo(x,y);}
  strokePath() {} // segments are painted by lineTo
  fillTriangle(x:number,y:number,a:number,b:number,c:number,d:number){this.fillPoints([{x,y},{x:a,y:b},{x:c,y:d}]);}
  strokeTriangle(x:number,y:number,a:number,b:number,c:number,d:number){this.strokePoints([{x,y},{x:a,y:b},{x:c,y:d}],true);}
  fillCircle(x:number,y:number,r:number){this.box(x-r,y-r,r*2,r*2,r,false);}
  strokeCircle(x:number,y:number,r:number){this.box(x-r,y-r,r*2,r*2,r,true);}
  fillRect(x:number,y:number,w:number,h:number){this.box(x,y,w,h,0,false);}
  strokeRect(x:number,y:number,w:number,h:number){this.box(x,y,w,h,0,true);}
  fillRoundedRect(x:number,y:number,w:number,h:number,r:number){this.box(x,y,w,h,r,false);}
  strokeRoundedRect(x:number,y:number,w:number,h:number,r:number){this.box(x,y,w,h,r,true);}
  private box(x:number,y:number,w:number,h:number,r:number,line:boolean) {
    const cx=this.x(x+w/2),cy=this.y(y+h/2),a=w*this.scale/2,b=h*this.scale/2,rad=r*this.scale;
    const d=line?this.pen:0,outer=rad+d,inner=rad-d;
    const x0=Math.max(0,Math.floor(cx-a-d)),x1=Math.min(this.w,Math.ceil(cx+a+d));
    const y0=Math.max(0,Math.floor(cy-b-d)),y1=Math.min(this.h,Math.ceil(cy+b+d));
    for(let j=y0;j<y1;j++) for(let i=x0;i<x1;i++) {
      const dx=Math.abs(i+.5-cx)-a+rad,dy=Math.abs(j+.5-cy)-b+rad;
      const distance=Math.max(0,dx)*Math.max(0,dx)+Math.max(0,dy)*Math.max(0,dy);
      if(distance>outer*outer || (line && (inner>0 ? distance<inner*inner : Math.max(dx,dy)<inner))) continue;
      this.dot(i,j,line?this.stroke:this.fill,line?this.sa:this.fa);
    }
  }
  sprite(p:Uint8Array,at:Point,width:number,height:number,angle=0) {
    const [cos,sin]=AXES[(Math.round(3*angle/Math.PI)+6)%6];
    const cx=this.x(at.x),cy=this.y(at.y),w=width*this.scale,h=height*this.scale;
    const a=(Math.abs(cos*w)+Math.abs(sin*h))/2,b=(Math.abs(cos*h)+Math.abs(sin*w))/2;
    const x0=Math.max(0,Math.floor(cx-a)),x1=Math.min(this.w,Math.ceil(cx+a));
    const y0=Math.max(0,Math.floor(cy-b)),y1=Math.min(this.h,Math.ceil(cy+b));
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){
      const dx=x+.5-cx,dy=y+.5-cy;
      const u=Math.floor((cos*dx+sin*dy)*256/w+128),v=Math.floor((cos*dy-sin*dx)*256/h+128);
      if(u<0||v<0||u>=256||v>=256) continue;
      const i=(v*256+u)*4;
      if(p[i+3]) this.dot(x,y,(p[i]<<16)|(p[i+1]<<8)|p[i+2],p[i+3]/255);
    }
  }
}
