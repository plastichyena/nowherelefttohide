import { BOARD_ASSET_REGISTRY, isBoardZombieUnitType } from './board-registry';
import {
  AXES, FACILITY_TEXTURE_SIZE, HEX_SIZE, HEX_WIDTH, OBSTACLE_TEXTURE_SIZE, OVERLAY_TEXTURE_SIZE,
  ROAD_TEXTURE_HEIGHT, ROAD_TEXTURE_WIDTH, TERRAIN_FILL, TERRAIN_LINE, TERRAIN_TEXTURE_SIZE,
  UNIT_TEXTURE_SIZE, hexPoints, type SceneCell, type BoardLayer, type Point, type SceneUnit,
} from './board-scene';

export interface BoardGraphics {
  fillStyle(color:number, alpha:number):void;
  lineStyle(width:number, color:number, alpha:number):void;
  fillPoints(points:Point[], close:boolean):void;
  strokePoints(points:Point[], close:boolean):void;
  fillCircle(x:number,y:number,r:number):void;
  strokeCircle(x:number,y:number,r:number):void;
  fillTriangle(x:number,y:number,x1:number,y1:number,x2:number,y2:number):void;
  strokeTriangle(x:number,y:number,x1:number,y1:number,x2:number,y2:number):void;
  fillRoundedRect(x:number,y:number,w:number,h:number,r:number):void;
  strokeRoundedRect(x:number,y:number,w:number,h:number,r:number):void;
  fillRect(x:number,y:number,w:number,h:number):void;
  strokeRect(x:number,y:number,w:number,h:number):void;
  lineBetween(x:number,y:number,x1:number,y1:number):void;
  beginPath():void;
  moveTo(x:number,y:number):void;
  lineTo(x:number,y:number):void;
  strokePath():void;
}

function unitColor(unit: Pick<SceneUnit, 'type' | 'hordeKind'>): number {
  if (unit.type === 'zombie') return 0xa24c55;
  if (unit.type === 'hordeZombie') return unit.hordeKind === 'final' ? 0xe07a45 : 0xc8674d;
  if (unit.type === 'policeZombie') return 0x7f4f67;
  if (unit.type === 'soldierZombie') return 0x806b49;
  if ((unit.type as string) === 'riotZombie') return 0x8f5367;
  if ((unit.type as string) === 'hunterZombie') return 0xd86c56;
  if ((unit.type as string) === 'gasZombie') return 0xa4c976;
  if ((unit.type as string) === 'screamerZombie') return 0xf09ab5;
  if ((unit.type as string) === 'riotPolice') return 0xc6a7d9;
  if ((unit.type as string) === 'reconTeam') return 0x82d5cf;
  return unit.type === 'nationalGuard' ? 0xb6d8ff : 0x7fc7a0;
}

export function unitLineColor(unit: Pick<SceneUnit, 'type' | 'hordeKind'>, selected: boolean, target: boolean, blocked: boolean): number {
  if (blocked) return 0xff6b64;
  if (unit.hordeKind === 'final') return 0xffcf66;
  if (target) return 0xff8c69;
  if (selected) return 0x9ae9ff;
  return 0x071019;
}

function drawObstacleBackdrop(graphics: BoardGraphics, center: { x: number; y: number }): void {
  graphics.fillStyle(0x071019, 0.58);
  graphics.fillRoundedRect(center.x - 21, center.y - 10, 42, 20, 5);
  graphics.lineStyle(1.5, 0xa8c5c4, 0.78);
  graphics.strokeRoundedRect(center.x - 21, center.y - 10, 42, 20, 5);
}

