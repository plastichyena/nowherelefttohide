// Playwright, a local Vite server on port 5184, and a fresh browser context per case.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const measurements=[],events=[],errors=[];
const all=['ja','en'].flatMap(locale=>[[390,844],[360,740],[1280,720]].map(([width,height])=>({locale,width,height})));
async function run({locale,width,height}) {
 const name=locale+'-'+width;
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
 page.on('pageerror',e=>errors.push(name+': '+e.message));
 page.setDefaultTimeout(12000);
 const target='http://127.0.0.1:5184/scripts/v171-browser-harness.html';
 const wait=()=>page.waitForFunction(()=>window.qa);
 const ready=async()=>{
   await page.waitForFunction(()=>window.qa.ui.boardScene?.current && window.qa.ui.boardScene?.graphics);
   await page.waitForTimeout(350);
 };
 const tap=async selector=>{
   const control=page.locator(selector.startsWith('.')||selector.startsWith('[')?selector:'[data-action="'+selector+'"]').first();
   await control.tap();
 };
 const saved=()=>page.evaluate(()=>({hasSave:window.qa.ui.store.hasSave(),keys:Object.fromEntries(Object.entries(localStorage).sort())}));
 const state=()=>page.evaluate(()=>{const u=window.qa.ui;return {index:u.tutorial?.index,status:u.tutorial?.status,guide:u.tutorial?.guide,done:u.tutorial?.done,mode:u.navMode,sheet:u.sheetState,selection:u.selection,turn:u.state?.turn};});
 const shot=async tag=>page.screenshot({path:'validation/v174-tutorial-'+name+'-'+tag+'.png'});
 const step=async i=>{await page.waitForFunction(i=>window.qa.ui.tutorial?.index===i,i);};
 const next=async i=>{
   await page.waitForFunction(i=>window.qa.ui.tutorial?.done || window.qa.ui.tutorial?.index>i,i);
   if (await page.locator('[data-action=tutorial-advance]').isVisible()) await tap('tutorial-advance');
   if(i<6)await step(i+1);
 };
 const pt=async position=>{
   const {x,y}=await page.evaluate(p=>window.qa.point(p||window.qa.ui.tutorialLocation()),position);
   await page.touchscreen.tap(x,y);
   await page.waitForTimeout(100);
 };
 const measure=async stage=>{
   const m=await page.evaluate(stage=>{
     const one=s=>document.querySelector(s);
     const u=window.qa.ui,board=one('.board-region')?.getBoundingClientRect();
     const box=one('.tutorial-band, .tutorial-badge')||one('.title-card');
     const rect=box.getBoundingClientRect();
     const visible=e=>e.getClientRects().length>0;
     const buttons=Array.from(document.querySelectorAll('[data-tutorial] button, .tutorial-card button, .title-card button, .upper-overlay button, .supply-toggle, [data-unit-context-ui] button')).filter(visible);
     const conflicts=board?Array.from(document.querySelectorAll('.supply-toggle, [data-unit-context-ui], .upper-overlay, .resource-accordion-panel, .bottom-sheet, .bottom-nav, .modal-card')).filter(visible).filter(e=>{
       const b=e.getBoundingClientRect();
       return b.top<rect.bottom && b.bottom>rect.top && b.left<rect.right && b.right>rect.left;
     }).map(e=>e.className):[];
     const contents=[box,...box.querySelectorAll('*')].filter(visible);
     const instruction=one('.tutorial-instruction');
     const context=one('[data-unit-context-ui]')?.getBoundingClientRect();
     return {stage,index:u.tutorial?.index,mode:u.navMode,sheet:u.sheetState,guide:u.tutorial?.guide,selection:u.selection?.kind,
       boardHeight:board?.height,boardTop:board?.top,ratio:board?board.height/innerHeight:null,
       width:rect.width,height:rect.height,badge:box.classList.contains('tutorial-badge'),detail:box.classList.contains('is-detailed'),
       textLines:instruction?Math.round(instruction.getBoundingClientRect().height/parseFloat(getComputedStyle(instruction).lineHeight)):0,
       minText:Math.min(...contents.map(e=>parseFloat(getComputedStyle(e).fontSize))),
       minTap:Math.min(...buttons.map(e=>Math.min(e.getBoundingClientRect().width,e.getBoundingClientRect().height))),
       rightOverflow:Math.max(document.documentElement.scrollWidth-innerWidth,...contents.map(e=>e.scrollWidth-e.clientWidth),...buttons.flatMap(e=>[e.getBoundingClientRect().right-innerWidth,-e.getBoundingClientRect().left])),
       bottomOverflow:Math.max(...buttons.filter(e=>!e.closest('.modal-card,.upper-overlay')).map(e=>e.getBoundingClientRect().bottom-innerHeight),0),
       conflicts,contextClearance:context?context.top-rect.bottom:null,live:one('[data-tutorial-live]')?.getAttribute('aria-live'),
       animation:one('.tutorial-target')?getComputedStyle(one('.tutorial-target')).animationName:null};
   },stage);
   measurements.push({name,...m});
   const failures=[];
   if(m.boardHeight) {
     if(m.boardTop>140||m.height>(m.detail?Math.min(m.boardHeight*.45,240):72)+.02||m.textLines>2)failures.push('dimensions');
     if(m.conflicts.length || (!m.badge && m.contextClearance!==null && m.contextClearance<7.9)) failures.push('overlap');
     if(width===390 && ((stage==='start'&&m.ratio<.55) || (stage==='menu'&&m.ratio<.45))) failures.push('ratio');
     if(m.live!=='polite'||(m.animation && m.animation!=='none')) failures.push('accessibility');
   }
   if(m.minText<11 || m.minTap<44 || m.rightOverflow>1 || m.bottomOverflow>1) failures.push('controls');
   if(failures.length) {console.log(name,stage,failures,m);errors.push(name+' '+stage+' '+failures.join(','));}
 };
 const recap=async()=>{
   await tap('help');await tap('tutorial-recap');
   assert.equal(await page.locator('[data-modal=tutorial-recap] h3').count(),7);
   assert.equal(await page.locator('[data-modal=tutorial-recap] button').count(),1);
   await tap('dismiss-modal');
 };
 const menu=()=>tap('[data-overlay=menu]');
 const practice=async()=>{await tap('tutorial');await ready();await step(0);};
 try{
   await page.goto(target);await wait();
   await page.evaluate(locale=>{
     const {GameEngine,createDefaultConfig,ui}=window.qa;
     const s=new GameEngine(1547,createDefaultConfig({mapMode:'fixed'})).getState();
     if(!ui.store.save(s).ok)throw Error('main save');
     localStorage.setItem('nowhere-left-to-hide:locale',locale);
     localStorage.setItem('unrelated','retained');
     ui.locale=locale;ui.showTitle();
   },locale);
   const before=await saved();
   await measure('title');
   if(width===360)await shot('title');
   if(width===390)await recap();
   await practice();
   assert.deepEqual(await saved(),before);
   assert.equal(await page.locator('[data-modal]').count(),0);
   assert.deepEqual(await page.evaluate(()=>{const s=window.qa.ui.state;return [s.config.scenarioId,s.config.mapMode,s.seed,s.turn]}),['una','fixed',1,1]);
   await measure('start');
   await tap('tutorial-details');await measure('details-1');
   await page.keyboard.press('Escape');
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'tutorial-details');
   await tap('tutorial-details');await tap('tutorial-focus');
   assert.equal((await state()).selection,null);
   await page.locator('[data-nav=domestic]').focus();
   await page.evaluate(()=>window.qa.ui.updateView());
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.nav),'domestic');
   await menu();await measure('upper-menu');
   assert.equal(await page.locator('[data-upper-overlay] button:disabled').count(),4);
   assert.equal(await page.locator('.more-menu').getAttribute('data-pending'),'false');
   assert.match(await page.locator('[data-upper-overlay]').innerText(),locale==='ja'?/保存できません/:/cannot be saved|can't be saved/i);
   if(width===390) {await recap();await menu();}
   await tap('tutorial-badge');await measure('restored');
   await tap('tutorial-details');await tap('tutorial-list');await measure('list');
   await tap('tutorial-badge');
   assert.equal(await page.locator('[data-modal]').count(),0);
   if(width===390)await shot('board');
   await pt();
   assert.match(await page.locator('[data-tutorial-live]').textContent(),locale==='ja'?/州都.*食料/:/Capital.*Food/i);
   await next(0);await measure('workers');
   await pt();await page.locator('[data-action=open-panel][data-section=population]').tap();
   await measure('workers-badge');
   const slider=page.locator('[data-worker-slider]');
   await slider.scrollIntoViewIfNeeded();
   const sliderBox=await slider.boundingBox();
   await slider.tap({position:{x:sliderBox.width*.88,y:sliderBox.height/2}});
   await tap('assign-workers');
   await next(1);
   await tap('tutorial-badge');await measure('power');
   await tap('[data-action=open-panel][data-section=power]');
   await tap('toggle-power-supply');
   assert.equal((await state()).done,false);
   await tap('[data-resource=food][data-action=toggle-resource]');
   await measure('food');
   await tap('[data-resource=food][data-action=toggle-resource]');
   await tap('toggle-power-supply');
   await next(2);
   await tap('tutorial-badge');await measure('health');
   await tap('[data-nav=domestic]');
   await measure('domestic');
   await tap('[data-section=forecast][data-action=toggle-overview]');
   await next(3);
   await tap('[data-nav=map]');
   await page.waitForTimeout(400);await measure('move');
   await tap('tutorial-details');await tap('tutorial-focus');await page.waitForTimeout(250);
   await pt();await measure('menu');
   await tap('tutorial-details');await measure('menu-with-details');await tap('tutorial-details');
   await tap('unit-mode-move');await page.waitForTimeout(200);
   const destination=await page.evaluate(()=>{
     const {ui,point}=window.qa;
     const actions=ui.legalActions().filter(a=>a.type==='Move'&&a.unitId===ui.selection.id);
     return actions.find(a=>{
       const {x,y}=point(a.destination);
       return document.elementFromPoint(x,y)?.tagName==='CANVAS';
     })?.destination;
   });
   assert.ok(destination,'reachable visible Move');
   await pt(destination);await measure('confirm');
   await tap('tutorial-details');await measure('confirm-with-details');await tap('tutorial-details');
   if(width===390)await shot('move');
   await tap('confirm-move');await next(4);await measure('priority');
   await tap('[data-nav=domestic]');
   if(!(await state()).done)await tap('[data-section=crisis][data-action=toggle-overview]');
   await next(5);
   await tap('[data-nav=map]');await measure('endTurn');
   await tap('end-turn');
   if(await page.locator('[data-action=end-turn-confirm]').isVisible()) {
     await measure('confirm-end');
     await tap('end-turn-confirm');
   }
   await page.waitForFunction(()=>!window.qa.ui.turnPlayback.active,null,{timeout:45000});
   await page.waitForSelector('[data-modal=tutorial-complete]');
   await measure('complete');
   assert.equal((await state()).turn,2);
   assert.deepEqual((await state()).status,Array(7).fill('done'));
   assert.deepEqual(await saved(),before);
   if(width===390)await shot('complete');
   await tap('tutorial-close');await measure('free-practice');
   assert.equal((await state()).guide,'closed');
   await tap('tutorial-badge');await tap('tutorial-resume');
   await menu();await tap('tutorial-close');
   assert.equal((await state()).guide,'closed');
   await menu();await tap('tutorial-resume');
   assert.equal((await state()).guide,'open');
   await menu();await tap('tutorial-leave');await tap('tutorial-cancel');
   assert.equal((await state()).turn,2);
   await menu();await tap('tutorial-leave');await tap('tutorial-title');
   assert.deepEqual(await saved(),before);
   assert.ok(await page.locator('[data-action=continue]').isEnabled());
   console.log(name,'seven tap steps passed');
   await practice();
   for(let i=0;i<7;i++) {
     await step(i);await measure('standard-'+i);
     await tap('tutorial-details');await measure('details-'+i);
     if(i===2&&width===360)await shot('details');
     if(i===1){
       await tap('tutorial-list');
       assert.equal(await page.locator('.tutorial-row').count(),7);
       await tap('[data-index="0"][data-action=tutorial-jump]');await step(0);
       await tap('tutorial-details');await tap('tutorial-skip');await step(1);
       const progress=await state();
       await menu();await tap('toggle-language');await ready();
       assert.deepEqual(await state(),progress);
       if(await page.locator('[data-upper-overlay]').isHidden())await menu();
       await tap('toggle-language');await ready();
       if(await page.locator('[data-upper-overlay]').isVisible())await tap('tutorial-badge');
       await tap('tutorial-details');
     }
     await tap('tutorial-skip');
   }
   assert.deepEqual((await state()).status,Array(7).fill('skipped'));
   await tap('tutorial-start');
   assert.ok(await page.locator('.scenario-select').isVisible());
   assert.deepEqual(await saved(),before);
   if(width===390){
     await page.reload();await wait();await practice();
     await tap('tutorial-details');await tap('tutorial-list');
     await tap('[data-index="6"][data-action=tutorial-jump]');await step(6);
     await tap('tutorial-details');await tap('tutorial-skip');await tap('tutorial-title');
     await practice();await page.reload();await wait();
     assert.ok(await page.locator('.title-card').isVisible());
     assert.deepEqual(await saved(),before);
     await tap('continue');await ready();
     assert.equal(await page.locator('[data-tutorial]').count(),0);
     assert.equal((await state()).turn,1);
     await menu();await recap();
     await page.reload();await wait();
     await tap('new-game');await tap('[data-scenario=una]');
     await page.locator('[data-form=scenario] input[name=seed]').fill('1');
     await page.locator('[data-form=scenario] button[type=submit]').tap();
     await page.locator('.modal-card .primary-button').first().tap();
     await ready();
     const guide=page.locator('[data-modal=guide]');
     assert.match(await guide.innerText(),locale==='ja'?/チュートリアル/:/Tutorial/);
     await tap('guide-close');
     assert.equal(await page.evaluate(()=>localStorage.getItem('nowhere-left-to-hide:guide:v1')),'seen');
     assert.equal(await page.locator('[data-tutorial]').count(),0);
     assert.notDeepEqual((await saved()).keys[Object.keys(before.keys).find(k=>k.includes('auto-save'))],before.keys[Object.keys(before.keys).find(k=>k.includes('auto-save'))]);
   }
   events.push(name);
   console.log(name,'routes passed');
 }catch(error){
   console.error(name,await state(),String(error).slice(0,850));
   await page.screenshot({path:'output/v174-tutorial-'+name+'-error.png'});
   throw error;
 } finally {await page.close();}
}
try {
 for(const entry of all)if(!process.argv[2]||process.argv.includes(entry.locale+'-'+entry.width))await run(entry);
 console.log('errors',errors);
 writeFileSync(process.argv[2]?'output/v174-ui-partial.json':'validation/v174-tutorial.json',JSON.stringify({browser:browser.version(),events,errors,measurements},null,2)+'\n');
 assert.deepEqual(errors,[]);
} finally {await browser.close();}
