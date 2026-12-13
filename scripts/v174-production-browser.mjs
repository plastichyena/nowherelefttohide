import {preview} from 'vite';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const server=await preview({build:{outDir:'output/v174-web'},preview:{host:'127.0.0.1',port:5186,strictPort:true}});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce',locale:'ja-JP'});
page.setDefaultTimeout(10000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
const tap=a=>page.locator('[data-action="'+a+'"]').first().tap();
const snapshot=async()=>page.evaluate(()=>JSON.stringify({storage:Object.entries(localStorage),api:window.NLTH.getApiInfo(),observation:window.NLTH.getObservation()}));
try {
 await page.goto('http://127.0.0.1:5186/');
 await page.waitForSelector('[data-action=tutorial]');
 const version=await page.evaluate(()=>{window.NLTH.reset({seed:7,mapMode:'fixed'});return window.NLTH.getApiInfo().appVersion;});
 assert.equal(version,'1.7.4');
 const before=await snapshot();
 assert.ok(!before.toLowerCase().includes('tutorial'));
 await tap('tutorial');
 await page.waitForSelector('canvas');await page.waitForTimeout(1100);
 await page.locator('[data-overlay=menu]').tap();
 await tap('tutorial-close');
 const turns=[],heading=page.locator('#statistics-heading'),turn=page.locator('[data-bind=turn]');
 for(let i=0;i<25&&!await heading.isVisible();i++) {
   const start=await turn.innerText();turns.push(start);
   await tap('end-turn');
   if(await page.locator('[data-action=end-turn-confirm]').isVisible())await tap('end-turn-confirm');
   await page.waitForFunction(prev=>{
     const skip=document.querySelector('.zombie-playback-controls:not([hidden]) button');
     if(skip)skip.click();
     return document.querySelector('#statistics-heading')||document.querySelector('[data-bind=turn]')?.innerText!==prev;
   },start);
   assert.ok(await snapshot()===before,'Bridge/storage changed after EndTurn');
 }
 const result=await heading.innerText();
 assert.match(result,/^練習 · /);
 await page.screenshot({path:'validation/v174-tutorial-ja-390-result.png'});
 await tap('title');await tap('tutorial-title');await page.waitForSelector('[data-action=tutorial]');
 assert.ok(await snapshot()===before,'Bridge/storage changed at title');
 assert.deepEqual(errors,[]);
 const evidence={browser:browser.version(),version,turns,result,bridgeAndStorageUnchanged:true,errors};
 console.log(evidence);writeFileSync('validation/v174-production.json',JSON.stringify(evidence,null,2)+'\n');
} catch(e) { console.log((await page.locator('body').innerText()).slice(-450));throw e; }
finally{await browser.close();await server.close();}