/** Compact LOD and load-failure fallback for a Barbed Wire obstacle. */
function drawObstacleFallback(graphics: BoardGraphics, center: { x: number; y: number }): void {
  graphics.lineStyle(2, 0xb9c8cf, 0.95);
  graphics.lineBetween(center.x - 17, center.y + 7, center.x + 17, center.y + 7);
  graphics.lineStyle(1.5, 0x8fa3ac, 0.95);
  graphics.lineBetween(center.x - 17, center.y - 1, center.x + 17, center.y - 1);
  for (const x of [-15, 0, 15]) {
    graphics.lineStyle(2.5, 0xd6e2e6, 0.95);
    graphics.lineBetween(center.x + x, center.y - 14, center.x + x, center.y + 13);
    graphics.lineStyle(1.5, 0xc2d1d6, 0.95);
    graphics.strokeCircle(center.x + x, center.y - 8, 5);
    graphics.lineBetween(center.x + x - 4, center.y - 12, center.x + x + 4, center.y - 4);
    graphics.lineBetween(center.x + x - 4, center.y - 4, center.x + x + 4, center.y - 12);
  }
  for (const x of [-10, -3, 3, 10]) {
    graphics.lineBetween(center.x + x - 3, center.y + 1, center.x + x + 3, center.y + 7);
    graphics.lineBetween(center.x + x - 3, center.y + 7, center.x + x + 3, center.y + 1);
  }
}

function drawUrbanFallback(graphics: BoardGraphics, center: { x: number; y: number }): void {
  graphics.lineStyle(2, 0xc7a8ff, 0.82);
  graphics.strokeCircle(center.x, center.y, HEX_SIZE * 0.8);
  graphics.fillStyle(0xc7a8ff, 0.26);
  graphics.fillCircle(center.x, center.y, 3);
}

function drawTerrainPattern(graphics: BoardGraphics, center: { x: number; y: number }, terrain: 'plain' | 'forest' | 'mountain' | 'water'): void {
  graphics.lineStyle(1, TERRAIN_LINE[terrain], 0.5);
  if (terrain === 'forest') {
    for (const offset of [-7, 0, 7]) {
      graphics.fillStyle(0x83bf86, 0.55);
      graphics.fillCircle(center.x + offset * 0.45, center.y + (offset % 2 === 0 ? -3 : 4), 2.1);
      graphics.lineBetween(center.x + offset * 0.45, center.y + 4, center.x + offset * 0.45, center.y + 8);
    }
    return;
  }
  if (terrain === 'mountain') {
    graphics.strokePoints([
      point(center.x - 9, center.y + 6),
      point(center.x, center.y - 7),
      point(center.x + 9, center.y + 6),
    ], false);
    graphics.lineBetween(center.x - 4, center.y + 1, center.x + 1, center.y + 1);
    graphics.lineBetween(center.x + 1, center.y + 1, center.x + 5, center.y + 6);
    return;
  }
  if (terrain === 'water') {
    for (const offset of [-7, 0, 7]) {
      graphics.beginPath();
      graphics.moveTo(center.x - 10, center.y + offset);
      graphics.lineTo(center.x - 3, center.y + offset - 2);
      graphics.lineTo(center.x + 4, center.y + offset);
      graphics.lineTo(center.x + 10, center.y + offset - 2);
      graphics.strokePath();
    }
  }
}

