import {spawn,spawnSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import type {Locator,Page} from 'playwright';

export const nativeCapture=process.env.SIGMATA_NATIVE_CAPTURE==='1';
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
let cursor={x:1810,y:945};

export async function moveTo(locator:Locator){
  if(!nativeCapture) return;
  await locator.scrollIntoViewIfNeeded();
  const b=await locator.boundingBox();
  if(!b) return;
  const start=cursor;
  const target={x:Math.round(b.x+Math.min(b.width*0.52,180)),y:Math.round(b.y+b.height/2)};
  for(let i=1;i<=16;i++){
    const t=i/16;
    const f=t*t*(3-2*t);
    spawnSync('xdotool',['mousemove',String(Math.round(start.x+(target.x-start.x)*f)),String(Math.round(start.y+(target.y-start.y)*f))]);
    await wait(24);
  }
  cursor=target;
}

export async function startNative(role:string,id:string,page:Page){
  const folder='recordings/native/'+role;
  await mkdir(folder,{recursive:true});
  const path=folder+'/'+id+'.mkv';
  const origin=new URL(page.url()).origin;
  const mark=performance.now();
  const events:any[]=[];
  const ms=()=>Math.round(performance.now()-mark);
  let err='';
  const encoder=spawn('ffmpeg',['-y','-hide_banner','-loglevel','info','-f','x11grab','-draw_mouse','1','-video_size','1920x1080','-framerate','60','-i',process.env.DISPLAY+'.0','-c:v','libx264rgb','-crf','0','-preset','ultrafast','-threads','4','-fps_mode','passthrough',path],{stdio:['pipe','ignore','pipe']});
  const done=new Promise<number|null>((resolve,reject)=>{encoder.once('error',reject);encoder.once('close',resolve)});
  encoder.stderr.on('data',bytes=>{err+=bytes;});
  page.on('response',r=>{
    const url=new URL(r.url());
    if(url.origin!==origin||!url.pathname.startsWith('/api/')) return;
    const method=r.request().method();
    const route=url.pathname.replace(/[a-f0-9-]{36}/gi,':id');
    if(method==='GET' && events.some(e=>e.route===route)) return;
    events.push({type:'api-response',ms:ms(),method,route,status:r.status()});
  });
  events.push({type:'pre-roll',ms:ms()});
  await wait(2700);
  return {
    event(label:string){events.push({type:label,ms:ms()});},
    async finish(){
      await wait(2600);
      encoder.stdin.end('q\n');
      const status=await done;
      await writeFile('evidence/'+id+'-capture.json',JSON.stringify({role,id,path,elapsedMs:ms(),encoderExit:status,events},null,2));
      if(status!==0) throw new Error('FFmpeg capture failed '+err.slice(-450));
      return path;
    }
  };
}
