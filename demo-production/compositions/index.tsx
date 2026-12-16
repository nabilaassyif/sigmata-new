import React from 'react';
import {AbsoluteFill, Composition, OffthreadVideo, Sequence, interpolate, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import timeline from './timeline.json';

const mint='#6fe6cc';
const frameStyle: React.CSSProperties={background:'#071c24',color:'#f4f8f8',fontFamily:'Segoe UI, sans-serif'};
function Architecture(){
  return <div style={{display:'flex',alignItems:'center',gap:18,fontSize:29,fontWeight:600}}>
    {['PWA warga / Portal petugas','API + sesi Keycloak','Penyimpanan / Pekerja GRACE'].map((label,i)=><React.Fragment key={label}>{i>0&&<span style={{color:mint}}>→</span>}<div style={{border:'1px solid #459286',padding:26,borderRadius:12}}>{label}</div></React.Fragment>)}
  </div>;
}
function Scene({item,overlayOnly}:{item:(typeof timeline)[number],overlayOnly:boolean}){
  const f=useCurrentFrame();
  const opacity=interpolate(f,[0,16,item.frames-16,item.frames],[0,1,1,0],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  const mobile = item.id.startsWith('citizen') || /(?:technical-submit|related-submit|technical-rfi-reply|technical-citizen-search)/.test(item.id);
  const browser = item.clip ? {width:mobile?407:1338,height:830} : null;
  return <AbsoluteFill style={{...frameStyle,opacity,backgroundImage:'radial-gradient(ellipse at 94% 0%, #163d40 0%, transparent 62%)'}}>
    <div style={{position:'absolute',left:72,top:43,right:72,display:'flex',justifyContent:'space-between',color:mint,fontSize:23,fontWeight:700,letterSpacing:2}}><span>SIGMATA</span><span>{['operator-route','opd-resolution','kasi-intervention'].includes(item.id) ? 'TRANSISI DIVERIFIKASI MELALUI API' : item.clip ? 'REKAMAN APLIKASI · DATA SINTETIS' : 'TATA KELOLA PENGADUAN'}</span></div>
    {browser ? <>
      <div style={{position:'absolute',left:75,top:160,width:mobile?970:390}}>
        <h1 style={{fontSize:mobile?83:51,lineHeight:1.07,margin:0}}>{item.title}</h1>
      </div>
      <div style={{position:'absolute',right:65,top:98,width:browser.width,height:browser.height,borderRadius:14,border:'2px solid #3b8f83',overflow:'hidden',background:'#fff'}}>
        {!overlayOnly && <OffthreadVideo src={staticFile(item.clip)} muted style={{width:'100%',height:'100%',objectFit:'contain'}} />}
      </div>
    </> : <div style={{position:'absolute',left:112,right:100,top:245}}>
      <h1 style={{fontSize:100,margin:'0 0 42px',letterSpacing:-3,maxWidth:1500,lineHeight:1.05}}>{item.title}</h1>
      {item.id==='engineering' ? <Architecture/> : <div style={{fontSize:40,lineHeight:1.45,color:mint,maxWidth:1350}}>{item.callout}</div>}
    </div>}
    <div style={{position:'absolute',bottom:32,left:70,right:70,padding:'14px 24px',borderRadius:8,background:'#04141cf5',textAlign:'center',fontSize:31,lineHeight:1.36}}>{item.narration}</div>
  </AbsoluteFill>;
}
function Film({overlayOnly=false,timelineOverride=timeline}:{overlayOnly?:boolean,timelineOverride?:typeof timeline}){
  let from=0;
  return <AbsoluteFill style={frameStyle}>{timelineOverride.map(item=>{
    const start=from;
    from+=item.frames;
    return <Sequence key={item.id} from={start} durationInFrames={item.frames}><Scene item={item} overlayOnly={overlayOnly}/></Sequence>;
  })}</AbsoluteFill>;
}
registerRoot(()=> <Composition id="SIGMATA" component={Film} durationInFrames={timeline.reduce((sum,item)=>sum+item.frames,0)} calculateMetadata={({props})=>({durationInFrames:(props.timelineOverride??timeline).reduce((sum,item)=>sum+item.frames,0)})} fps={60} width={1920} height={1080}/>);
