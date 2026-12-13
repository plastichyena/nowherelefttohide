// Start Vite on 5184. Use the same browser for both halves of the comparison.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const phase = process.argv[2];
if (!['before','after'].includes(phase)) throw Error('Specify before or after');
const browser = await chromium.launch({channel:'chrome',headless:true, args:['--enable-unsafe-swiftshader']});
const dir = 'output/v174-board/' + phase;
mkdirSync(dir,{recursive:true});
const entries = [];
try {
 const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 page.on('pageerror',e=>console.error(e));
 await page.goto('http://127.0.0.1:'+(phase==='before'?5185:5184)+'/scripts/v171-browser-harness.html');
 await page.waitForFunction(()=>window.qa);
 await page.evaluate(()=>window.qa.load('ja') && null);
 await page.waitForFunction(()=>window.qa.ui.boardScene?.graphics && window.qa.ui.boardScene?.current);
 for(const index of [1,2,3]) {
   await page.evaluate(async i=>{
     const {boardFixture}=await import('/src/testing/v174-board-fixtures.ts');
     const ui=window.qa.ui;
     ui.state=boardFixture(i);
     ui.engine=null; // use the Core queries for this stage, not the initial harness engine
     ui.invalidateQueryContext();
     ui.supplyOverlay=false;
     ui.updateBoard();
   }, index);
   for(const [width,height] of [[390,844],[1280,720]]) {
     await page.setViewportSize({width,height});
     await page.waitForTimeout(200);
     for(const level of ['fit','full','area']) {
       const data=await page.evaluate(level=>{
         const {ui}=window.qa, b=ui.boardScene, c=b.cameras.main, state=ui.state;
         const bounds=b.mapBounds(state);
         const zoom=level==='fit'?Math.max(.35,Math.min(c.width/bounds.width,c.height/bounds.height)):level==='area'?1:23/60;
         c.setZoom(zoom);
         b.staticDirty=true;
         b.configureCamera(state,true,b.scale.gameSize);
         b.updateState(b.current);
         return {zoom,turn:state.turn,layerAudit:b.sceneAudit?.(),center:state.facilities.find(f=>f.type==='capital').position};
       },level);
       await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
       const name='F'+index+'-'+width+'-'+level;
       const bytes=await page.locator('.board-region canvas').screenshot({path:dir+'/'+name+'.png'});
       entries.push({name,...data,sha256:createHash('sha256').update(bytes).digest('hex')});
       console.log(name,bytes.length);
     }
   }
 }
 writeFileSync('validation/v174-board-'+phase+'.json',JSON.stringify({browser:browser.version(),entries},null,2)+'\n');
} finally { await browser.close(); }
