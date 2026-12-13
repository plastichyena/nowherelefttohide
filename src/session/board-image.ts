import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, linkSync, lstatSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARD_IMAGE_RENDERER_VERSION } from '../core/versions';
import { ImageLimit, renderBoard, type Frame, type BoardView } from '../render/board-raster';
import hashes from '../render/board-hashes.json';
import { SessionError } from './types';
import { assertSafeInputFile, assertSafeOutputPath, createSafePathRoot, ensureSafeOutputDirectory } from './safe-path';
import type { PublicBoardFrame } from '../ui/publicBoard';

export interface ImageRequest {view:BoardView; frame:Frame}
const invalid=(message:string):never=>{throw new SessionError('invalid_cli_argument',message);};
export const CENTER_ERROR='--center must be two integers Q,R on the map';
export function imageRequest(options:Map<string,string>):ImageRequest {
  const view=options.get('--view')??'current', kind=options.get('--frame')??'full';
  const center=options.get('--center'), radius=options.get('--radius')??'8';
  if(view!=='current' && view!=='turn-start') return invalid('--view must be current or turn-start');
  if(kind!=='full' && kind!=='area') return invalid('--frame must be full or area');
  if(kind==='full') {
    if(center!==undefined || options.has('--radius')) return invalid('--center and --radius are only valid with --frame=area');
    return {view,frame:{kind}};
  }
  if(!center) return invalid('--frame=area requires --center=Q,R');
  const [q,r]=center.split(',').map(Number);
  if(!/^-?\d+,-?\d+$/u.test(center) || !Number.isSafeInteger(q)|| !Number.isSafeInteger(r)) return invalid(CENTER_ERROR);
  if(!/^\d+$/u.test(radius)||Number(radius)<3||Number(radius)>12) return invalid('--radius must be an integer from 3 to 12');
  return {view,frame:{kind,center:{q,r},radius:Number(radius)}};
}
const digest=(data:Uint8Array)=>createHash('sha256').update(data).digest('hex');
function readAsset(path:string) {
  const here=dirname(fileURLToPath(import.meta.url));
  const base=existsSync(join(here,'PORTABLE_PACKAGE.json'))?join(here,'assets/board'):resolve(here,'../../public/assets/board');
  const expected=(hashes as Record<string,string>)[path];
  if(!expected) throw Error('Unknown asset');
  const file=assertSafeInputFile(createSafePathRoot(base),path);
  if(lstatSync(file).size>1024*1024) throw Error('Oversize asset');
  const bytes=readFileSync(file);
  if(digest(bytes)!==expected) throw Error('Board asset checksum mismatch');
  return bytes;
}

interface ImageIO {
  readAsset:typeof readAsset | ((path:string)=>Uint8Array);
  render:typeof renderBoard;
  write:(fd:number,data:Uint8Array)=>void;
}
const defaultIO:ImageIO={readAsset, render:renderBoard, write:(fd,data)=>writeFileSync(fd,data)};

function publish(file:string, root:string, bytes:Uint8Array, write:ImageIO['write']):boolean {
  const rel=relative(resolve(root),file);
  if (!isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+sep)) throw new SessionError('unsafe_path','Cannot write a board image inside the Session Store');
  let parent=dirname(file);
  while(!existsSync(parent)) {
    if(dirname(parent)===parent) throw Error('Missing drive');
    parent=dirname(parent);
  }
  const safe=createSafePathRoot(parent);
  ensureSafeOutputDirectory(safe,dirname(file));
  const pending=assertSafeOutputPath(safe,file+'.pending');
  const existing=()=>{
    assertSafeOutputPath(safe,file);
    const stat=lstatSync(file,{throwIfNoEntry:false});
    if(!stat) return false;
    if(stat.isFile() && stat.size===bytes.length && readFileSync(assertSafeInputFile(safe,file)).equals(bytes)) return true;
    throw new SessionError('output_exists','Refusing to overwrite a different file at '+file);
  };
  if(existing()) return true;
  const fd=openSync(pending,'wx');
  try {
    try {write(fd,bytes); fsyncSync(fd);} finally {closeSync(fd);}
    // Node rename replaces an existing destination on both target OSes. A
    // same-directory hard link publishes the complete inode atomically with
    // no replacement, even if a competing writer wins after the first check.
    try {linkSync(pending,file);}
    catch(error) {
      if((error as NodeJS.ErrnoException).code==='EEXIST' && existing()) return true;
      throw error;
    }
    return false;
  } finally {unlinkSync(pending);}
}

export function writeBoardImage(sessionId:string,root:string,request:ImageRequest,
  projection:{frame:PublicBoardFrame;revision:number;sourceRevision:number},out?:string, overrides?:Partial<ImageIO>) {
  const {view,frame}=request, {frame:board,revision,sourceRevision}=projection;
  const io={...defaultIO,...overrides};
  if(frame.kind==='area' && !board.map.tiles.some(t=>t.q===frame.center.q && t.r===frame.center.r)) return invalid(CENTER_ERROR);
  const suffix=frame.kind==='full'?'':'-q'+frame.center.q+'r'+frame.center.r+'x'+frame.radius;
  const filename=sessionId+'-r'+sourceRevision+'-'+view+'-'+frame.kind+suffix+'.png';
  const path=resolve(out??join('output/board-images',sessionId,filename));
  let rendered;
  try { rendered=io.render(board,view,sourceRevision,frame,io.readAsset); }
  catch(error) {
    if (error instanceof ImageLimit) throw new SessionError('board_image_too_large','The image would exceed '+error.message);
    throw new SessionError('board_image_render_failed','Board image rendering failed; the Session is unchanged');
  }
  const {png,width,height,coordinates,drawn,zoom,lod,warnings}=rendered;
  const sha256=digest(png);
  let reused;
  try { reused=publish(path,root,png,io.write); }
  catch(error) {
    if(error instanceof SessionError) throw error;
    throw new SessionError('board_image_write_failed','Could not write the board image; nothing was saved and the Session is unchanged');
  }
  return {
    ok:true, command:'board-image', sessionId, revision,
    source:{view,revision:sourceRevision,turn:board.observation.turn,gameOver:board.observation.gameOver}, frame,
    image:{path,mediaType:'image/png',width,height,bytes:png.length,sha256,reused}, coordinates,drawn,
    renderer:{version:BOARD_IMAGE_RENDERER_VERSION,zoom,lod},warnings,
    assetLicense:'Board artwork: CC BY-NC 4.0. See ASSETS_LICENSE.md.',
  };
}