function drawFacilityFallbackBase(graphics: BoardGraphics, center: { x: number; y: number }, type: string): void {
  const color = type === 'checkpoint' ? 0x7ba5b4 : type === 'capital' ? 0xd5c58e : 0xa6c3b2;
  graphics.fillStyle(color, 0.9);
  graphics.lineStyle(2, 0x071019, 0.9);
  if (type === 'capital') {
    graphics.fillTriangle(center.x, center.y - 14, center.x - 15, center.y + 10, center.x + 15, center.y + 10);
    graphics.strokeTriangle(center.x, center.y - 14, center.x - 15, center.y + 10, center.x + 15, center.y + 10);
  } else if (type === 'city') {
    graphics.fillCircle(center.x, center.y, 13);
    graphics.strokeCircle(center.x, center.y, 13);
  } else if (type === 'farm') {
    graphics.fillTriangle(center.x, center.y - 13, center.x - 13, center.y + 11, center.x + 13, center.y + 11);
    graphics.strokeTriangle(center.x, center.y - 13, center.x - 13, center.y + 11, center.x + 13, center.y + 11);
  } else if (type === 'refinery' || type === 'powerPlant' || type === 'windPowerPlant') {
    graphics.fillCircle(center.x, center.y, 12);
    graphics.strokeCircle(center.x, center.y, 12);
    graphics.lineBetween(center.x - 8, center.y, center.x + 8, center.y);
    graphics.lineBetween(center.x, center.y - 8, center.x, center.y + 8);
  } else if (type === 'simpleFarm') {
    graphics.fillTriangle(center.x, center.y - 13, center.x - 13, center.y + 11, center.x + 13, center.y + 11);
    graphics.strokeTriangle(center.x, center.y - 13, center.x - 13, center.y + 11, center.x + 13, center.y + 11);
    graphics.lineBetween(center.x - 7, center.y + 6, center.x + 7, center.y + 6);
  } else if (type === 'civilianDroneBase') {
    graphics.fillRoundedRect(center.x - 13, center.y - 10, 26, 20, 5);
    graphics.strokeRoundedRect(center.x - 13, center.y - 10, 26, 20, 5);
    graphics.strokeCircle(center.x, center.y, 5);
  } else {
    graphics.fillRoundedRect(center.x - 13, center.y - 10, 26, 20, 4);
    graphics.strokeRoundedRect(center.x - 13, center.y - 10, 26, 20, 4);
    if (type === 'militaryFactory') graphics.lineBetween(center.x - 8, center.y + 7, center.x + 8, center.y - 7);
  }
}

function drawFacilityStateFallback(graphics: BoardGraphics, center: { x: number; y: number }, layer: string, index: number): void {
  const color = layer === 'secured' ? 0x3fc9bc : layer === 'unsecured' ? 0xc9b47b : layer === 'stopped' ? 0x9aa8ae : layer === 'infected' ? 0xff665f : 0xdf8080;
  graphics.lineStyle(layer === 'ruined' ? 3 : 2, color, 0.9);
  if (layer === 'stopped') graphics.lineBetween(center.x - 12, center.y - 12, center.x + 12, center.y + 12);
  else if (layer === 'infected') graphics.strokeCircle(center.x, center.y, 16 + index);
  else if (layer === 'ruined') graphics.lineBetween(center.x - 12, center.y + 12, center.x + 12, center.y - 12);
  else graphics.strokeCircle(center.x, center.y, 17 + index);
}

function drawCheckpointStateFallback(graphics: BoardGraphics, center: { x: number; y: number }, layer: string, index: number): void {
  const color = layer === 'operational' ? 0xa4e8ff : layer === 'abandoned' ? 0x9e7895 : layer === 'remnant' ? 0xd5c58e : layer === 'infected' ? 0xff665f : 0xdf8080;
  graphics.lineStyle(layer === 'ruined' ? 3 : 2, color, 0.9);
  graphics.strokeRect(center.x - 13 - index, center.y - 10 - index, 26 + index * 2, 20 + index * 2);
}

function drawUnitFallback(graphics: BoardGraphics, center: { x: number; y: number }, unit: Pick<SceneUnit, 'type' | 'hordeKind'>): void {
  graphics.fillStyle(unitColor(unit), 1);
  graphics.lineStyle(2, unitLineColor(unit, false, false, false), 1);
  graphics.fillCircle(center.x, center.y + 1, 9);
  graphics.strokeCircle(center.x, center.y + 1, 9);
}

