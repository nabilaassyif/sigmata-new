import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import type {Page} from 'playwright';
import {nativeCapture} from './native.ts';

export async function lifecycle(page:Page, phase:string, accounts:any, caseName='primary-case'){
  const root=new URL(page.url()).origin;
  assert(['http://localhost:5173','http://localhost:5174'].includes(root));
  const qa=await fetch('http://localhost:18081/realms/sigmata/.well-known/openid-configuration');
  assert.equal(qa.status,200);
  const data=JSON.parse(await readFile('evidence/'+caseName+'.json','utf8'));
  assert.equal(data.created,'browser submit');
  assert.match(data.complaintId,/^[0-9a-f-]{36}$/);
  const path='/api/v1/complaints/'+data.complaintId;
  const log:Array<{action:string,status:number}>=[];
  async function post(action:string, suffix:string, body:object){
    const res=await page.request.post(root+suffix,{headers:{Origin:root},data:body});
    log.push({action,status:res.status()});
    await writeFile('evidence/lifecycle-'+(caseName==='primary-case'?'':caseName+'-')+phase+'.json',JSON.stringify(log,null,2));
    assert(res.ok(),action+' returned '+res.status());
    return res.json();
  }
  if(phase==='reassign'){
    await post('kasi reassignment','/api/v1/kasi/complaints/'+data.complaintId+'/reassign',{
      targetOperatorSubject:accounts.internal.opr_tng2.subject,reason:'Simulasi pembagian beban kerja untuk demonstrasi'
    });
    await page.reload();
  }
  if(phase==='route'||phase==='approve'){
    await page.locator('input[type=search]').fill(data.officialNumber);
    await page.locator('tr',{hasText:data.officialNumber}).getByRole('button',{name:'Tinjau'}).click();
    const dialog=page.getByRole('dialog',{name:/./}).first();
    await page.getByText('Bukti & Lampiran',{exact:false}).first().waitFor();
    if(phase==='approve'){
      const approve=page.locator('footer').getByRole('button',{name:'Setujui Penyelesaian',exact:true});
      await approve.waitFor({state:'visible',timeout:8000});
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.url().endsWith(path+'/resolution/verify')&&r.request().method()==='POST'),
        approve.click()
      ]);
      assert(response.ok(),'Operator approval must succeed');
      log.push({action:'operator reviews resolution in browser',status:response.status()});
      await writeFile('evidence/lifecycle-'+(caseName==='primary-case'?'':caseName+'-')+phase+'.json',JSON.stringify(log,null,2));
    }else{
      await page.getByRole('tab',{name:/Klasifikasi & Disposisi AI/}).click();
      const predictions=await page.request.get(root+path+'/predictions');
      assert.equal(predictions.status(),200);
      const prediction=await predictions.json();
      const recorded=JSON.stringify(prediction);
      const graceStem=caseName==='primary-case'?'grace':caseName+'-grace';
      await writeFile('evidence/'+graceStem+'.json',JSON.stringify({reads:predictions.status(),hasDrainageRecommendation:recorded.includes('DRAINASE')},null,2));
      await page.screenshot({path:'screenshots/'+(caseName==='primary-case'?'actual-grace':caseName+'-grace')+'.png'});
      await page.waitForTimeout(5000);
      await post('operator verification',path+'/verify',{decision:'approve',reason:'Simulasi verifikasi laporan drainase'});
      const agency='Dinas Pekerjaan Umum dan Penataan Ruang';
      await post('operator classification',path+'/classification-decisions',{decisionType:'manual_classification',category:'DRAINASE',agency});
      await post('operator disposition',path+'/assignments',{agency,note:'Simulasi pembersihan saluran'});
    }
    const effective=await page.request.get(root+path+'/effective');
    assert.equal(effective.status(),200);
    const parsed=await effective.json();
    const stage=parsed.effective?.workflowStage??parsed.workflowStage;
    assert.equal(stage,phase==='route'?'pending_opd_acceptance':'resolved');
    await page.reload();
    await page.locator('input[type=search]').fill(data.officialNumber);
    await page.locator('tr',{hasText:data.officialNumber}).waitFor();
  }
  if(phase==='resolve'){
    const res=await page.request.get(root+path+'/assignments');
    assert(res.ok());
    const raw=await res.json();
    const assignments=Array.isArray(raw)?raw:raw.assignments;
    const assignment=assignments[0];
    assert(assignment?.assignmentId);
    await post('OPD accepts assignment',path+'/assignments/'+assignment.assignmentId+'/accept',{});
    await post('OPD sends resolution',path+'/resolution',{resolutionNote:'Simulasi: sumbatan dibersihkan dan aliran air kembali lancar.',evidenceIds:[]});
    const effective=await page.request.get(root+path+'/effective');
    assert(effective.ok());
    const body=await effective.json();
    assert.equal(body.effective?.workflowStage??body.workflowStage,'pending_resolution_review');
    await page.reload();
  }
  if(phase==='feedback-view'){
    if(!nativeCapture) await page.getByRole('button',{name:'Buka Menu'}).click();
    await page.getByRole('button',{name:nativeCapture?/Riwayat & SLA/:'Riwayat',exact:!nativeCapture}).click();
    const reportText=caseName==='native-case'?'Skenario teknis 1080p. Saluran tersumbat':'Skenario demonstrasi. Saluran tersumbat';
    await page.locator('article.sig-riwayat-card').filter({hasText:reportText}).first().click({timeout:9000});
    await page.getByLabel('Penilaian Terkirim').waitFor({state:'visible'});
    await page.getByLabel('Penilaian Terkirim').scrollIntoViewIfNeeded();
    const saved=await page.request.get(root+path+'/feedback');
    assert(saved.ok());
    assert(JSON.stringify(await saved.json()).includes('laporan ditangani'));
  }
  if(phase==='feedback'){
    const own=await page.request.get(root+'/api/citizen/complaints/'+data.complaintId);
    assert(own.ok());
    const body=await own.json();
    assert.equal(body.workflowStage??body.complaint?.workflowStage,'resolved');
    await post('citizen feedback',path+'/feedback',{serviceRating:5,speedRating:4,comment:'Simulasi: laporan ditangani dan statusnya dapat dipantau.'});
    const saved=await page.request.get(root+path+'/feedback');
    assert(saved.ok());
    const feedback=await saved.json();
    assert(JSON.stringify(feedback).includes('laporan ditangani'));
  }
}
