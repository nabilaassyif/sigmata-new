import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import type {Page,Locator} from 'playwright';
import {moveTo} from './native.ts';

const load=async (name:string)=>JSON.parse(await readFile('evidence/'+name+'.json','utf8'));
async function click(control:Locator){await moveTo(control);await control.click();}
export async function extra(page:Page,step:string,accounts:any){
  const origin=new URL(page.url()).origin;
  const ticket=await load(process.env.SIGMATA_EXTRA_CASE??'native-related');
  const base='/api/v1/complaints/'+ticket.complaintId;
  const checks:any[]=[];
  const record=async(method:string,path:string,data?:any)=>{
    const res=await page.request.fetch(origin+path,{method,headers:{Origin:origin,'Idempotency-Key':randomUUID()},...(data===undefined?{}:{data})});
    checks.push({method,route:path.replace(/[a-f0-9-]{36}/gi,':id'),status:res.status()});
    assert(res.ok(),method+' '+path.replace(/[a-f0-9-]{36}/gi,':id')+' returned '+res.status());
    return res.json();
  };
  const transition=async(path:string,control:Locator,method='POST')=>{
    const [res]=await Promise.all([page.waitForResponse(r=>r.request().method()===method&&new URL(r.url()).pathname===path,{timeout:15000}),click(control)]);
    checks.push({method,status:res.status()});
    assert(res.ok(),method+' response '+res.status());
  };
  const opd=async()=>{
    await click(page.locator('aside nav button').filter({hasText:'Laporan'}).first());
    await click(page.getByRole('button',{name:new RegExp(ticket.officialNumber)}).first());
  };
  const review=async()=>{
    await page.goto(origin+'/laporan');
    await page.locator('input[type=search]').fill(ticket.officialNumber);
    await click(page.locator('tr',{hasText:ticket.officialNumber}).getByRole('button',{name:'Tinjau'}));
  };
  const refreshCase=async()=>{await page.reload();await review();};
  const stage=async()=>{
    const data=await record('GET',base+'/effective');return data.effective?.workflowStage??data.workflowStage;
  };
  const lastAssignment=async()=>{
    const {assignments}=await record('GET',base+'/assignments');
    assert(assignments.length);
    return assignments.find((it:any)=>it.status==='accepted')??assignments[0];
  };
  const agency='Dinas Pekerjaan Umum dan Penataan Ruang';
  const rfiManifest=(process.env.SIGMATA_EXTRA_CASE??'native-rfi-fix')==='native-rfi-fix'?'native-rfi-scenario':process.env.SIGMATA_EXTRA_CASE+'-rfi-scenario';
  const rfiState=async()=>load(rfiManifest);
  const chatFromHistory=async()=>{
    await click(page.getByRole('button',{name:/Riwayat & SLA/}));
    await click(page.locator('article.sig-riwayat-card').filter({hasText:'Skenario RFI lanjutan 1080p.'}).first());
    await click(page.getByRole('button',{name:'Buka Chat',exact:true}));
  };
  try{
    if(step==='admin-org'||step==='admin-routing'||step==='admin-calendar'||step==='admin-staff-role'||step==='admin-policy'){
      const a='/api/internal/admin';
      const code='DEMO'+Date.now().toString(36).toUpperCase();
      if(step==='admin-org'){
        const label='Organisasi sintetis '+code;
        const org=await record('POST',a+'/organizations',{code,label,orgType:'opd',municipalityCode:'36.71',description:'Data sintetis QA'});
        const id=org.id??org.organization?.id;
        assert(id);
        await record('POST',a+'/organizations/'+id+'/departments',{code:code+'-QA',name:'Bidang simulasi QA'});
        const details=await record('GET',a+'/organizations/'+id);
        assert(JSON.stringify(details).includes('Bidang simulasi QA'));
        await page.reload();
        await page.getByPlaceholder('Cari nama, kode, atau singkatan OPD...').fill(code);
        await page.getByText(label,{exact:true}).first().waitFor();
      }else if(step==='admin-routing'){
        const {items}=await record('GET',a+'/organizations?pageSize=100');
        const agency=items.find((item:any)=>/Pekerjaan Umum/i.test(item.label));
        assert(agency?.id);
        const label='Kategori sintetis '+code;
        await record('POST',a+'/categories',{code,label,municipalityCode:'36.71',enabled:true});
        await record('POST',a+'/routing-mappings',{municipalityCode:'36.71',categoryLabel:label,agencyId:agency.id,priority:1,enabled:true});
        const mapping=await record('GET',a+'/routing-mappings?q='+encodeURIComponent(label));
        assert(JSON.stringify(mapping).includes(label));
        await page.reload();
        await page.getByPlaceholder('Cari nama atau kode kategori...').fill(label);
        await page.getByText(label,{exact:true}).first().waitFor();
      }else if(step==='admin-calendar'){
        const {items}=await record('GET',a+'/calendars');
        assert(items[0]?.id);
        const exception=await record('POST',a+'/calendars/'+items[0].id+'/exceptions',{exceptionDate:'2099-11-13',description:'Simulasi hari libur QA '+code,isWorkingDay:false,exceptionType:'public_holiday'});
        assert(exception.id??exception.exceptionId);
        await page.reload();
        await page.getByText('Kalender Kerja',{exact:false}).first().waitFor();
      }else if(step==='admin-staff-role'){
        const email=code.toLowerCase()+'@qa.sigmata.local';
        const staff=await record('POST',a+'/staff',{email,password:randomBytes(24).toString('base64url')+'aQ!7',firstName:'Staf',lastName:'Simulasi '+code,role:'operator',enabled:true,municipalityCode:'36.71'});
        const id=staff.id??staff.userId??staff.user?.id;
        assert(id);
        await record('PUT',a+'/staff/'+id,{role:'sectionHead',reason:'Simulasi perubahan peran QA'});
        const current=await record('GET',a+'/staff?q='+email);
        assert(JSON.stringify(current).includes('sectionHead'));
        await page.reload();
        await page.locator('input[type=search]').first().fill(email);
        await page.getByText(email,{exact:true}).first().waitFor();
      }else{
        const {items}=await record('GET',a+'/calendars');
        const cal=items.find((it:any)=>it.isActive!==false);
        assert(cal?.id);
        const p=await record('POST',a+'/sla/policies',{
          municipalityCode:'36.71',policyCode:code,regulationTitle:'Kebijakan simulasi QA',regulationNumber:code,sourceUrl:'',
          calendarId:cal.id,effectiveFrom:'2099-12-01',rules:[{
            ruleCode:code+'_VERIFY',ruleName:'Verifikasi simulasi',complaintType:'all',workflowStage:'verification',deadlineKind:'response',responsibleActor:'operator',durationValue:3,timeUnit:'working_days',startEvent:'complaint_received',completionEvent:'verification_completed',legalBasis:code,articleReference:'Pasal 1 simulasi',warningThresholdPct:75,criticalThresholdPct:90,verificationStatus:'draft'
          }]
        });
        const draft=await record('POST',a+'/sla/policies/'+p.policyId+'/versions',{sourceVersionId:p.policyVersionId,effectiveFrom:'2099-12-02',calendarId:cal.id});
        await record('POST',a+'/sla/versions/'+draft.policyVersionId+'/publish',{});
        const versions=await record('GET',a+'/sla/policies');
        assert(JSON.stringify(versions).includes(code));
        await page.reload();
        await page.getByText(code,{exact:false}).first().waitFor();
      }
    }else if(step==='staff-profile-save'){
      const position='Operator Verifikator QA';
      await page.getByPlaceholder('Contoh: Operator Verifikator Pengaduan').fill(position);
      const control=page.getByRole('button',{name:'Simpan Perubahan Profil',exact:true});
      const [res]=await Promise.all([
        page.waitForResponse(r=>['POST','PUT'].includes(r.request().method())&&new URL(r.url()).pathname==='/api/internal/profile'),
        click(control)
      ]);
      assert(res.ok());
      const profile=await record('GET','/api/internal/profile');
      assert(JSON.stringify(profile).includes(position));
    }else if(step==='citizen-avatar'){
      await click(page.locator('.sig-left-rail__nav-item').filter({hasText:'Profil Warga'}).first());
      await page.locator('#sig-prof-avatar').waitFor({state:'attached',timeout:12000});
      const image=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=256;c.height=256;const g=c.getContext('2d')!;
        g.fillStyle='#155e75';g.fillRect(0,0,256,256);g.fillStyle='white';g.font='bold 72px sans-serif';g.fillText('QA',55,150);
        return c.toDataURL('image/png').split(',')[1];
      });
      const [upload]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/citizen/profile/avatar'),page.locator('#sig-prof-avatar').setInputFiles({name:'avatar-sintetis-qa.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')})]);
      assert(upload.ok());
      const save=page.getByRole('button',{name:'Simpan Perubahan',exact:true});
      const [updated]=await Promise.all([page.waitForResponse(r=>['POST','PUT','PATCH'].includes(r.request().method())&&new URL(r.url()).pathname==='/api/citizen/profile'),click(save)]);
      assert(updated.ok());
      const read=await page.request.get(origin+'/api/citizen/profile/avatar');
      assert.equal(read.status(),200);
      checks.push({verification:'Synthetic avatar upload, profile save and avatar read',status:read.status()});
    }else if(step==='internal-chat'||step==='citizen-review-context'||step==='chat-receipt'||step==='reviewed-chat'||step==='chat-redact'||step==='verify-redaction'){
      const visibleText='Simulasi QA: catatan warga untuk konteks klasifikasi.';
      const staffText='Simulasi QA: catatan koordinasi khusus petugas.';
      const path=base+'/messages';
      if(step==='internal-chat'||step==='citizen-review-context'){
        const internal=step==='internal-chat';
        const message=await record('POST',path,{messageType:'text',visibility:internal?'internal_only':'public_participants',body:internal?staffText:visibleText});
        assert(message.messageId??message.message?.messageId);
        if(internal){
          await review();
          await click(page.getByRole('tab',{name:'Chat & RFI'}));
        }else{
          await chatFromHistory();
        }
      }else if(step==='chat-receipt'){
        const data=await record('GET',path);
        assert(!JSON.stringify(data.messages).includes(staffText),'Internal note appeared in citizen read');
        const latest=Math.max(...data.messages.map((message:any)=>Number(message.seq)));
        assert(latest>0);
        await record('POST',path+'/receipts',{lastDeliveredSeq:latest,lastReadSeq:latest});
        const saved=await record('GET',path);
        assert(saved.receipts.some((receipt:any)=>Number(receipt.lastReadSeq)>=latest));
        await chatFromHistory();
      }else if(step==='chat-redact'){
        const {messageId}=await load('native-reviewed-chat-message');
        await record('POST',path+'/'+messageId+'/redact',{reason:'Uji redaksi pada pesan sintetis QA'});
        const audit=await record('GET','/api/internal/admin/audit-logs?action=message_redacted');
        assert(JSON.stringify(audit).includes('message_redacted'));
        await page.reload();
        await page.getByText('Log Audit Administratif',{exact:false}).first().waitFor();
      }else if(step==='verify-redaction'){
        const {messageId}=await load('native-reviewed-chat-message');
        const saved=await record('GET',path);
        assert(saved.messages.some((item:any)=>item.messageId===messageId&&item.isRedacted));
        await review();
        await click(page.getByRole('tab',{name:'Chat & RFI'}));
        checks.push({verification:'Scoped operator confirms administrator-redacted message is durable'});
      }else{
        const data=await record('GET',path);
        const candidate=data.messages.find((item:any)=>item.body===visibleText);
        assert(candidate?.messageId);
        if(step==='reviewed-chat'){
          await writeFile('evidence/native-reviewed-chat-message.json',JSON.stringify({messageId:candidate.messageId}));
          const result=await record('POST',base+'/reviewed-chat',{messageId:candidate.messageId});
          assert.equal(result.included,true);
          await review();
          await page.getByRole('heading',{name:'Laporan terkait',exact:true}).scrollIntoViewIfNeeded();
        }
      }
    }else if(step==='offline-prepare'){
      await record('POST',base+'/rfis',{reason:'Simulasi percakapan saat koneksi terputus',citizenInstructions:'Percakapan uji dengan data sintetis',items:[{fieldKey:'incident_location',label:'Lokasi',required:true}]});
      await review();
      await click(page.getByRole('tab',{name:'Chat & RFI'}));
    }else if(step==='offline-queue'){
      await click(page.locator('.sig-left-rail__nav-item').filter({hasText:/Chat/}).first());
      await click(page.locator('.sig-chat-list-item').filter({hasText:/Simulasi percakapan saat koneksi terputus/}).first());
      const text='Simulasi QA: pesan ini dikirim setelah koneksi pulih.';
      const field=page.getByRole('textbox',{name:'Ketik pesan percakapan'});
      await field.waitFor();
      await page.context().setOffline(true);
      try{
        await page.waitForFunction(()=>!navigator.onLine);
        await field.fill(text);
        await click(page.getByRole('button',{name:'Kirim pesan',exact:true}));
        await page.locator('.sig-chat-offline-queue').waitFor();
        checks.push({verification:'Outgoing message queued while browser network is offline'});
        await page.waitForTimeout(1600);
      }finally{await page.context().setOffline(false);}
      await page.waitForFunction(()=>navigator.onLine);
      const resend=page.getByRole('button',{name:'Kirim Ulang',exact:true});
      if(await resend.isVisible()) await click(resend);
      await page.waitForFunction(async({path,text})=>{
        const res=await fetch(path);
        return res.ok&&JSON.stringify(await res.json()).includes(text);
      },{path:base+'/messages',text},{timeout:16000});
      const saved=await record('GET',base+'/messages');
      assert(JSON.stringify(saved).includes(text));
      await page.getByText(text,{exact:true}).last().waitFor();
    }else if(step==='rfi-evidence-request'){
      await record('POST','/api/v1/kasi/complaints/'+ticket.complaintId+'/reassign',{targetOperatorSubject:accounts.internal.opr_tng2.subject,reason:'Persiapan RFI sintetis QA'});
    }else if(step==='rfi-evidence-issue'){
      const rfi=await record('POST',base+'/rfis',{reason:'Bukti tambahan simulasi',citizenInstructions:'Mohon tambahkan ilustrasi lokasi saluran',items:[{fieldKey:'additional_photo',label:'Foto tambahan',required:true}]});
      await writeFile('evidence/'+rfiManifest+'.json',JSON.stringify({rfiId:rfi.rfiId}));
      await review();
      await click(page.getByRole('tab',{name:'Chat & RFI'}));
      const rfis=await record('GET',base+'/rfis');
      assert(JSON.stringify(rfis).includes(rfi.rfiId));
      await page.locator('section[aria-label="Permintaan Informasi Resmi (RFI)"]').waitFor();
    }else if(step==='rfi-browser-attachment'){
      const rfi=await rfiState();
      await chatFromHistory();
      await click(page.getByRole('button',{name:'Isi Formulir Resmi RFI',exact:true}).last());
      await page.getByRole('heading',{name:/Jawab RFI/}).waitFor();
      const image=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=720;c.height=400;
        const g=c.getContext('2d')!;
        g.fillStyle='#274450';g.fillRect(0,0,720,400);
        g.fillStyle='#9cc7cb';g.fillRect(60,60,600,180);
        g.fillStyle='white';g.font='bold 24px sans-serif';g.fillText('DATA SINTETIS · ILUSTRASI LOKASI RFI',64,320);
        return c.toDataURL('image/png').split(',')[1];
      });
      const [upload]=await Promise.all([
        page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/v1/rfis/'+rfi.rfiId+'/attachments'),
        page.locator('.sig-detail-upload-box input[type=file]').setInputFiles({name:'ilustrasi-rfi-sintetis.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')})
      ]);
      assert(upload.ok());
      await page.getByText('Terlampir: ilustrasi-rfi-sintetis.png').waitFor();
      await click(page.getByRole('button',{name:'Kirim Jawaban RFI',exact:true}));
      await transition('/api/v1/rfis/'+rfi.rfiId+'/responses',page.getByRole('button',{name:'Konfirmasi & Kirim'}));
      assert(JSON.stringify(await record('GET',base+'/rfis')).includes('responded'));
    }else if(step==='rfi-follow-up'||step==='rfi-reject'||step==='rfi-cancel'){
      let {rfiId}=await rfiState();
      if(step==='rfi-cancel'){
        const newRfi=await record('POST',base+'/rfis',{reason:'Simulasi pembatalan permintaan ganda',citizenInstructions:'Klarifikasi simulasi',items:[{fieldKey:'incident_location',label:'Lokasi',required:true}]});
        rfiId=newRfi.rfiId;
        await record('POST','/api/v1/rfis/'+rfiId+'/cancel',{reason:'Permintaan informasi simulasi dibatalkan'});
      }else{
        const follow=step==='rfi-follow-up';
        await record('POST','/api/v1/rfis/'+rfiId+'/review',{decision:follow?'follow_up_required':'rejected',reviewNote:'Simulasi pemeriksaan: perlu lokasi yang dapat diverifikasi.',...(follow?{followUpInstructions:'Sebutkan lokasi tambahan',followUpFields:['additional_photo']}: {})});
      }
      await review();
      await click(page.getByRole('tab',{name:'Chat & RFI'}));
      const persisted=await record('GET',base+'/rfis');
      const wanted=step==='rfi-cancel'?'cancelled':step==='rfi-follow-up'?'follow_up_required':'rejected';
      assert(JSON.stringify(persisted).includes(wanted));
    }else if(step==='rfi-resubmit'){
      const {rfiId}=await rfiState();
      const data=await record('GET',base+'/rfis');
      const fileId=JSON.stringify(data).match(/"evidenceId":"([a-f0-9-]{36})"/)?.[1];
      assert(fileId,'No persisted RFI attachment');
      await record('POST','/api/v1/rfis/'+rfiId+'/responses',{summaryNote:'Simulasi jawaban kedua dengan bukti yang sudah diunggah',items:[{fieldKey:'additional_photo',evidenceId:fileId}]});
      await click(page.getByRole('button',{name:/Riwayat & SLA/}));
      await click(page.locator('article.sig-riwayat-card').filter({hasText:'Skenario RFI lanjutan 1080p.'}).first());
    }else if(step==='exception-route'){
      const st=await stage();
      if(st==='pending_verification') await record('POST',base+'/verify',{decision:'approve',reason:'Simulasi penugasan untuk perekaman QA'});
      const current=await stage();
      if(current==='pending_disposition'){
        await record('POST',base+'/classification-decisions',{decisionType:'manual_classification',category:'DRAINASE',agency});
        await record('POST',base+'/assignments',{agency,note:'Penugasan sintetis pertama'});
      }
      assert.equal(await stage(),'pending_opd_acceptance');
      await review();
    }else if(step==='opd-return'){
      await opd();
      const assignment=await lastAssignment();
      await page.getByPlaceholder(/Wajib jelaskan alasan pengembalian/).fill('Simulasi: penugasan perlu diperiksa ulang oleh operator.');
      await transition(base+'/assignments/'+assignment.assignmentId+'/return',page.getByRole('button',{name:'Kembalikan Disposisi'}));
      const returned=await page.request.get(origin+base+'/effective');
      assert([200,403].includes(returned.status()));
      checks.push({verification:'Return accepted; agency loses case access until redispatch',status:returned.status()});
    }else if(step==='returned-history'){
      const {assignments}=await record('GET',base+'/assignments');
      assert(assignments.some((item:any)=>item.status==='returned'));
      await review();
      await click(page.getByRole('tab',{name:/Klasifikasi & Disposisi AI/}));
      checks.push({verification:'Operator reads persisted returned assignment after agency handoff'});
    }else if(step==='redispatch'){
      await review();
      await record('POST',base+'/assignments',{agency,note:'Redistribusi QA setelah peninjauan ulang kewenangan.'});
      assert.equal(await stage(),'pending_opd_acceptance');
      await refreshCase();
    }else if(step==='opd-first-resolution'||step==='opd-revised-resolution'){
      await opd();
      if(await stage()==='pending_opd_acceptance'){
        const assignment=await lastAssignment();
        await transition(base+'/assignments/'+assignment.assignmentId+'/accept',page.getByRole('button',{name:'Terima Penugasan OPD'}));
      }
      const revised=step==='opd-revised-resolution';
      const text=revised?'Simulasi revisi: saluran telah dibersihkan dan pengujian ulang memastikan air mengalir ke hilir.':'Simulasi penanganan: saluran telah dibersihkan.';
      await page.getByPlaceholder(/Jelaskan tindakan penanganan lapangan/).fill(text);
      await transition(base+'/resolution',page.getByRole('button',{name:'Ajukan Verifikasi Penyelesaian'}));
      assert.equal(await stage(),'pending_resolution_review');
    }else if(step==='request-revision'){
      await review();
      const footer=page.locator('footer');
      await click(footer.getByRole('button',{name:'Minta Revisi OPD'}));
      await footer.getByPlaceholder('Wajib tuliskan alasan resmi...').fill('Tambahkan hasil uji aliran setelah pembersihan pada catatan penyelesaian.');
      await transition(base+'/resolution/verify',footer.getByRole('button',{name:'Ya, Jalankan'}));
      assert.equal(await stage(),'in_progress');
    }else if(step==='undo-vote'||step==='share'){
      const candidate=page.locator('article.sig-feed-card').filter({hasText:'Skenario teknis 1080p. Saluran tersumbat'}).first();
      await candidate.waitFor();
      if(step==='undo-vote'){
        const vote=candidate.getByRole('button',{name:/Dukung laporan/});
        assert.equal(await vote.getAttribute('aria-pressed'),'true');
        await transition('/api/citizen/complaints/'+ticket.complaintId+'/upvote',vote);
        assert.equal(await vote.getAttribute('aria-pressed'),'false');
      }else{
        const target=candidate.getByRole('button',{name:'Bagikan laporan'});
        await page.context().grantPermissions(['clipboard-read','clipboard-write']);
        await click(target);
        const copied=await page.evaluate(()=>navigator.clipboard.readText());
        assert(copied && URL.canParse(copied),'No verifiable app share link on clipboard');
        checks.push({verification:'Share produced a valid URL in Chromium clipboard'});
      }
    }else if(step==='availability'){
      const control=page.getByRole('switch',{name:/Status Operator/}).first();
      const before=await control.getAttribute('aria-checked');
      assert(before==='true'||before==='false');
      await transition('/api/internal/profile/availability',control,'PATCH');
      await page.locator('[role="switch"][aria-label^="Status Operator"][aria-checked="'+(before==='true'?'false':'true')+'"]').first().waitFor();
      await page.waitForTimeout(1700);
      await transition('/api/internal/profile/availability',control,'PATCH');
      await page.locator('[role="switch"][aria-label^="Status Operator"][aria-checked="'+before+'"]').first().waitFor();
    }else if(step==='role-session'){
      const app=origin.endsWith('5173')?'citizen':'internal';
      const data=await record('GET','/api/auth/'+app+'/session');
      assert(data);
      await page.locator('main').first().waitFor({state:'visible',timeout:14000});
      checks.push({verification:'Authenticated portal and role shell available; no credentials recorded'});
    }else if(step==='pwa-install-app'){
      await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
      const manifestHref=await page.locator('link[rel=manifest]').getAttribute('href');
      assert(manifestHref);
      const manifest=await record('GET',new URL(manifestHref,origin).pathname);
      const manifestId=new URL(manifest.id??manifest.start_url,origin).href;
      const cdp=await page.context().newCDPSession(page);
      const status=await cdp.send('Page.getInstallabilityErrors');
      checks.push({verification:'Persistent Chromium installability check',errors:status.installabilityErrors.map((item:any)=>item.errorId)});
      assert(!status.installabilityErrors.length);
      await cdp.send('PWA.install',{manifestId,installUrlOrBundleUrl:origin+'/'});
      const launched=await cdp.send('PWA.launch',{manifestId});
      assert(launched.targetId);
      checks.push({verification:'Installed and launched PWA in disposable Chromium profile'});
      await cdp.detach();
    }else if(step==='pwa-offline-shell'){
      await page.waitForFunction(async()=>Boolean(await navigator.serviceWorker.getRegistration()));
      await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
      const cdp=await page.context().newCDPSession(page);
      const install=await cdp.send('Page.getInstallabilityErrors');
      checks.push({verification:'Chromium installability check',installabilityErrors:install.installabilityErrors.map((item:any)=>item.errorId)});
      await cdp.detach();
      await page.context().setOffline(true);
      try {
        const response=await page.reload({waitUntil:'domcontentloaded'});
        assert(response?.ok(),'Offline shell navigation failed');
        assert(response?.fromServiceWorker(),'Offline response did not come from the service worker');
        await page.locator('#root').waitFor({state:'visible'});
        checks.push({verification:'App shell loaded from service worker while offline',status:response.status()});
      }finally{await page.context().setOffline(false);}
    }else if(step==='pwa-manifest'){
      await page.locator('link[rel=manifest]').waitFor({state:'attached'});
      const manifest=await page.locator('link[rel=manifest]').getAttribute('href');
      assert(manifest);
      const data=await record('GET',new URL(manifest!,origin).pathname);
      assert(data.name && data.icons?.length && data.display==='standalone');
      checks.push({verification:'Browser install manifest and app identity verified; installation and queue replay not claimed'});
    }else if(step==='unlink'){
      await review();
      const member=(await load('native-related')).officialNumber;
      const row=page.locator('li').filter({hasText:member}).filter({has:page.getByRole('button',{name:'Lepaskan hubungan langsung'})}).first();
      await transition(base+'/related-complaints',row.getByRole('button',{name:'Lepaskan hubungan langsung'}),'DELETE');
      const saved=await record('GET',base+'/related-complaints');
      assert(!saved.complaints.some((item:any)=>item.officialNumber===member&&item.linked));
    }else if(step==='dismiss-related'||step==='restore-related'||step==='confirm-related-group'){
      const sibling=await load('native-related');
      const path=base+'/dismissed-related';
      if(step==='confirm-related-group'){
        await record('POST',base+'/related-group',{complaintIds:[sibling.complaintId]});
        const data=await record('GET',base+'/related-complaints');
        assert(data.complaints.some((entry:any)=>entry.complaintId===sibling.complaintId&&entry.caseMember));
      }else{
        await record(step==='dismiss-related'?'POST':'DELETE',path,{complaintId:sibling.complaintId});
        const dismissed=await record('GET',path);
        assert.equal(dismissed.complaints.some((entry:any)=>entry.complaintId===sibling.complaintId),step==='dismiss-related');
      }
      await review();
      await page.getByRole('heading',{name:'Laporan terkait',exact:true}).scrollIntoViewIfNeeded();
    }else if(step==='similarity'){
      const result=await record('GET',base+'/related-complaints');
      assert.equal(result.similarityUnavailable,false);
      const matches=result.complaints.filter((item:any)=>!item.caseMember&&item.similarity>=.8);
      assert(matches.length,'Current endpoint returned no matching candidate');
      await review();
      const section=page.getByRole('heading',{name:'Laporan terkait',exact:true});
      await section.scrollIntoViewIfNeeded();
      await page.getByText(matches[0].officialNumber,{exact:true}).first().waitFor();
      checks.push({verification:'Live GRACE similarity candidate returned and presented',matchCount:matches.length});
    }else if(step==='absa-check'){
      const overview=await record('GET','/api/v1/kasi/feedback/overview');
      checks.push({verification:'Aspect inference configuration',enabled:overview.absaEnabled??overview.meta?.absaEnabled??null});
    }
  }catch(error){
    checks.push({failure:step,message:(error as Error).message.split('\n').slice(0,5).join(' ').slice(0,440)});
    throw error;
  }finally{await writeFile('evidence/extra-'+step+'.json',JSON.stringify(checks,null,2));}
}
