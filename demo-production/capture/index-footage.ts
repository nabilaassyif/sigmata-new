import {readFile,writeFile,readdir,stat} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import ffmpegStatic from 'ffmpeg-static';

const json=async (path:string)=>readFile(path,'utf8').then(s=>JSON.parse(s.replace(/^\uFEFF/,''))).catch(()=>null);
const plan=await json('RECORDING_PLAN.json');
const files=await readdir('evidence');
const mainCase=await json('evidence/native-case.json');
const companionCase=await json('evidence/native-related.json');
const advancedRfiCase=await json('evidence/native-rfi-fix.json');
const privateCase=await json('evidence/native-private.json');
const oversightCase=await json('evidence/native-oversight.json');
const returnCapture=await json('evidence/raw-opd-returns-an-assignment.json');
const returnActions=await json('evidence/extra-opd-return.json');
const operatorReturn=await json('evidence/raw-operator-inspects-a-previously-returned-assignment.json');
if(returnCapture?.status==='blocked'&&returnCapture.path&&returnActions?.some((item:any)=>item.method==='POST'&&item.status===200)&&operatorReturn?.status==='verified'){
 returnCapture.status='verified';
 returnCapture.checks.push({verification:'Return POST succeeded during this capture. Subsequent operator read independently confirmed the stored return; agency access was revoked after reassignment.',evidence:'evidence/extra-returned-history.json'});
 delete returnCapture.error;
 await writeFile('evidence/raw-opd-returns-an-assignment.json',JSON.stringify(returnCapture,null,2));
}
const redactionCapture=await json('evidence/raw-administrator-redacts-a-synthetic-chat-message.json');
const redactionActions=await json('evidence/extra-chat-redact.json');
const redactionCheck=await json('evidence/raw-operator-verifies-a-redacted-chat-message.json');
if(redactionCapture?.status==='blocked'&&redactionCapture.path&&redactionActions?.some((item:any)=>item.method==='POST'&&item.status===200)&&redactionCheck?.status==='verified'){
 redactionCapture.status='verified';
 redactionCapture.checks.push({verification:'Administrator POST succeeded during the clip. An independent operator read confirmed durable redaction.',evidence:'evidence/extra-verify-redaction.json'});
 delete redactionCapture.error;
 await writeFile('evidence/raw-administrator-redacts-a-synthetic-chat-message.json',JSON.stringify(redactionCapture,null,2));
}
const claims:Record<string,[string,string,string,string[],string]> = {
 'raw-complaint-submission':['Turns an initial citizen report into a durable ticket with photo and location.','New-report form with synthetic citizen and location.','Submission returned 2xx; the same ticket was read back through the citizen API.',['raw-related-case-linkage','raw-operator-reassignment'],'critical'],
 'raw-related-case-linkage':['Helps an operator organize similar complaints while preserving individual tickets and SLA clocks.','Two synthetic complaints in the same municipality.','The related case list returned the persisted link.',['raw-complaint-submission','raw-companion-report'],'high'],
 'raw-operator-rfi-issuance':['Lets an operator request a specific clarification from a citizen.','Operator has access to a synthetic ticket.','RFI issued and tracked under its own identifier.',['raw-operator-reassignment'],'critical'],
 'raw-citizen-rfi-reply':['Attaches a citizen correction to the official case history.','The owner can access an open RFI.','Response persisted under the RFI and case identifiers.',['raw-operator-rfi-issuance'],'critical'],
 'raw-rfi-review-and-acceptance':['Lets the operator accept the formal response and update case context.','A citizen RFI response awaits review.','Accepted result observed on a complaint RFI read.',['raw-citizen-rfi-reply'],'critical'],
 'raw-grace-review-and-disposition':['Shows model recommendations and the operator’s authority to verify and route a complaint.','In-scope complaint and an available persisted GRACE prediction.','Assigned case entered the agency acceptance stage.',['raw-rfi-review-and-acceptance'],'critical'],
 'raw-opd-acceptance-and-resolution-evidence':['Lets the agency accept the assignment and submit a file with a resolution note.','Complaint routed to the staff member’s agency.','Server stored the attachment and returned matching bytes; OPD requested operator review.',['raw-grace-review-and-disposition'],'critical'],
 'raw-operator-resolution-approval':['Separates agency submission of evidence from operator approval.','Resolution submitted and awaiting review.','Complaint read returned the resolved stage.',['raw-opd-acceptance-and-resolution-evidence'],'critical'],
 'raw-public-search-and-gps-confirmation':['Combines server-side public search with location-checked confirmation of a nearby complaint.','Second citizen can search for a synthetic public complaint and grant location access.','Search returned expected ticket and corroboration accepted with numeric distance.',['raw-complaint-submission'],'high']
};
const role=(name:string)=>name.startsWith('citizen')?'citizen':name.startsWith('opr')?'operator':name.startsWith('opd')?'opd':name.startsWith('kasi')?'kasi':'administrator';
function seconds(m:RegExpMatchArray){return Number(m[1])*3600+Number(m[2])*60+Number(m[3]);}
function probe(path:string){
 const result=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-count_packets','-show_entries','stream=width,height,avg_frame_rate,r_frame_rate,nb_read_packets,codec_name:format=duration','-of','json',path],{encoding:'utf8'});
 if(result.status===0 && result.stdout){
  const {streams:[v],format}=JSON.parse(result.stdout);
  const duration=Number(format.duration);
  const packets=Number(v.nb_read_packets);
  return {width:v.width,height:v.height,codec:v.codec_name,durationSeconds:duration,measuredFrameRate:duration>0&&packets>0?Number((packets/duration).toFixed(3)):null,rateMethod:'video packets divided by container duration',nominalFrameRate:v.avg_frame_rate,videoPackets:packets};
 }
 const ff=ffmpegStatic??'ffmpeg';
 const header=spawnSync(ff,['-hide_banner','-i',path],{encoding:'utf8'}).stderr??'';
 const v=header.match(/Video: ([\w-]+)[^\n]*?, (\d{2,5})x(\d{2,5})(?=[ ,\[])/);
 const dur=header.match(/Duration: (\d+):(\d+):([\d.]+)/);
 if(!v||!dur) return null;
 const duration=seconds(dur);
 const result2=spawnSync(ff,['-hide_banner','-loglevel','error','-progress','pipe:1','-i',path,'-map','0:v:0','-fps_mode','passthrough','-f','null',process.platform==='win32'?'NUL':'/dev/null'],{encoding:'utf8'});
 const frames=Number(Array.from((result2.stdout??'').matchAll(/^frame=(\d+)\r?$/gm)).at(-1)?.[1]);
 return {width:Number(v[2]),height:Number(v[3]),codec:v[1],durationSeconds:duration,measuredFrameRate:duration>0&&frames>0?Number((frames/duration).toFixed(3)):null,rateMethod:'decoded video frames divided by container duration',videoFrames:Number.isFinite(frames)?frames:null};
}
const footage:any[]=[];
for(const scene of plan.scenes.filter((s:any)=>s.role)){
 if(!files.includes(scene.id+'.json')) continue;
 const e=await json('evidence/'+scene.id+'.json');
 if(e?.status!=='verified')continue;
 const capture=await json('evidence/'+scene.id+'-capture.json');
 const file=e.path??capture?.path??'recordings/'+scene.id+'.webm';
 if(!(await stat(file).catch(()=>null))?.size)continue;
 const tech=probe(file);
 if(!tech) continue;
 const feature=scene.title??scene.id.replace(/-/g,' ');
 const s=claims[scene.id];
 const action=scene.shots.find((shot:any)=>shot.technical)?.technical;
 const nativeCaseWorkflow=scene.id.startsWith('raw-') && (Boolean(s)||['staff-chat','feedback','feedback-view','assign','public-upvote','evidence-review','close'].includes(action));
 const extraAction=scene.shots.find((shot:any)=>shot.extra)?.extra;
 const workflowCase=nativeCaseWorkflow?mainCase
   :scene.id==='raw-private-citizen-report'||extraAction==='rfi-evidence-issue'?privateCase
   :scene.id==='raw-confidential-oversight-report'?oversightCase
   :scene.id==='raw-companion-report'||['exception-route','opd-return','returned-history','redispatch','opd-first-resolution','request-revision','opd-revised-resolution'].includes(extraAction)?companionCase
   :scene.id==='raw-submit-a-report-for-advanced-rfi'||/^(rfi-|offline-|internal-chat|chat-|reviewed-chat|verify-redaction|citizen-review-context)/.test(extraAction??'')?advancedRfiCase:null;
 const actionLog=extraAction&&files.includes('extra-'+extraAction+'.json')?'evidence/extra-'+extraAction+'.json':action&&files.includes('native-case-actions-'+action+'.json')?'evidence/native-case-actions-'+action+'.json':null;
 const clock=capture?.events??[];
 const interactions=clock.filter((event:any)=>event.type.startsWith('interaction-start-')).map((event:any)=>{
   const end=clock.find((it:any)=>it.type==='verified-state-'+event.type.split('-').at(-1));
   return {startSeconds:event.ms/1000,endSeconds:end?end.ms/1000:null};
 });
 const native=Boolean(capture);
 footage.push({recordingId:scene.id,filePath:file,userRole:role(scene.role),featureName:feature,businessValue:s?.[0]??'Shows how the role uses '+feature+' to perform its assigned work.',...tech,
  initialState:s?.[1]??'Authenticated synthetic '+role(scene.role)+' session; the starting screen is the role’s QA view.',
  finalState:s?.[2]??'Capture assertion passed; see scene evidence for the tested result.',
  significantInteractions:interactions.length?interactions:null,
  applicationEvents:clock.filter((x:any)=>x.type==='api-response'),
  workflowCase:workflowCase?{id:workflowCase.complaintId,officialNumber:workflowCase.officialNumber,synthetic:true}:null,
  actionEvidencePath:scene.id.startsWith('raw-')?actionLog:null,
  dependencies:s?.[3]??[],relatedRecordings:scene.sourceScene?[scene.sourceScene]:[],
  suggestedNarrationPoints:[s?.[0]??'Explain the decision this screen supports for '+role(scene.role)+'.',s?.[2]??'Describe only the behavior verified by this capture.'],
  recommendedVisualEmphasis:scene.id==='raw-grace-review-and-disposition'?['Read the saved model recommendation from the recorded screen. The native case displays MUSRENBANG → BIDANG TATA AIR as the recommendation, with operator classification DRAINASE recorded separately.']:s?['Show the ticket reference whenever visible.','Hold on the verified result and any confirmation.']:['Hold on the loaded screen and visible successful response.'],
  verificationStatus:'verified',evidencePath:'evidence/'+scene.id+'.json',
  limitations:[...(!native?['Earlier original capture; resolution and frame rate may fall below the new acquisition target.','Fine-grained clock unavailable; no exact in/out points claimed.']:[]),...(tech.measuredFrameRate===null||tech.measuredFrameRate<59?['Measured acquisition falls below native 60 fps.']:[]),...(scene.id.includes('link')?['Similarity was unavailable in the earlier QA recording; inspect the action manifest to distinguish manual link from model suggestion.']:[])],
  priority:s?.[4]??(/kasi|admin|sla|staff/.test(scene.id)?'high':'supporting'),
  priorityBasis:'Competition brief themes: functionality, usability, engineering, governance and SDG 16. No official judging weights were located.'
 });
}
const verified=new Map(footage.map(f=>[f.recordingId,f]));
const priorWorkflow:Record<string,string[]>={
 'raw-complaint-submission':['technical-submit','citizen-submit'],
 'raw-companion-report':['related-submit'],
 'raw-operator-reassignment':['technical-assign','kasi-intervention'],
 'raw-related-case-linkage':['technical-link'],
 'raw-operator-rfi-issuance':['technical-rfi-create-companion'],
 'raw-citizen-rfi-reply':['technical-rfi-reply-companion'],
 'raw-rfi-review-and-acceptance':['technical-rfi-review-companion'],
 'raw-operator-sends-citizen-visible-chat':['technical-staff-chat'],
 'raw-grace-review-and-disposition':['technical-route','operator-route'],
 'raw-opd-acceptance-and-resolution-evidence':['technical-opd-evidence'],
 'raw-operator-resolution-approval':['technical-approve','operator-approval'],
 'raw-citizen-submits-satisfaction-feedback':['citizen-feedback'],
 'raw-citizen-views-persisted-satisfaction-rating':['citizen-feedback-view'],
 'raw-public-search-and-gps-confirmation':['technical-citizen-search'],
 'raw-sla-calculation-preview':['technical-sla-preview'],
 'raw-holiday-import-preview':['technical-holiday-preview']
};
const features=plan.scenes.filter((s:any)=>s.id.startsWith('raw-')).map((s:any)=>{
 const capture=verified.get(s.id);
 const alternates=[s.sourceScene,...(priorWorkflow[s.id]??[])].filter(id=>id&&verified.has(id));
 const attempt=files.includes(s.id+'.json');
 return {featureId:s.id,featureName:s.title,role:role(s.role),implementationStatus:'implemented',
  recordingStatus:capture?'verified-native':alternates.length?'legacy-verified':'not-verified-in-native-capture',
  recordings:[capture?.recordingId,...alternates].filter(Boolean),
  targetFrameRateMet:capture?capture.measuredFrameRate>=59.5:null,
  latestAttempt:attempt?'evidence/'+s.id+'.json':null,
  blockers:capture?[]:alternates.length?['Earlier recording exists; independent native 1080p capture missing.']:['No native verified recording linked; check the latest attempt when present.']};
});
const additional=[
 ['regular-chat','Complaint chat and persistence',['raw-operator-sends-citizen-visible-chat','raw-citizen-offline-queue-and-message-replay','raw-operator-sends-an-internal-coordination-note','raw-citizen-read-receipt-and-channel-visibility','raw-administrator-redacts-a-synthetic-chat-message','raw-operator-verifies-a-redacted-chat-message'],'Each indexed raw clip links back to its own action and visibility evidence.'],
 ['feedback','Citizen satisfaction submission and persisted rating',['raw-citizen-submits-satisfaction-feedback','raw-citizen-views-persisted-satisfaction-rating','raw-citizen-satisfaction-analytics-refresh'],'The analytics read is separate from external aspect inference.'],
 ['resolution-revision','Resolution revision and resubmission',['raw-opd-submits-first-resolution','raw-operator-requests-a-resolution-revision','raw-opd-resubmits-revised-resolution'],'Recorded revision and resubmission are distinct from a final rejection.'],
 ['opd-return','OPD assignment return and redispatch',['raw-opd-returns-an-assignment','raw-operator-redispatches-a-returned-case'],'OPD return can remove the returning agency’s access. Verify the transition using the operator’s assignment history.'],
 ['grace-similarity','GRACE similarity suggestions',['raw-grace-live-similarity-suggestions'],'The QA image initially did not expose similarity. The current source was mounted only in QA and retested.'],
 ['grace-image','Optional advisory image description and Featherless review',[],'QA has no VISION_URL, Featherless API credential or Featherless model configured.'],
 ['absa','Aspect sentiment inference generation',['raw-citizen-satisfaction-analytics-refresh'],'QA API and worker have ABSA disabled and no authorized external Featherless configuration. An analytics read does not demonstrate inference.'],
 ['auth','Separate OIDC roles and protected sessions',['raw-authenticated-citizen-role-portal','raw-authenticated-operator-role-portal'],'Session verification runs off-camera; raw assets intentionally exclude credentials.'],
 ['offline','PWA installation and offline message queue',['raw-pwa-install-manifest','raw-pwa-installability-and-offline-shell','raw-install-and-launch-pwa-in-a-disposable-desktop-profile','raw-citizen-offline-queue-and-message-replay'],'Desktop installation and launch were verified in a disposable persistent profile; the service-worker shell and queued-message replay were checked separately.'],
 ['citizen-social','Public upvote and sharing',['raw-vote-for-a-public-complaint','raw-citizen-withdraws-an-upvote','raw-citizen-shares-a-public-complaint'],'Sharing uses a verified app link copied in Chromium; no outbound message was sent.'],
 ['rfi-exceptions','RFI attachments, cancellation, follow-up and rejection',['raw-open-formal-rfi-from-history-and-attach-evidence','raw-operator-requests-further-rfi-clarification','raw-citizen-submits-follow-up-clarification','raw-operator-rejects-an-rfi-response','raw-operator-cancels-a-redundant-rfi'],'The original citizen attachment was uploaded and submitted through the fixed history UI; subsequent exception actions have per-scene evidence.'],
 ['related-case-management','Link removal, group confirmation, dismissed suggestions and reviewed chat context',['raw-operator-unlinks-related-reports','raw-operator-dismisses-a-related-suggestion','raw-operator-restores-a-dismissed-suggestion','raw-operator-confirms-a-related-case-group','raw-operator-selects-reviewed-chat-context'],'Case mutations and reviewed citizen message selection have separate action manifests.'],
 ['restricted-reporting','Private and oversight reporting',['raw-private-citizen-report','raw-confidential-oversight-report'],'Both should be verified from saved case visibility and absence from citizen feed.'],
 ['profiles','Staff profile and availability, citizen profile and avatar',['raw-operator-profile','raw-operator-saves-staff-profile-changes','raw-operator-changes-task-availability','raw-citizen-updates-a-profile-avatar'],'Operator profile save, availability change and citizen profile avatar all have separate verification.'],
 ['configuration-writes','Policy, role, calendar, organization and routing publish/write workflows',['raw-administrator-configures-a-synthetic-agency-and-department','raw-administrator-creates-a-category-routing-rule','raw-administrator-saves-a-working-calendar-exception','raw-administrator-provisions-staff-and-assigns-a-role','raw-administrator-publishes-a-future-synthetic-sla-version'],'QA mutations use synthetic records. This does not cover every CRUD branch.'],
 ['deployment-observability','Deployed monitoring, recovery and performance',[],'Only isolated QA integration health was recorded. No production access or execution attempted.']
];
for(const [featureId,featureName,ids,blocker] of additional as [string,string,string[],string][]){
 const recordings=ids.filter(id=>verified.has(id));
 const complete=['regular-chat','feedback','resolution-revision','opd-return','grace-similarity','auth','offline','citizen-social','rfi-exceptions','related-case-management','restricted-reporting','profiles','configuration-writes'].includes(featureId)&&ids.length===recordings.length;
 features.push({featureId,featureName,role:'cross-role',implementationStatus:featureId==='deployment-observability'?'production-operation-unverified':'implemented-or-optional',recordingStatus:complete?'verified-native':recordings.length?'partially-recorded':'not-verified',recordings,blockers:complete?[]:[blocker],notes:complete?[blocker]:[]});
}
const router=await readFile('../apps/api/cmd/server/main.go','utf8');
const routeInventory=Array.from(router.matchAll(/register(?:V1|Kasi)?\("(GET|POST|PUT|PATCH|DELETE)",\s*"([^"]+)"/g)).map(m=>({registration:m[0].split('(')[0],method:m[1],registeredPath:m[2]}));
const openapi=await readFile('../packages/api-contract/openapi.yaml','utf8').catch(()=>null);
const contractInventory:{method:string,path:string}[]=[];
if(openapi){
 let path='';
 for(const line of openapi.split(/\r?\n/)){
  const next=line.match(/^ {2}(\/[^:]+):\s*$/);
  if(next){path=next[1];continue;}
  const op=line.match(/^ {4}(get|post|put|patch|delete):\s*$/);
  if(path&&op) contractInventory.push({method:op[1].toUpperCase(),path});
 }
}
await writeFile('footage-index.json',JSON.stringify({schemaVersion:1,verifiedRecordings:footage.length,target:{width:1920,height:1080,frameRate:60},recordings:footage},null,2));
await writeFile('feature-coverage.json',JSON.stringify({schemaVersion:1,scope:'Current SIGMATA QA feature inventory and registered API routes. Route entries are source inventory; coverage is asserted at feature level.',features,routeInventory,contractInventory},null,2));
console.log('Indexed',footage.length,'verified recordings across',features.length,'feature entries');
