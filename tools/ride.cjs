// Starts the player in every vehicle through the deploy strip, with pictures in /tmp.   [PORT=5230] node tools/ride.cjs [width] [height] [mapid] [touch 0/1]
const { chromium } = require('playwright');
const [,, vw='960', vh='540', map='island', touch='0']=process.argv, tag=`${vw}${touch==='1'?'t':''}-${map}`;
(async()=>{ const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const c=await b.newContext({viewport:{width:+vw,height:+vh},hasTouch:touch==='1',isMobile:touch==='1'}); const p=await c.newPage(); p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto(`http://localhost:${process.env.PORT||5230}/?noauto&fresh&mapid=${map}`); await p.waitForFunction(()=>window.__game&&document.querySelector('.hplay'),null,{timeout:60000}); await p.waitForTimeout(1500);
await p.evaluate(()=>{window.__save().tut=true; document.querySelector('.hplay').click()}); await p.waitForTimeout(1500);
const step=(s)=>p.evaluate((s)=>{const g=window.__game(); const u=g._u||g.update; for(let i=0;i<s*30;i++) u.call(g,1/30);},s);
await step(12);
const st=()=>p.evaluate(()=>window.__game().vehicleSpawns().map(o=>{const v=o.veh;return `${o.label}:${o.ok?'ok':o.why}${v.driver?' by '+v.driver.name:''}`}).join(', '));
console.log(tag,await st());
for(const kind of ['jet','heli','tank','buggy','boat']){
 await p.evaluate(()=>{const g=window.__game(); if(g.player.alive) g.redeploy();}); 
 await p.waitForTimeout(700); await step(3.5); await p.waitForTimeout(700);
 const btn=await p.evaluate((k)=>{const g=window.__game(),o=g.vehicleSpawns().find(o=>o.veh.spec.kind===k); if(!o) return 'none'; const b=document.querySelector(`.rides [data-pi="${o.key}"]`); if(!b) return 'nobtn'; if(b.classList.contains('off')) return 'off '+o.why; b.click(); return 'click'},kind);
 if(kind==='jet') await p.screenshot({path:`/tmp/v-${tag}-strip.png`,timeout:60000});
 if(btn!=='click'){console.log(kind,btn);continue;}
 await p.evaluate(()=>document.querySelector('.sgo').click()); await p.waitForTimeout(500);
 const r=()=>p.evaluate(()=>{const g=window.__game(),v=g.player.vehicle;return v?{k:v.spec.kind,air:v.air,y:+v.pos.y.toFixed(1),x:+v.pos.x.toFixed(),z:+v.pos.z.toFixed(),sp:+v.speed.toFixed(),hp:v.hp|0}:'alive '+g.player.alive});
 const a=await r(); if(typeof a==='string') console.log('  key',await p.evaluate(()=>window.__game().playerSpawnPoint), await st()); await p.screenshot({path:`/tmp/v-${tag}-${kind}.png`,timeout:60000}); await step(2); console.log(kind,JSON.stringify(a),'after 4 s',JSON.stringify(await r()));
}
await b.close();})();
