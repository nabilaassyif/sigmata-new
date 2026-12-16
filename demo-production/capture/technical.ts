import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import type {Locator,Page,Response} from 'playwright';
import {lifecycle} from './lifecycle.ts';
import {moveTo,nativeCapture} from './native.ts';

const cases=async (name:string)=>JSON.parse(await readFile('evidence/'+name+'.json','utf8'));
async function click(control:Locator){
  await moveTo(control);
  await control.click();
}
async function action(page:Page, method:string, path:string, click:()=>Promise<unknown>){
  const [res]=await Promise.all([
    page.waitForResponse(r=>new URL(r.url()).pathname===path && r.request().method()===method,{timeout:15000}),click()
  ]);
  assert(res.ok(),method+' '+path+' HTTP '+res.status());
  return res;
}
export async function extension(page:Page, step:string, accounts:any){
  const useCompanion=(!process.env.SIGMATA_FEATURE_CASE && step==='staff-chat')||(process.env.DEMO_RFI_CASE==='related-case' && (step==='assign'||step.startsWith('rfi-')));
  const configuredCase=process.env.SIGMATA_FEATURE_CASE;
  const thisCase=useCompanion?(process.env.SIGMATA_COMPANION_CASE??'related-case'):(configuredCase??'technical-case');
  const ticket=await cases(thisCase);
  const reportText=thisCase==='native-case'?'Skenario teknis 1080p. Saluran tersumbat':thisCase==='native-related'?'Skenario pendamping 1080p. Saluran tersumbat':useCompanion?'Skenario pendamping. Saluran tersumbat':'Skenario teknis. Saluran tersumbat';
  const base='/api/v1/complaints/'+ticket.complaintId;
  const origin=new URL(page.url()).origin;
  const headers={Origin:origin};
  let stage='initialize';
  const checks:any[]=[];
  async function record(res:Response, name:string){checks.push({name,status:res.status()});return res.json()}
  async function review(){
    await page.locator('input[type=search]').fill(ticket.officialNumber);
    const control=page.locator('tr',{hasText:ticket.officialNumber}).getByRole('button',{name:'Tinjau'});
    await moveTo(control);
    await control.click();
    await page.getByRole('tab',{name:'Chat & RFI'}).waitFor();
  }
  try {
    stage=step;
    if(step==='close'){
      await review();
      await click(page.locator('footer').getByRole('button',{name:'Tutup Laporan Resmi',exact:true}));
      await record(await action(page,'POST',base+'/resolution/verify',()=>click(page.locator('footer').getByRole('button',{name:'Ya, Jalankan'}))),'operator closes resolved synthetic ticket');
      const final=await page.request.get(origin+base+'/effective');
      assert(final.ok());
      const result=await final.json();
      assert.equal(result.effective?.workflowStage??result.workflowStage,'closed');
      checks.push({name:'official closure persisted',status:final.status()});
    }
    if(step==='evidence-review'){
      await review();
      const before=page.getByText('Kondisi Awal (Sebelum Penanganan)',{exact:true});
      const after=page.getByText('Bukti Sesudah Penanganan (OPD)',{exact:true});
      await before.waitFor();
      await after.scrollIntoViewIfNeeded();
      await after.waitFor();
      const res=await page.request.get(origin+base+'/effective');
      assert(res.ok());
      const persisted=JSON.stringify(await res.json());
      assert(persisted.includes('simulasi-bukti-penyelesaian.png'));
      checks.push({name:'before/after evidence visible with persisted resolution attachment',status:res.status()});
    }
    if(step==='draft-resume'){
      const title='Simulasi draf tersimpan untuk dokumentasi teknis';
      await page.getByLabel('Judul Singkat').fill(title);
      await page.locator('#deskripsi-input').fill('Draf sintetis diisi dan dilanjutkan tanpa mengirim pengaduan.');
      await click(page.getByRole('button',{name:'Simpan sebagai Draf',exact:true}));
      const history=page.getByRole('button',{name:nativeCapture?/Riwayat & SLA/:'Riwayat',exact:!nativeCapture});
      if(!nativeCapture) await click(page.getByRole('button',{name:'Buka Menu'}));
      await click(history);
      const draft=page.getByText(title,{exact:true});
      await draft.waitFor();
      const drafts=await page.request.get(origin+'/api/v1/complaints/drafts');
      assert(drafts.ok() && JSON.stringify(await drafts.json()).includes(title));
      await click(draft.locator('../..').getByRole('button',{name:'Lanjutkan',exact:true}));
      assert.equal(await page.getByLabel('Judul Singkat').inputValue(),title);
      checks.push({name:'draft persisted and reopened in the browser',status:drafts.status()});
    }
    if(step==='public-upvote'){
      const card=page.locator('article.sig-feed-card').filter({hasText:reportText}).first();
      await click(card.getByRole('button',{name:/Dukung laporan/}));
      const target='/api/citizen/complaints/'+ticket.complaintId+'/upvote';
      const result=await record(await action(page,'POST',target,()=>click(page.getByRole('button',{name:'Upvote!',exact:true}))),'public upvote persisted');
      assert.equal(result.upvoted,true);
    }
    if(step==='sla-preview'){
      await page.locator('aside').filter({hasText:'Inventaris Versi Kebijakan'}).getByRole('button').first().click();
      await record(await action(page,'POST','/api/internal/admin/sla/preview',()=>click(page.getByRole('button',{name:'Hitung Pratinjau'}))),'server evaluates selected SLA version without publishing');
      await page.getByText('Kalender:',{exact:false}).last().scrollIntoViewIfNeeded();
    }
    if(step==='staff-chat'){
      await review();
      await page.getByRole('tab',{name:'Chat & RFI'}).click();
      const input=page.getByPlaceholder('Tulis pesan resmi ke pelapor / OPD terkait...');
      const message='Simulasi QA: koreksi lokasi sudah diterima dan dapat dilihat pada riwayat.';
      await input.fill(message);
      await record(await action(page,'POST',base+'/messages',()=>input.press('Enter')),'operator sends citizen-visible message');
      const saved=await page.request.get(origin+base+'/messages');
      assert(saved.ok() && JSON.stringify(await saved.json()).includes(message));
      await page.getByText(message,{exact:true}).last().scrollIntoViewIfNeeded();
      checks.push({name:'message persisted and visible on the operator screen',status:saved.status()});
    }
    if(step==='holiday-preview'){
      if(!await page.getByRole('button',{name:'Impor Hari Libur',exact:true}).isVisible()){
        await page.locator('aside').filter({hasText:'Daftar Kalender Kerja'}).getByRole('button').first().click();
      }
      await page.getByRole('button',{name:'Impor Hari Libur',exact:true}).click();
      await page.getByLabel('Daftar hari libur untuk diimpor').fill('2027-05-17, Simulasi kalender QA\n2027-05-17, Baris duplikat simulasi');
      const [res]=await Promise.all([
        page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/import-preview')),
        click(page.getByRole('button',{name:'Pratinjau Impor',exact:true}))
      ]);
      assert(res.ok());
      await record(res,'server validates calendar import without committing');
      await page.getByText('Siap Impor:',{exact:false}).waitFor();
    }
    if(step==='citizen-search'){
      await page.getByRole('button',{name:nativeCapture?'Jelajahi':'Cari Laporan',exact:true}).click();
      await page.getByRole('searchbox').or(page.getByPlaceholder('Cari laporan publik yang relevan')).first().fill(reportText);
      const [response]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname==='/api/citizen/feed' && new URL(r.url()).searchParams.get('q')===reportText),
        page.getByPlaceholder('Cari laporan publik yang relevan').press('Enter')
      ]);
      const search=await record(response,'keyword and period search through the API');
      assert(search.complaints.some((complaint:any)=>complaint.complaintId===ticket.complaintId));
      const card=page.locator('article.sig-feed-card').filter({hasText:reportText}).first();
      await card.waitFor();
      const target='/api/citizen/complaints/'+ticket.complaintId;
      await card.getByRole('button',{name:'Opsi lainnya'}).click();
      await card.getByRole('button',{name:'Konfirmasi warga sekitar'}).click();
      await page.getByRole('button',{name:/Sematkan Lokasi GPS/}).click();
      await page.getByRole('button',{name:/GPS Terverifikasi/}).waitFor();
      const corroboration=await record(await action(page,'POST',target+'/corroborate',()=>click(page.getByRole('button',{name:'Konfirmasi Valid'}))),'nearby citizen confirms with GPS');
      assert(typeof corroboration.distanceMeters==='number' && corroboration.distanceMeters<=5000);
    }
    if(step==='assign'){
      const res=await page.request.post(origin+'/api/v1/kasi/complaints/'+ticket.complaintId+'/reassign',{headers,data:{targetOperatorSubject:accounts.internal.opr_tng2.subject,reason:'Penugasan kasus demonstrasi teknis'}});
      if(res.ok()) checks.push({name:'assigned',status:res.status()});
      else {
        const body=await res.text();
        assert(res.status()===409 && /already|same/i.test(body),'Reassign HTTP '+res.status());
        checks.push({name:'already assigned',status:res.status()});
      }
    }
    if(step==='link'){
      const sibling=await cases(process.env.SIGMATA_COMPANION_CASE??'related-case');
      await review();
      const section=page.getByRole('heading',{name:'Laporan terkait',exact:true}).locator('..');
      await section.getByRole('heading',{name:'Laporan terkait',exact:true}).scrollIntoViewIfNeeded();
      const row=section.locator('li').filter({hasText:sibling.officialNumber}).first();
      const candidates=await page.request.get(origin+base+'/related-complaints');
      assert(candidates.ok());
      const list=await candidates.json();
      const suggestion=list.complaints.find((c:any)=>c.complaintId===sibling.complaintId);
      checks.push({name:'similarity candidate check',unavailable:list.similarityUnavailable,returned:Boolean(suggestion)});
      if (suggestion && !suggestion.linked) {
        const button=row.getByRole('button',{name:/Hubungkan laporan|Tambahkan hubungan langsung/});
        await record(await action(page,'POST',base+'/related-complaints',()=>click(button)),'link through browser');
      } else if (!suggestion) {
        const reply=await page.request.post(origin+base+'/related-complaints',{headers,data:{complaintId:sibling.complaintId}});
        assert(reply.ok(),'Manual link HTTP '+reply.status());
        checks.push({name:'manual link through API',status:reply.status()});
        await page.reload();
        await review();
        await section.getByRole('heading',{name:'Laporan terkait',exact:true}).scrollIntoViewIfNeeded();
      }
      await row.getByText('Satu kasus',{exact:false}).waitFor();
      const persisted=await page.request.get(origin+base+'/related-complaints');
      const data=await persisted.json();
      assert(data.complaints.some((c:any)=>c.complaintId===sibling.complaintId&&c.linked));
      checks.push({name:'link persisted',status:persisted.status()});
    }
    if(step==='rfi-create'||step==='rfi-review'){
      await review();
      await page.getByRole('tab',{name:'Chat & RFI'}).click();
      const panel=page.locator('section[aria-label="Permintaan Informasi Resmi (RFI)"]');
      if(step==='rfi-create'){
        await panel.getByRole('button',{name:'Terbitkan RFI Baru'}).click();
        await panel.locator('input[placeholder*="Alamat dan titik"]').fill('Mohon perjelas titik saluran tersumbat pada laporan simulasi.');
        await panel.locator('input[placeholder*="unggah foto"]').fill('Sebutkan kelurahan dan titik jalan.');
        const data=await record(await action(page,'POST',base+'/rfis',()=>click(panel.getByRole('button',{name:'Kirim RFI Resmi ke Pelapor'}))),'operator issues RFI');
        assert(data.rfiId);
        await writeFile('evidence/technical-rfi.json',JSON.stringify({rfiId:data.rfiId},null,2));
        await panel.getByText(/Mohon perjelas titik saluran/).first().waitFor();
      } else {
        const rfi=await cases('technical-rfi');
        await record(await action(page,'POST','/api/v1/rfis/'+rfi.rfiId+'/review',()=>click(panel.getByRole('button',{name:'Terima Jawaban',exact:true}))),'operator accepts response');
        const data=await page.request.get(origin+base+'/rfis');
        assert(data.ok());
        assert(JSON.stringify(await data.json()).includes('accepted'));
        checks.push({name:'accepted response persisted',status:data.status()});
      }
    }
    if(step==='rfi-reply'){
      const rfi=await cases('technical-rfi');
      if(!nativeCapture) await page.getByRole('button',{name:'Buka Menu'}).click();
      await page.getByRole('button',{name:nativeCapture?/Riwayat & SLA/:'Riwayat',exact:!nativeCapture}).click();
      await page.locator('article.sig-riwayat-card').filter({hasText:reportText}).first().click();
      await page.getByRole('button',{name:'Buka Chat',exact:true}).click({timeout:9000});
      await page.getByText(/Mohon perjelas titik saluran/).first().waitFor({timeout:9000});
      const state=await page.request.get(origin+base+'/rfis');
      assert(state.ok());
      const before=JSON.stringify(await state.json());
      if(!before.includes('responded') && !before.includes('accepted')){
        const sent=await page.request.post(origin+'/api/v1/rfis/'+rfi.rfiId+'/responses',{headers,data:{
          summaryNote:'Simulasi: saluran berada di tepi jalan dekat pertigaan.',
          items:[{fieldKey:'incident_location',proposedDistrict:'Cipondoh',proposedCity:'Kota Tangerang',proposedLatitude:-6.17835,proposedLongitude:106.63105}]
        }});
        assert(sent.ok(),'Citizen formal response HTTP '+sent.status());
        checks.push({name:'citizen sends formal response through API',status:sent.status()});
      }
      const saved=await page.request.get(origin+base+'/rfis');
      assert(saved.ok() && /responded|accepted/.test(JSON.stringify(await saved.json())));
      checks.push({name:'citizen response persisted',status:saved.status()});
    }
    if(['route','approve','feedback','feedback-view'].includes(step)) await lifecycle(page,step,accounts,thisCase);
    if(step==='opd-evidence'){
      await page.locator('aside nav button').filter({hasText:'Laporan'}).first().click();
      await page.getByRole('button',{name:new RegExp(ticket.officialNumber)}).first().click();
      const list=await page.request.get(origin+base+'/assignments');
      assert(list.ok());
      const assignments=(await list.json()).assignments;
      const assignment=assignments.find((item:any)=>item.status==='active')??assignments[0];
      await record(await action(page,'POST',base+'/assignments/'+assignment.assignmentId+'/accept',()=>click(page.getByRole('button',{name:'Terima Penugasan OPD'}))),'OPD accepts assignment');
      const note=page.getByPlaceholder('Jelaskan tindakan penanganan lapangan yang telah selesai...');
      await note.fill('Simulasi: petugas membersihkan saluran dan menguji kembali aliran air.');
      const png=await page.evaluate(()=>{
        const c=document.createElement('canvas');c.width=800;c.height=480;
        const g=c.getContext('2d')!;
        g.fillStyle='#65747d';g.fillRect(0,0,800,480);
        g.fillStyle='#263238';g.fillRect(130,55,530,300);
        g.fillStyle='#528d9e';g.fillRect(150,90,490,240);
        g.fillStyle='#b8d2d9';
        for(let x=155;x<650;x+=39)g.fillRect(x,91,12,224);
        g.fillStyle='#132a32';g.fillRect(0,360,800,120);
        g.fillStyle='#fff';g.font='bold 26px sans-serif';g.fillText('SIMULASI · SALURAN SETELAH DIBERSIHKAN',24,420);
        return c.toDataURL('image/png').split(',')[1];
      });
      const input=note.locator('..').locator('input[type=file]');
      const ev=await record(await action(page,'POST',base+'/resolution/evidence',()=>input.setInputFiles({name:'simulasi-bukti-penyelesaian.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')})),'OPD uploads resolution evidence');
      assert(ev.evidenceId);
      await page.getByText('1 bukti penyelesaian terlampir.').waitFor();
      await page.screenshot({path:'screenshots/opd-evidence-attached.png'});
      await page.waitForTimeout(3500);
      await record(await action(page,'POST',base+'/resolution',()=>click(page.getByRole('button',{name:'Ajukan Verifikasi Penyelesaian'}))),'OPD submits evidence with resolution');
      const download=await page.request.get(origin+base+'/evidence/'+ev.evidenceId);
      assert.equal(download.status(),200);
      assert.deepEqual(await download.body(),Buffer.from(png,'base64'));
      checks.push({name:'downloaded evidence matches upload',status:download.status(),evidenceId:ev.evidenceId});
    }
  }catch(error){
    checks.push({failure:stage,message:(error as Error).message.split('\n').slice(0,2).join(' ').slice(0,250)});
    throw error;
  }finally{
    await writeFile('evidence/'+(configuredCase??'technical')+'-actions-'+step+'.json',JSON.stringify(checks,null,2));
  }
}