function drawUnitSilhouette(graphics: BoardGraphics, center: { x: number; y: number }, unit: Pick<SceneUnit, 'type' | 'hordeKind'>): void {
  const radius = unit.type === 'hordeZombie' || unit.type === 'soldierZombie' || (unit.type as string) === 'riotZombie' || (unit.type as string) === 'riotPolice' || (unit.type as string) === 'hunterZombie' ? 11 : 9;
  graphics.fillStyle(unitColor(unit), 0.95);
  graphics.lineStyle(unit.hordeKind === 'final' ? 3 : 2, unit.hordeKind === 'final' ? 0xffcf66 : 0x071019, 1);
  if ((unit.type as string) === 'riotZombie') {
    // Heavy riot silhouette: a broad shield with a central bar remains
    // readable at the minimum 0.35 zoom even without dedicated art.
    graphics.fillRoundedRect(center.x - radius, center.y - radius, radius * 2, radius * 2, 6);
    graphics.strokeRoundedRect(center.x - radius, center.y - radius, radius * 2, radius * 2, 6);
    graphics.lineBetween(center.x - radius + 2, center.y, center.x + radius - 2, center.y);
  } else if (unit.type === 'policeZombie') {
    // Distinct shield-like silhouette for a reanimated Police Unit.  It is
    // intentionally drawn without a letter so LOD stays legible at 0.35.
    graphics.fillRoundedRect(center.x - radius, center.y - radius, radius * 2, radius * 2, 4);
    graphics.strokeRoundedRect(center.x - radius, center.y - radius, radius * 2, radius * 2, 4);
    graphics.lineBetween(center.x, center.y - radius + 2, center.x, center.y + radius - 2);
  } else if (unit.type === 'soldierZombie') {
    // A broad chevron communicates the heavier Soldier Zombie silhouette.
    graphics.fillTriangle(center.x, center.y - radius, center.x - radius, center.y + radius - 2, center.x, center.y + radius - 6);
    graphics.fillTriangle(center.x, center.y - radius, center.x, center.y + radius - 6, center.x + radius, center.y + radius - 2);
    graphics.strokeTriangle(center.x, center.y - radius, center.x - radius, center.y + radius - 2, center.x, center.y + radius - 6);
    graphics.strokeTriangle(center.x, center.y - radius, center.x, center.y + radius - 6, center.x + radius, center.y + radius - 2);
  } else if ((unit.type as string) === 'hunterZombie') {
    // Hunter's forward-leaning silhouette and extended claws remain
    // distinguishable at the minimum zoom when its PNG is unavailable.
    graphics.fillTriangle(center.x + 2, center.y - radius, center.x - radius, center.y + radius - 1, center.x + radius, center.y + radius - 1);
    graphics.strokeTriangle(center.x + 2, center.y - radius, center.x - radius, center.y + radius - 1, center.x + radius, center.y + radius - 1);
    graphics.lineBetween(center.x - radius + 1, center.y + 2, center.x - radius - 5, center.y + 8);
    graphics.lineBetween(center.x + radius - 1, center.y + 2, center.x + radius + 5, center.y + 8);
    graphics.lineBetween(center.x - radius - 5, center.y + 8, center.x - radius - 2, center.y + 5);
    graphics.lineBetween(center.x + radius + 5, center.y + 8, center.x + radius + 2, center.y + 5);
  } else if (isBoardZombieUnitType(unit.type)) {
    graphics.fillTriangle(center.x, center.y - radius, center.x - radius, center.y + radius, center.x + radius, center.y + radius);
    graphics.strokeTriangle(center.x, center.y - radius, center.x - radius, center.y + radius, center.x + radius, center.y + radius);
  } else {
    graphics.fillRect(center.x - radius, center.y - radius, radius * 2, radius * 2);
    graphics.strokeRect(center.x - radius, center.y - radius, radius * 2, radius * 2);
  }
  if (unit.hordeKind === 'periodic' || unit.hordeKind === 'final') {
    graphics.lineStyle(unit.hordeKind === 'final' ? 3 : 2, unit.hordeKind === 'final' ? 0xffcf66 : 0xffb06b, 0.95);
    graphics.strokeCircle(center.x, center.y, radius + 4);
  }
}

function drawHordeMarkerFallback(graphics: BoardGraphics, center: { x: number; y: number }, final: boolean): void {
  graphics.lineStyle(final ? 3 : 2, final ? 0xffcf66 : 0xffb06b, 0.95);
  graphics.strokeCircle(center.x, center.y, final ? 14 : 12);
}

