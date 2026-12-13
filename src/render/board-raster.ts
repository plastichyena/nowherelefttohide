import { hexDistance } from '../core/hex';
import type { HexCoord } from '../core/types';
import type { PublicBoardFrame } from '../ui/publicBoard';
import { BOARD_RENDER_LAYER_ORDER, HEX_SIZE, WORLD_ORIGIN, buildBoardScene, publicBoardSource, type Point } from '../ui/board-scene';
import { drawBlocked, drawHealth, drawSceneCell, drawSiteMarkers, drawTileMarkers, drawWarning, type BoardTexture } from '../ui/board-drawing';
import { encodeRgb, decodeBoardAsset } from './png-codec';
import { bitmap, textWidth } from './board-type';
import { Raster } from './raster';

export type Frame = {kind:'full'} | {kind:'area';center:HexCoord;radius:number};
export type BoardView = 'current' | 'turn-start';
export type AssetReader = (path:string)=>Uint8Array;
export class ImageLimit extends Error {}
const round=(n:number)=>Math.round(n*1000)/1000;

export function renderBoard(frame:PublicBoardFrame, view:BoardView, revision:number, crop:Frame, read:AssetReader) {
  const zoom=crop.kind==='full'?23/60:1, radius=HEX_SIZE*zoom;
  const {cells,lod}=buildBoardScene(publicBoardSource(frame),{zoom});
  const focus=crop.kind==='full'?cells:cells.filter(c=>hexDistance(c,crop.center)<=crop.radius);
  const x=(c:HexCoord)=>radius*Math.sqrt(3)*(c.q+c.r/2), y=(c:HexCoord)=>radius*1.5*c.r;
  const minX=Math.min(...focus.map(x))-radius*Math.sqrt(3)/2, maxX=Math.max(...focus.map(x))+radius*Math.sqrt(3)/2;
  const minY=Math.min(...focus.map(y))-radius, maxY=Math.max(...focus.map(y))+radius;
  const width=Math.ceil(maxX-minX)+52,height=Math.ceil(maxY-minY)+80;
  if(!Number.isSafeInteger(width*height)||width*height>4194304) throw new ImageLimit('4,194,304 pixels');
  const origin={x:36-minX,y:56-minY};
  const screen=(p:Point)=>({x:origin.x+(p.x-WORLD_ORIGIN.x)*zoom,y:origin.y+(p.y-WORLD_ORIGIN.y)*zoom});
  const inside=(p:Point,margin=0)=>p.x>=32-margin && p.x<width-12+margin && p.y>=52-margin && p.y<height-20+margin;
  const shown=cells.filter(c=>inside(screen(c.center),radius*2));
  const drawn={visibleTiles:0,fogTiles:0,playerUnits:0,visibleEnemies:0,facilities:0,checkpoints:0,barbedWire:0};
  const raster=new Raster(width,height,origin,zoom);
  const assets=new Map<string,Uint8Array|null>();
  const texture:BoardTexture=(path,at,w,h,angle)=>{
    if (!path) return false;
    if (!assets.has(path)) {
      try { assets.set(path,decodeBoardAsset(read(path))); }
      catch { assets.set(path,null); }
    }
    const pixels=assets.get(path);
    if (!pixels) return false;
    raster.sprite(pixels,at,w,h,angle);
    return true;
  };
  for (const layer of BOARD_RENDER_LAYER_ORDER) {
    if (layer==='dynamic') break;
    for (const c of shown) drawSceneCell(layer,c,lod,raster,texture);
  }
  for (const c of shown) {
    const p=c.center;
    if (inside(screen(p))) {
      drawn[c.fog?'fogTiles':'visibleTiles']++;
      if(c.facility) drawn.facilities++;
      if(c.checkpoint) drawn.checkpoints++;
      if(c.wire) drawn.barbedWire++;
    }
    drawTileMarkers(raster,c); drawWarning(raster,c); drawBlocked(raster,c); drawSiteMarkers(raster,c);
    if(c.wire?.health!=null) drawHealth(raster,{x:p.x,y:p.y-24},c.wire.health);
    for(const u of c.units) {
      if(inside(screen(u.at))) drawn[u.player?'playerUnits':'visibleEnemies']++;
      if(u.health!=null) drawHealth(raster,{x:u.at.x,y:u.at.y+1},u.health);
    }
  }
  const rgb=raster.finish(), {rect,text}=bitmap(rgb,width,height);
  // In the unselected Phaser view ▲/▣ only occur inside selected text.
  // LOD suppresses all labels, including symbol glyphs.
  if (!lod) for (const c of shown) {
    const p=screen(c.center);
    if(c.drone==='center') text('D',p.x,p.y-20,0x77ddff);
    if(c.facility?.markers.warning) text('!',p.x,p.y-10,0xf0c867,1);
    if(c.facility?.markers.unpowered) text('⚡×',p.x+17,p.y-17,0xffcf66,1);
  }
  const obs=frame.observation;
  const header=['NOWHERE LEFT TO HIDE','TURN '+obs.turn,view==='current'?'CURRENT':'TURN START','REV '+revision,
    crop.kind==='area'?'AREA Q'+crop.center.q+' R'+crop.center.r+' RADIUS '+crop.radius:'',
    obs.gameOver?(obs.result?.outcome==='won'?'VICTORY':'DEFEAT'):''];
  const title=()=>header.filter(Boolean).join('  ');
  for(const i of [0,4,3,5,2]) if(textWidth(title())>width-24) header[i]='';
  rect(0,0,width,32,0x0d1a22);
  text(title(),12+textWidth(title())/2,16,0xd8e3e8);
  const ink=0x8fa3ad;
  rect(0,32,width,20,0x071019); rect(0,height-20,width,20,0x071019);
  rect(0,52,32,height-72,0x071019); rect(width-12,52,12,height-72,0x071019);
  text('Q',16,42,ink); text('R',16,59,ink);
  const top=Math.min(...focus.map(t=>t.r)),bottom=Math.max(...focus.map(t=>t.r));
  const step=crop.kind==='area'?1:5;
  for(let r=top;r<=bottom;r++) if(r%step===0) text(String(r),16,origin.y+radius*1.5*r,ink);
  for(const c of shown) {
    if((c.r!==top && c.r!==bottom) || c.q%step) continue;
    const px=x(c)+origin.x,half=textWidth(String(c.q))/2;
    if(px-half>=32 && px+half<=width) text(String(c.q),px,c.r===top?42:height-10,ink);
  }
  const png=encodeRgb(width,height,rgb);
  if(png.length>16*1024*1024) throw new ImageLimit('16 MiB');
  const missing=[...assets].filter(([,v])=>v===null).map(([k])=>k).sort();
  return {
    png,width,height,drawn,lod,zoom:round(zoom),
    coordinates:{layout:'pointy-axial',hexRadiusPx:radius,hex00CenterPx:{x:round(origin.x),y:round(origin.y)},
      formula:'x = hex00CenterPx.x + hexRadiusPx * sqrt(3) * (q + r / 2); y = hex00CenterPx.y + hexRadiusPx * 1.5 * r'},
    warnings:missing.length?[{code:'asset_fallback',assets:missing}]:[],
  };
}
