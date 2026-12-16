import {bundle} from '@remotion/bundler';
import {openBrowser,renderStill,selectComposition} from '@remotion/renderer';
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import ffmpeg from 'ffmpeg-static';

async function encode(args:string[],verify=false, verificationPath='evidence/media-verification.txt'){
  await new Promise<void>((resolve,reject)=>{
    const proc=spawn(ffmpeg!,['-y','-hide_banner','-loglevel',verify?'info':'error',...args],{stdio:['ignore','ignore',verify?'pipe':'inherit']});
    let details='';
    proc.stderr?.on('data',chunk=>{details+=chunk});
    proc.on('error',reject);
    proc.on('close',async code=>{
      if(code!==0){reject(new Error('FFmpeg exit '+code));return}
      if(verify) await writeFile(verificationPath,details);
      resolve();
    });
  });
}

const technical=process.argv.includes('--technical');
const prefix=technical?'SIGMATA_TECHNICAL_FEATURES':'SIGMATA_DEMO';
const cache=technical?'evidence/render-technical':'evidence/render-segments';
const timeline=JSON.parse(await readFile(technical?'compositions/timeline-technical.json':'compositions/timeline.json','utf8'));
await mkdir(cache,{recursive:true});
const frames:string[]=[];
const serveUrl=await bundle({entryPoint:'compositions/index.tsx'});
const browser=await openBrowser('chrome');
const inputProps={overlayOnly:true,timelineOverride:timeline};
const reuse=process.argv.includes('--reuse-unchanged-scenes');
let from=0;
try{
  const composition=await selectComposition({serveUrl,id:'SIGMATA',inputProps,puppeteerInstance:browser});
  for(const item of timeline){
    const output=cache+'/'+item.id+'.png';
    await renderStill({composition,serveUrl,output,frame:from+Math.floor(item.frames/2),inputProps,puppeteerInstance:browser});
    frames.push(output);
    from+=item.frames;
  }
}finally{await browser.close({silent:true});}
const segments:string[]=[];
for(const [index,item] of timeline.entries()){
  const segment=cache+'/'+item.id+'.mp4';
  if(reuse && (await stat(segment).catch(()=>null))?.size){
    segments.push(item.id+'.mp4');
    continue;
  }
  const duration=item.frames/60;
  const inputs=['-loop','1','-framerate','60','-i',frames[index]];
  const fade='fade=t=in:d=0.25,fade=t=out:st='+(duration-0.25)+':d=0.25';
  const filter=item.clip ? (() => {
    inputs.push('-i','recordings/'+item.clip);
    const w=(item.id.startsWith('citizen')||/technical-submit|related-submit|technical-rfi-reply|technical-citizen-search/.test(item.id))?404:1334;
    const x=1920-65-w-2;
    return ['-filter_complex','[1:v]fps=60,scale='+w+':826:force_original_aspect_ratio=decrease,pad='+w+':826:(ow-iw)/2:(oh-ih)/2:color=white[clip];[0:v][clip]overlay='+x+':100,'+fade+'[film]','-map','[film]'];
  })() : ['-vf',fade];
  await encode([...inputs,...filter,'-t',String(duration),'-an','-threads','5','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',segment]);
  segments.push(item.id+'.mp4');
  const seek=Math.min(6,Math.floor(duration/2));
  await encode(['-ss',String(seek),'-i',segment,'-frames:v','1','-vf','scale=640:360',(technical?'evidence/technical-frame-':'evidence/frame-')+item.id+'.png']);
  console.log('Encoded',item.id);
}
await writeFile(cache+'/concat.txt',segments.map(name=>"file '"+name+"'").join('\n'));
const master='output/'+prefix+'_1080P.mp4';
const preview='output/'+prefix+'_PREVIEW.mp4';
await encode(['-f','concat','-safe','0','-i',cache+'/concat.txt','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-shortest','-movflags','+faststart',master]);
await encode(['-i',master,'-vf','scale=960:540','-threads','5','-c:v','libx264','-preset','veryfast','-crf','23','-c:a','copy','-movflags','+faststart',preview]);
await encode(['-xerror','-i',master,'-f','null','NUL'],true,technical?'evidence/media-verification-technical.txt':'evidence/media-verification.txt');
console.log('Verified full decode',master);
