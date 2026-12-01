import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {expect} from 'playwright/test';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:3105').origin;
const timedPlace = process.env.TIMED_PLACE_URL && new URL(process.env.TIMED_PLACE_URL, base);
const origins = new Set([base, timedPlace?.origin]);
const out = process.env.SCREENSHOT_DIR;
const headless = process.env.HEADED !== '1';
const executablePath = process.env.CHROMIUM_PATH;
if (out) await mkdir(out, {recursive:true});
const screenshot = (target, name) => out && target.screenshot({path:join(out, name)});
const fixture={id:'qa-place',slug:'masjid-e-rahimia',name:'Masjid-e-Rahimia',lat:12.9716,lng:77.5946,type:'mosque',iqama_times:{Asr:'4:20 PM',Fajr:'5:30 AM',dhuhr:'12:15',zuhr:'12:30',jumuah:'1:30 PM'},address:'12 Old Road',status:'verified'};
const rows=[
  {id:'reviewed',kind:'new_place',status:'approved',created_at:'2026-11-30T06:00:00Z',payload:{name:'Earlier reviewed prayer room'},current_place:null},
  {id:'pending-fix',kind:'fix',place_id:fixture.id,status:'pending',created_at:'2026-11-30T04:00:00Z',current_place:fixture,payload:{place_name:fixture.name,issue:'Wrong location',address:'14 New Road',lat:'12.978222',lng:'77.601111',jamaat_asr:'16:45',jamaat_fajr:'05:30',jamaat_zuhr:'12:45',jumuah_time:'13:30',notes:'Entrance moved to 14 New Road.'}},
  {id:'pending-add',kind:'new_place',status:'pending',created_at:'2026-11-29T04:00:00Z',current_place:null,payload:{name:'QA sample prayer room',type:'prayer_room',lat:'12.981333',lng:'77.612222',parking:'yes'}},
];
let m,d,mobile,desktop,load=0,finishReverse;
const post=[],review=[];
async function wire(context) {
  await context.route('**/*', async r=>{
    const q=r.request(), pathname=new URL(q.url()).pathname;
    const origin=new URL(q.url()).origin;
    if (!origins.has(origin)) return ['GET','HEAD'].includes(q.method()) ? r.continue() : r.abort();
    if(pathname==='/api/submissions' && q.method()==='GET') {
      load++;
      if(load===1) return r.fulfill({status:503,json:{error:'QA queue unavailable'}});
      return r.fulfill({json:rows});
    }
    if(pathname==='/api/submissions' && q.method()==='POST') {
      post.push({req:q.postDataJSON(),key:q.headers()['idempotency-key']});
      if(post.length===1) return r.abort('internetdisconnected');
      return r.fulfill({json:{ok:true,id:'local-intercept-only'}});
    }
    if(pathname.startsWith('/api/submissions/') && q.method()==='PATCH') {
      review.push(q.postDataJSON());
      if(review.length===1) return r.abort('internetdisconnected');
      if(review.length===2) return r.fulfill({status:502,json:{error:'Review gateway unavailable. Try again.'}});
      const row=rows.find(item=>item.id===pathname.split('/').at(-1));
      assert.ok(row); row.status=q.postDataJSON().status;
      return r.fulfill({json:{ok:true}});
    }
    if(!['GET','HEAD'].includes(q.method())) return r.abort();
    return r.continue();
  });
  await context.route('https://nominatim.openstreetmap.org/reverse?**',async r=>{
    if (finishReverse) await finishReverse.promise;
    return r.abort('internetdisconnected');
  });
}
const stages={
 async setup() {
   m=await chromium.launch({headless,executablePath,args:['--start-maximized','--disable-webgl','--disable-gpu']});
   const c=await m.newContext({ viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block' });
   await wire(c); mobile=await c.newPage(); mobile.setDefaultTimeout(6500); const s=await c.newCDPSession(mobile);
   const browserContextId=(await s.send('Target.getTargetInfo')).targetInfo.browserContextId;
   await (await m.newBrowserCDPSession()).send('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin:base,browserContextId});
   const response=await mobile.goto(`${base}/submit`);
   const previous=response.request().redirectedFrom();
   assert.equal((await previous.response()).status(),308);
   const modes=await mobile.evaluate(async()=>({width:innerWidth,webgl:!!document.createElement('canvas').getContext('webgl'),webgl2:!!document.createElement('canvas').getContext('webgl2'),permission:(await navigator.permissions.query({name:'geolocation'})).state}));
   console.log('390px readiness:',modes, '308 ->', mobile.url());
   assert.deepEqual(modes,{width:390,webgl:false,webgl2:false,permission:'denied'});
   await expect(mobile.getByText(/Location is blocked/)).toBeVisible();
   await expect(mobile.getByText(/The map can't load on this device/)).toBeVisible();
   await expect(mobile.getByTestId('pin-status')).toHaveText('Pin not placed');
 },
 async invalid() {
   const button=mobile.getByRole('button',{name:'Add this place'});
   await expect(button).toBeDisabled();
   await mobile.getByTestId('contribution-location').getByText(/Enter coordinates instead/).click();
   await mobile.getByLabel('Latitude',{exact:true}).fill('12.981333');
   await expect(button).toBeDisabled();
   await mobile.getByLabel('Longitude',{exact:true}).fill('181');
   await expect(button).toBeDisabled();
   await mobile.locator('[data-testid="pin-status"]').scrollIntoViewIfNeeded();
   await screenshot(mobile,'390-invalid-coordinates.png');
 },
 async valid() {
   await mobile.getByLabel('Longitude',{exact:true}).fill('77.612222');
   await expect(mobile.getByTestId('pin-status')).toHaveText('Pin set');
   await expect(mobile.getByRole('button',{name:'Add this place'})).toBeEnabled();
   await mobile.getByRole('textbox',{name:'Name',exact:true}).fill('QA sample prayer room');
   await mobile.locator('select[name=type]').selectOption('prayer_room');
   await mobile.getByText(/Facilities and visitor access/).click();
   await mobile.getByLabel('Parking',{exact:true}).check();
   await mobile.getByLabel('asr',{exact:true}).fill('16:45');
   assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await mobile.getByRole('button',{name:'Add this place'}).click();
   await expect(mobile.getByText(/Could not send your submission/)).toBeVisible();
   await expect(mobile.getByRole('textbox',{name:'Name',exact:true})).toHaveValue('QA sample prayer room');
   await expect(mobile.getByLabel('asr',{exact:true})).toHaveValue('16:45');
   await expect(mobile.getByLabel('Parking',{exact:true})).toBeChecked();
   await screenshot(mobile,'390-retry.png');
 },
 async retry() {
   await mobile.getByRole('button',{name:'Add this place'}).click();
   await expect(mobile.getByText(/Your place was sent for review/)).toBeVisible();
   assert.equal(post.length,2); assert.deepEqual(post[0],post[1]); assert.ok(post[0].key);
   const {kind,payload}=post[1].req;
   assert.equal(kind,'new_place'); assert.equal(payload.name,'QA sample prayer room');
   assert.equal(payload.type,'prayer_room'); assert.equal(payload.parking,'yes'); assert.equal(payload.jamaat_asr,'16:45');
   assert.equal(Number(payload.lat),12.981333); assert.equal(Number(payload.lng),77.612222);
   console.log('Identical retry body and key; verified typed coordinates, name, type, parking and Asr.');
   await screenshot(mobile,'390-added.png');
 },
 async desktop() {
   d=await chromium.launch({headless,executablePath,args:['--start-maximized','--enable-unsafe-swiftshader']});
   const c=await d.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce',serviceWorkers:'block',geolocation:{latitude:34.52,longitude:-103.25},permissions:['geolocation']});
   await c.addInitScript(()=>{
     window.qaGeoCalls=[];
     for(const method of ['getCurrentPosition','watchPosition']){
       const original=navigator.geolocation[method].bind(navigator.geolocation);
       navigator.geolocation[method]=(...args)=>{
         window.qaGeoCalls.push(method);
         if(window.qaHoldGps && method==='getCurrentPosition'){
           window.qaFinishGps=(ok)=>ok ? args[0]({coords:{latitude:34.52,longitude:-103.25,accuracy:12}}) : args[1]({code:2});
           return;
         }
         return original(...args);
       };
     }
   });
   await wire(c); desktop=await c.newPage(); desktop.setDefaultTimeout(6500);
   await desktop.goto(`${base}/place/${fixture.slug}`); assert.equal(await desktop.evaluate(()=>innerWidth),1440);
   await expect(desktop.getByRole('heading',{level:1})).toHaveText(fixture.name);
 },
 async timings() {
   const section=desktop.locator('#jamaat-timings');
   await section.getByText('Add or confirm times',{exact:true}).click();
   await expect(section.getByTestId('contribution-location')).toHaveCount(0);
   await section.getByLabel(/^asr$/i).fill('16:45');
   await section.locator('textarea[name=notes]').fill('Asr jamaat starts at 4:45 pm.');
   await section.getByRole('button',{name:'Submit',exact:true}).click();
   await expect(section.getByText(/your correction is in the moderation queue/)).toBeVisible();
   const {kind,place_id,payload}=post.at(-1).req;
   assert.equal(kind,'fix'); assert.ok(place_id && place_id!=='qa-place');
   assert.equal(payload.issue,'Timings'); assert.equal(payload.jamaat_asr,'16:45');
   assert.equal(payload.lat,undefined); assert.equal(payload.lng,undefined);
 },
 async correction() {
   const fix=desktop.locator('#report-fix');
   await fix.getByText(/Something wrong\? Report a fix/).click();
   await fix.getByLabel('What needs correcting?').selectOption('Wrong location');
   await expect(fix.getByText(/The current pin is not a correction/)).toBeVisible();
   await expect(fix.getByTestId('pin-status')).toHaveText('Pin not placed');
   const submit=fix.getByRole('button',{name:'Submit',exact:true});
   await expect(submit).toBeEnabled();
   assert.deepEqual(await desktop.evaluate(()=>window.qaGeoCalls),[]);
   await desktop.evaluate(()=>window.qaHoldGps=true);
   await fix.getByRole('button',{name:'Use my current location'}).click();
   await expect(fix.getByRole('status').filter({hasText:'Getting your location...'})).toBeVisible();
   await expect(submit).toBeDisabled();
   await desktop.evaluate(()=>window.qaFinishGps(false));
   await expect(fix.getByText(/Could not get your location/)).toBeVisible();
   await expect(submit).toBeEnabled();
   await fix.getByText(/Enter coordinates instead/).click();
   await fix.getByLabel('Latitude',{exact:true}).fill('12.978222');
   await expect(submit).toBeDisabled();
   await fix.getByLabel('Latitude',{exact:true}).clear();
   await expect(submit).toBeEnabled();
   await fix.getByLabel('Corrected address (optional)',{exact:true}).fill('14 New Road');
   await fix.getByPlaceholder('What should be corrected? *').fill('Entrance moved to 14 New Road.');
   await submit.scrollIntoViewIfNeeded();
   await screenshot(desktop,'1440-address-only.png');
   await submit.click();
   await expect(fix.getByText(/your correction is in the moderation queue/)).toBeVisible();
   const {kind,place_id,payload}=post.at(-1).req;
   assert.equal(kind,'fix'); assert.equal(place_id,post.at(-2).req.place_id);
   assert.equal(payload.issue,'Wrong location'); assert.equal(payload.address,'14 New Road');
   assert.equal(payload.lat,undefined); assert.equal(payload.lng,undefined);
   assert.deepEqual(await desktop.evaluate(()=>window.qaGeoCalls),['getCurrentPosition']);
 },
 async gpsSuccess() {
   await desktop.goto(`${base}/place/${fixture.slug}`);
   const fix=desktop.locator('#report-fix');
   await fix.getByText(/Something wrong\? Report a fix/).click();
   await fix.getByLabel('What needs correcting?').selectOption('Wrong location');
   await fix.locator('textarea[name=notes]').fill('Correct center of the prayer room.');
   const submit=fix.getByRole('button',{name:'Submit',exact:true});
   await desktop.evaluate(()=>window.qaHoldGps=true);
   await fix.getByRole('button',{name:'Use my current location'}).click();
   await expect(submit).toBeDisabled();
   let release;
   const promise=new Promise(resolve=>{release=resolve;});
   finishReverse={promise};
   try {
     await Promise.all([
       desktop.waitForRequest(r=>r.url().startsWith('https://nominatim.openstreetmap.org/reverse?')),
       desktop.evaluate(()=>window.qaFinishGps(true)),
     ]);
     await expect(fix.getByText(/Location found/)).toBeVisible();
     await expect(submit).toBeEnabled();
     await submit.click();
     await expect(fix.getByText(/your correction is in the moderation queue/)).toBeVisible();
     const {payload}=post.at(-1).req;
     assert.equal(Number(payload.lat),34.52);
     assert.equal(Number(payload.lng),-103.25);
   } finally {
     finishReverse=null;
     release();
   }
 },
 async changed() {
   await desktop.goto(timedPlace.href);
   const section=desktop.getByTestId('jamaat-confirm');
   await section.getByRole('button',{name:'Changed',exact:true}).click();
   assert.ok(await section.getByLabel(/^fajr$/i).inputValue(),'Seed a Fajr time for Changed coverage');
   assert.equal(await desktop.evaluate(async()=>(await navigator.permissions.query({name:'geolocation'})).state),'granted');
   await section.getByLabel('What needs correcting?').selectOption('Wrong location');
   await expect(section.getByTestId('pin-status')).toHaveText('Pin not placed');
   await section.getByText(/Enter coordinates instead/).click();
   await expect(section.getByLabel('Latitude',{exact:true})).toHaveValue('');
   await expect(section.getByLabel('Longitude',{exact:true})).toHaveValue('');
   assert.deepEqual(await desktop.evaluate(()=>window.qaGeoCalls),[]);
   await desktop.evaluate(()=>window.qaHoldGps=true);
   const submit=section.getByRole('button',{name:'Submit',exact:true});
   await expect(submit).toBeEnabled();
   await section.getByRole('button',{name:'Use my current location'}).click();
   await expect(submit).toBeDisabled();
   await section.getByLabel('Latitude',{exact:true}).fill('12.978222');
   await expect(submit).toBeDisabled();
   await section.getByLabel('Longitude',{exact:true}).fill('77.601111');
   await expect(submit).toBeEnabled();
   await desktop.evaluate(()=>window.qaFinishGps(true));
   await expect(section.getByLabel('Latitude',{exact:true})).toHaveValue('12.978222');
   await expect(section.getByLabel('Longitude',{exact:true})).toHaveValue('77.601111');
   await expect(section.getByTestId('pin-status')).toHaveText('Pin set');
   await expect(section.getByText('Getting your location...', {exact:true})).toHaveCount(0);
   await section.getByLabel('Latitude',{exact:true}).clear();
   await section.getByLabel('Longitude',{exact:true}).clear();
   await expect(submit).toBeEnabled();
   await section.getByLabel('Corrected address (optional)',{exact:true}).fill('14 New Road');
   await section.locator('textarea[name=notes]').fill('Entrance relocated to 14 New Road.');
   await section.getByRole('button',{name:'Submit',exact:true}).click();
   await expect(section.getByText(/your correction is in the moderation queue/)).toBeVisible();
   assert.deepEqual(await desktop.evaluate(()=>window.qaGeoCalls),['getCurrentPosition']);
   const {kind,place_id,payload}=post.at(-1).req;
   assert.equal(kind,'fix'); assert.ok(place_id);
   assert.equal(payload.issue,'Wrong location'); assert.equal(payload.address,'14 New Road');
   for(const k of ['lat','lng','jamaat_asr','jamaat_fajr','jumuah_time']) assert.equal(payload[k],undefined, k);
   console.log('Zero automatic GPS calls; manual GPS blocked submission; typed coordinates won over late GPS; no coordinates or unchanged times posted after clearing the typed pair.');
 },
 async queue() {
   await desktop.goto(`${base}/admin`);
   await desktop.locator('main > section').first().getByLabel('Admin token',{exact:true}).fill('local-intercept-only');
   const loadBtn=desktop.getByRole('button',{name:'Load queue'});
   await loadBtn.click();
   await expect(desktop.locator('main > section').first().getByRole('alert')).toHaveText('Could not load queue. Try again.');
   await loadBtn.click();
   const cards=desktop.getByTestId('queue-card');
   await expect(cards).toHaveCount(2);
   await expect(desktop.getByText('Earlier reviewed prayer room')).toHaveCount(0);
   await desktop.getByLabel('Show').selectOption('all');
   await expect(cards).toHaveCount(3);
   await desktop.getByLabel('Show').selectOption('pending');
   const card=cards.filter({hasText:'Masjid-e-Rahimia'});
   await expect(card.getByRole('row',{name:/Street \/ landmark/})).toHaveText(/12 Old Road.*14 New Road/);
   await expect(card.getByRole('row',{name:/asr jamaat/})).toHaveText(/16:20.*16:45/);
   await expect(card.getByRole('row',{name:/zuhr jamaat/})).toHaveText(/12:15.*12:45/);
   await expect(card.getByRole('row',{name:/fajr jamaat|jumu.ah/i})).toHaveCount(0);
   await expect(card.getByRole('row',{name:/Latitude/i})).toHaveText(/12.9716.*12.978222/);
   await card.getByText('Suggested map pin (12.978222, 77.601111)',{exact:true}).click();
   await expect(card.getByTestId('place-pin')).toBeVisible();
   await expect(card.getByTestId('coords')).toHaveText('12.978222, 77.601111');
   await card.scrollIntoViewIfNeeded();
   await screenshot(card,'1440-moderation-diff.png');
 },
 async reviews() {
   const cards=desktop.getByTestId('queue-card'), card=cards.filter({hasText:'Masjid-e-Rahimia'});
   const queue=desktop.locator('main > section').first();
   const alert=queue.getByRole('alert');
   const token=queue.getByLabel('Admin token',{exact:true});
   const loadQueue=queue.getByRole('button',{name:'Load queue',exact:true});
   for (const [action,message,image] of [
     ['Approve','Could not save review. Check your connection and try again.','1440-review-network-failure.png'],
     ['Reject','Review gateway unavailable. Try again.','1440-review-failure.png'],
   ]) {
     await expect(card.getByTestId('place-pin')).toBeVisible();
     await card.getByRole('button',{name:action,exact:true}).click();
     await expect(alert).toHaveText(message);
     await Promise.all([alert,token,loadQueue].map(expectUnobscured));
     await expect(cards).toHaveCount(2);
     await expect(card.getByText('pending',{exact:true})).toBeVisible();
     await expect(card.getByRole('button',{name:action,exact:true})).toBeEnabled();
     await screenshot(desktop,image);
     // Mouse coordinates deliberately avoid locator.click() scrolling hidden controls into view.
     const y=await desktop.evaluate(()=>scrollY);
     await clickViewportCenter(desktop,token);
     await expect(token).toBeFocused();
     const before=load;
     await Promise.all([
       desktop.waitForResponse(r=>r.url()===`${base}/api/submissions` && r.request().method()==='GET' && r.ok()),
       clickViewportCenter(desktop,loadQueue),
     ]);
     assert.equal(load,before+1);
     assert.equal(await desktop.evaluate(()=>scrollY),y,'Queue controls must work without another scroll');
     await expect(alert).toHaveCount(0);
     console.log(`${action} failure: alert, token and Load queue were unobscured; both controls worked without scrolling.`);
   }
   assert.deepEqual(review,[{status:'approved'},{status:'rejected'}]);
 },
 async rereview() {
   const cards=desktop.getByTestId('queue-card'), card=cards.filter({hasText:'Masjid-e-Rahimia'});
   await card.getByRole('button',{name:'Reject',exact:true}).click();
   await expect(cards).toHaveCount(1);
   await desktop.getByLabel('Show').selectOption('rejected');
   await expect(card.getByText('rejected',{exact:true})).toBeVisible();
   await expect(card.getByRole('button',{name:'Reject',exact:true})).toBeDisabled();
   await expect(card.getByRole('button',{name:'Approve',exact:true})).toBeEnabled();
   await card.getByRole('button',{name:'Approve',exact:true}).click();
   await expect(cards).toHaveCount(0);
   await desktop.getByLabel('Show').selectOption('approved');
   await expect(card.getByText('approved',{exact:true})).toBeVisible();
   await expect(card.getByRole('button',{name:'Reject',exact:true})).toBeEnabled();
   await expect(card.getByRole('button',{name:'Approve',exact:true})).toBeDisabled();
   assert.deepEqual(review.slice(2),[{status:'rejected'},{status:'approved'}]);
   assert(await desktop.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 },
};

async function expectUnobscured(target) {
  await expect.poll(() => target.evaluate(el => {
    const {left,top,width,height,bottom} = el.getBoundingClientRect();
    const header = document.querySelector('body > header')?.getBoundingClientRect();
    return top >= Math.max(0,header?.bottom ?? 0) && bottom <= innerHeight
      && el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  })).toBe(true);
}

async function clickViewportCenter(page,target) {
  const box=await target.boundingBox();
  assert.ok(box,'Expected a rendered control');
  await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
}

// Interactive mode uses the same assertions, but allows a recorder to cue each stage.
const commands = process.env.INTERACTIVE === '1'
  ? createInterface({input:process.stdin})
  : Object.keys(stages);
try {
  for await (const input of commands) {
    const command=input.trim();
    if(command==='quit') break;
    if(command==='changed' && !timedPlace) {
      console.log('SKIP Changed: set TIMED_PLACE_URL to a local listing with a Fajr timetable');
      continue;
    }
    await stages[command]();
    console.log(`PASS ${command}`);
  }
} finally {
  await m?.close();
  await d?.close();
}