export function drawHealth(graphics: BoardGraphics, center: { x: number; y: number }, ratio: number): void {
  graphics.fillStyle(0x071019, 0.9);
  graphics.fillRect(center.x - 10, center.y + 12, 20, 3);
  graphics.fillStyle(ratio > 0.5 ? 0x7de0a1 : 0xef9a80, 1);
  graphics.fillRect(center.x - 10, center.y + 12, Math.max(0, 20 * Math.max(0, Math.min(1, ratio))), 3);
}

function drawHordeEntranceArrow(graphics:BoardGraphics,
  center: { x: number; y: number },
  target: { x: number; y: number },
  color: number,
): void {
  const length = Math.sqrt((target.x-center.x)*(target.x-center.x) + (target.y-center.y)*(target.y-center.y));
  if (length === 0) return;
  const dx = (target.x - center.x) / length;
  const dy = (target.y - center.y) / length;
  const perpendicularX = -dy;
  const perpendicularY = dx;
  const tip = { x: center.x + dx * 11, y: center.y + dy * 11 };
  const base = { x: center.x - dx * 5, y: center.y - dy * 5 };
  graphics.fillStyle(color, 0.9);
  graphics.fillTriangle(
    tip.x,
    tip.y,
    base.x + perpendicularX * 7,
    base.y + perpendicularY * 7,
    base.x - perpendicularX * 7,
    base.y - perpendicularY * 7,
  );
}

const point = (x:number,y:number) => ({x,y});
export type BoardTexture = (path:string|null, at:Point, width:number, height:number, rotation?:number)=>boolean;
export function drawSceneCell(layer:BoardLayer, c:SceneCell, lod:boolean, g:BoardGraphics, image:BoardTexture) {
  const p=c.center;
  const square=(path:string|null, at:Point, size:number, angle=0)=>!lod && image(path,at,size,size,angle);
  switch (layer) {
    case 'terrain':
      if (!square(c.texture,p,TERRAIN_TEXTURE_SIZE)) {
        const points=hexPoints(p);
        g.fillStyle(TERRAIN_FILL[c.terrain],1); g.lineStyle(1,TERRAIN_LINE[c.terrain],1);
        g.fillPoints(points,true); g.strokePoints(points,true); drawTerrainPattern(g,p,c.terrain);
      }
      break;
    case 'road':
      for (const {to,role,rotation} of c.roads) {
        const bridge=c.terrain==='water';
        if (bridge && square(BOARD_ASSET_REGISTRY.overlays.bridge,p,HEX_WIDTH,rotation)) continue;
        g.lineStyle(bridge?7:role==='trunk'?6:role==='collector'?3.5:2,
          bridge?0xc2bca9:role==='trunk'?0xb5a98d:role==='collector'?0x968e7b:0x777467,1);
        g.lineBetween(p.x,p.y,(p.x+to.x)/2,(p.y+to.y)/2);
      }
      if (c.legacyRoad) {
        const {rotations,directions}=c.legacyRoad;
        if (!lod && rotations.every(r=>image(BOARD_ASSET_REGISTRY.overlays.road,p,ROAD_TEXTURE_WIDTH,ROAD_TEXTURE_HEIGHT,r))) break;
        g.lineStyle(4,0xd5b568,.78);
        if (!directions.length) g.strokeCircle(p.x,p.y,HEX_SIZE*.25);
        for (const r of directions) {
          const [x,y]=AXES[(Math.round(3*r/Math.PI)+6)%6];
          g.lineBetween(p.x,p.y,p.x+x*HEX_WIDTH*.51,p.y+y*HEX_WIDTH*.51);
        }
      }
      break;
    case 'urban':
      if (c.urban && !square(BOARD_ASSET_REGISTRY.overlays.urban,p,OVERLAY_TEXTURE_SIZE)) drawUrbanFallback(g,p);
      break;
    case 'facility-base':
      if (c.facility && !square(c.facility.asset.base,p,FACILITY_TEXTURE_SIZE)) drawFacilityFallbackBase(g,p,c.facility.type);
      if (c.checkpoint && !square(c.checkpoint.asset.base,p,FACILITY_TEXTURE_SIZE)) drawFacilityFallbackBase(g,p,'checkpoint');
      break;
    case 'facility-state':
      for (const site of [c.facility,c.checkpoint]) if (site) {
        site.asset.overlays.forEach((path,i)=>{
          if (!square(path,p,FACILITY_TEXTURE_SIZE)) {
            const fallback=site===c.facility?drawFacilityStateFallback:drawCheckpointStateFallback;
            fallback(g,p,site.asset.layers[i],i);
          }
        });
      }
      break;
    case 'fog':
      if (c.fog) {
        const points=hexPoints(p);
        g.fillStyle(0x02070b,.57); g.fillPoints(points,true);
        g.lineStyle(1,0x142b34,.75); g.strokePoints(points,true);
      }
      break;
    case 'obstacle':
      if (c.wire) {
        drawObstacleBackdrop(g,p);
        if (!square(BOARD_ASSET_REGISTRY.obstacles.barbedWire,p,OBSTACLE_TEXTURE_SIZE)) drawObstacleFallback(g,p);
      }
      break;
    case 'unit':
      for (const u of c.units) {
        if (lod) { drawUnitSilhouette(g,u.at,u); continue; }
        if (!square(u.asset.base,u.at,UNIT_TEXTURE_SIZE)) drawUnitFallback(g,u.at,u);
        u.asset.overlays.forEach((path,i)=>{
          if (!square(path,u.at,UNIT_TEXTURE_SIZE*1.12)) drawHordeMarkerFallback(g,u.at,i===1 || u.asset.isFinalHorde);
        });
      }
      break;
  }
}

