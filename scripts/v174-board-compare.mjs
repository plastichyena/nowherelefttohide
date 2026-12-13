import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({channel:'chrome',headless:true});
const report=[];
const compare=process.argv.includes('--public');
const threshold={absoluteChannel:4, pixelsFraction:.001};
try {
 const page=await browser.newPage();
 const before=JSON.parse(readFileSync('validation/v174-board-before.json'));
 const after=JSON.parse(readFileSync('validation/v174-board-after.json'));
 assert.equal(after.browser,before.browser);
 for (const {name,layerAudit,zoom} of after.entries) {
   assert.ok(layerAudit.match);
   const [id,width,kind]=name.split('-');
   if (compare && (width!=='1280'||kind==='fit')) continue;
   const inputs=compare?['after/'+name,'public-final/'+id+'-'+kind]:['before/'+name,'after/'+name];
   const {image,...stats}=await page.evaluate(async({inputs,compare,threshold})=>{
     const [left,right]=await Promise.all(inputs.map(async url=>{const i=new Image();i.src=url;await i.decode();return i;}));
     const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
     canvas.width=left.width;canvas.height=left.height;
     if (compare) {
       // Align on the capital and preserve source pixels. Clip both to the common viewport.
       const w=Math.min(left.width,right.width-52),h=Math.min(left.height,right.height-80);
       canvas.width=2*w+4;canvas.height=h;
       ctx.fillStyle='#77ddff';ctx.fillRect(0,0,canvas.width,h);
       ctx.drawImage(left,Math.floor((left.width-w)/2),Math.floor((left.height-h)/2),w,h,0,0,w,h);
       ctx.drawImage(right,Math.floor((right.width-w+20)/2),Math.floor((right.height-h+32)/2),w,h,w+4,0,w,h);
       return {image:canvas.toDataURL()};
     }
     if (left.width!==right.width||left.height!==right.height) throw Error('different canvas sizes');
     ctx.drawImage(left,0,0);const a=ctx.getImageData(0,0,left.width,left.height);
     ctx.drawImage(right,0,0);const b=ctx.getImageData(0,0,left.width,left.height);
     let max=0,changed=0,above=0;
     for(let i=0;i<a.data.length;i+=4) {
       let d=0;
       for(let j=i;j<i+3;j++) {const delta=Math.abs(a.data[j]-b.data[j]); d=Math.max(d,delta);a.data[j]=Math.min(255,delta*12);}
       max=Math.max(max,d);if(d)changed++;if(d>threshold.absoluteChannel)above++;
     }
     ctx.putImageData(a,0,0);
     return {max,changed,above,pixels:left.width*left.height,image:canvas.toDataURL()};
   },{inputs:inputs.map(f=>'data:image/png;base64,'+readFileSync('output/v174-board/'+f+'.png').toString('base64')),compare,threshold});
   const target=compare?'validation/v174-board-'+id+'-'+kind:'output/v174-board/diff-'+name;
   writeFileSync(target+'.png',Buffer.from(image.split(',')[1],'base64'));
   report.push({name,zoom,...stats});
 }
 if(!compare) {
   writeFileSync('validation/v174-board-diff.json',JSON.stringify({threshold,report},null,2)+'\n');
   console.table(report);
   assert.ok(report.every(r=>r.above<=r.pixels*threshold.pixelsFraction));
 }
} finally {await browser.close();}
