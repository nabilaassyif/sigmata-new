import { chromium } from 'playwright';
import { readFile, writeFile, rename, mkdir, mkdtemp } from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {submitComplaint} from './submit.ts';
import {lifecycle} from './lifecycle.ts';
import {extension} from './technical.ts';
import {extra} from './extras.ts';
import {moveTo,nativeCapture,startNative} from './native.ts';

const read = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
const accounts = await read('../qa/fixtures/qa_accounts.json');
const fixtureClient = await readFile('../qa/scripts/qa_client.py', 'utf8');
const password = process.env.QA_USER_PASS ?? fixtureClient.match(/QA_USER_PASS", "([^"]+)"/)?.[1];
assert(password, 'Synthetic QA password unavailable');
const plan = await read('RECORDING_PLAN.json');
const browser=await chromium.launch(nativeCapture ? {
  headless:false, executablePath:process.env.SIGMATA_CHROMIUM,
  args:['--kiosk','--window-position=0,0','--window-size=1920,1080','--disable-background-networking','--no-first-run']
} : {channel:'msedge',args:['--disable-background-networking']});
for (const path of ['recordings','screenshots','evidence','evidence/attempts']) await mkdir(path,{recursive:true});
const selected = new Set(process.argv.slice(2));
for (const scene of plan.scenes.filter((s: any) => s.role && (selected.size ? selected.has(s.id) : !s.shots.some((shot: any) => shot.submit || shot.lifecycle || shot.technical || shot.extra)))) {
  const startedAt = new Date().toISOString();
  const citizen = scene.role.startsWith('citizen_');
  const app = citizen ? 'citizen' : 'internal';
  const origin = citizen ? 'http://localhost:5173' : 'http://localhost:5174';
  const account = accounts[app][scene.role];
  const log: any = {id:scene.id, startedAt, checks:[], status:'blocked'};
  let stage = 'qa-login';
  try {
    assert(account.email.startsWith('qa-') && account.email.endsWith('@qa.sigmata.local'));
    const auth = await browser.newContext({serviceWorkers:'block'});
    const login = await auth.newPage();
    let storageState;
    try {
      await login.goto(origin+'/api/auth/'+app+'/login');
      assert.equal(new URL(login.url()).origin,'http://localhost:18081');
      await login.locator('input[name=username]').fill(account.email);
      await login.locator('input[name=password]').fill(password);
      await login.locator('input[type=submit], button[type=submit]').first().click();
      await login.waitForURL(url => url.origin === origin);
      const session = await auth.request.get(origin+'/api/auth/'+app+'/session');
      assert.equal(session.status(),200);
      storageState = await auth.storageState();
      log.checks.push('Synthetic account session verified');
    } finally { await auth.close(); }
    stage = 'capture';
    const viewport = nativeCapture ? null : citizen ? {width:420,height:850} : {width:1440,height:900};
    const installProfile=nativeCapture && scene.shots.some((shot:any)=>shot.extra==='pwa-install-app');
    const context = installProfile ? await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(),'sigmata-install-')),{
      headless:false,executablePath:process.env.SIGMATA_CHROMIUM,viewport:null,serviceWorkers:'allow',
      args:['--kiosk','--window-position=0,0','--window-size=1920,1080','--disable-background-networking','--no-first-run']
    }) : await browser.newContext({
      storageState, viewport,
      ...(viewport?{recordVideo:{dir:'evidence/attempts',size:viewport}}:{}),
      serviceWorkers:scene.shots.some((shot:any)=>shot.extra==='pwa-offline-shell')?'allow':'block',
      geolocation:{latitude:-6.1783,longitude:106.631}, permissions:['geolocation']
    });
    if(installProfile && storageState) await context.addCookies(storageState.cookies);
    const page = await context.newPage();
    if(nativeCapture){
      const cdp=await context.newCDPSession(page);
      const state=await cdp.send('Browser.getWindowForTarget');
      await cdp.send('Browser.setWindowBounds',{windowId:state.windowId,bounds:{windowState:'fullscreen'}});
      await cdp.detach();
    }
    const video = page.video();
    let recorder:Awaited<ReturnType<typeof startNative>>|undefined;
    const role=citizen?'citizen':scene.role.startsWith('opr_')?'operator':scene.role.startsWith('opd_')?'opd':scene.role.startsWith('kasi_')?'kasi':'administrator';
    const responses: Record<string,number> = {};
    page.on('response',r => {
      const url = new URL(r.url());
      if (url.origin === origin && url.pathname.startsWith('/api/')) responses[url.pathname] = r.status();
    });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    try {
      for (const [index, shot] of scene.shots.entries()) {
        stage = 'shot '+(index+1);
        await page.goto(origin+shot.path);
        if(nativeCapture && !recorder){
          const dimensions=await page.evaluate(()=>({viewport:[window.innerWidth,window.innerHeight],display:[screen.width,screen.height]}));
          log.checks.push({captureSurface:dimensions.display,browserViewport:dimensions.viewport});
          assert.deepEqual(dimensions.display,[1920,1080]);
          recorder=await startNative(role,scene.id,page);
        }
        recorder?.event('interaction-start-'+(index+1));
        if (shot.click) {
          const clickName=nativeCapture && shot.click==='Buat Laporan Baru'?'Buat Laporan':shot.click;
          const control=page.getByRole('button',{name:clickName,exact:true}).first();
          await moveTo(control);
          await control.click();
        }
        if (shot.expect) await page.getByText(shot.expect,{exact:false}).first().waitFor({state:'visible',timeout:12000});
        if (shot.endpoint) {
          const response = await context.request.get(origin+shot.endpoint);
          assert.equal(response.status(),200);
          log.checks.push({shot:index+1,authenticatedRead:response.status()});
        }
        if (shot.lifecycle) await lifecycle(page,shot.lifecycle,accounts);
        if (shot.technical) await extension(page,shot.technical,accounts);
        if (shot.extra) await extra(page,shot.extra,accounts);
        if (shot.submit) await submitComplaint(page,typeof shot.submit==='string' ? shot.submit : 'primary-case');
        await page.screenshot({path:'screenshots/'+scene.id+'-'+(index+1)+'.png',animations:'disabled'});
        recorder?.event('verified-state-'+(index+1));
        await page.waitForTimeout(shot.holdMs ?? 3300);
      }
      log.http = Object.entries(responses).filter(([,status])=>status>=200 && status<300).length;
      log.status='verified';
    } finally {
      if(recorder) log.path=await recorder.finish();
      await context.close();
    }
    if(video){
      log.path='recordings/'+scene.id+'.webm';
      await rename(await video.path(),log.path);
    }
  } catch (error) {
    log.stage=stage;
    log.error=(error as Error).name;
    console.error(scene.id,stage,(error as Error).name);
  }
  log.finishedAt=new Date().toISOString();
  await writeFile('evidence/'+scene.id+'.json',JSON.stringify(log,null,2));
  console.log(scene.id,log.status);
}
await browser.close();