export function drawTileMarkers(g:BoardGraphics, c:SceneCell) {
  const p=c.center;
  if (c.drone) {
    g.fillStyle(0x77ddff,.06); g.fillPoints(hexPoints(p),true);
    if (c.drone==='edge') { g.lineStyle(2,0x77ddff,.65); g.strokePoints(hexPoints(p),true); }
  }
  if (c.reserve) {
    const points=hexPoints(p);
    g.fillStyle(0x8b4c76,.2); g.fillPoints(points,true);
    g.lineStyle(2,0xd5799d,.72); g.strokePoints(points,true);
    g.lineStyle(1,0xd5799d,.42); g.beginPath();
    g.moveTo(p.x-HEX_SIZE*.55,p.y-HEX_SIZE*.16); g.lineTo(p.x-HEX_SIZE*.16,p.y-HEX_SIZE*.55);
    g.moveTo(p.x+HEX_SIZE*.16,p.y+HEX_SIZE*.55); g.lineTo(p.x+HEX_SIZE*.55,p.y+HEX_SIZE*.16);
    g.strokePath();
  }
}
export function drawWarning(g:BoardGraphics,c:SceneCell) {
  if (!c.warning) return;
  g.lineStyle(3,c.warning,.9); g.strokePoints(hexPoints(c.center),true);
  if (c.arrow) drawHordeEntranceArrow(g,c.center,c.arrow,c.warning);
}
export function drawSiteMarkers(g:BoardGraphics, c:SceneCell) {
  const p=c.center, f=c.facility?.markers, cp=c.checkpoint;
  if (f?.infected) { g.lineStyle(3,0xff665f,.95); g.strokeCircle(p.x,p.y,15); }
  if (f?.warning) {
    g.lineStyle(2,0xf0c867,.9);
    g.strokeTriangle(p.x,p.y-18,p.x-7,p.y-6,p.x+7,p.y-6);
  }
  if (cp) {
    const colors={active:0x8ff0d4,standby:0x79c7ff,dormant:0xc4a7f5,remnant:0xd7bd76,ruined:0xff8d82,abandoned:0x9d7f9b};
    g.lineStyle(2,colors[cp.role],.9); g.strokeCircle(p.x,p.y,20);
    if (cp.infected) { g.lineStyle(2,0xff665f,.9); g.strokeCircle(p.x,p.y,18); }
  }
}
export function drawBlocked(g:BoardGraphics,c:SceneCell) {
  if (c.blocked) { g.fillStyle(0x5299c0,.16); g.fillCircle(c.center.x,c.center.y,5); }
}
