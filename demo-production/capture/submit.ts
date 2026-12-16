import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import type {Page} from 'playwright';

export async function submitComplaint(page:Page, name='primary-case'){
  const main = name==='technical-case' || name==='native-case';
  const companion = name==='related-case' || name==='native-related';
  const restricted=name==='native-private'||name==='native-oversight';
  const oversight=name==='native-oversight';
  const title=restricted?(oversight?'Simulasi QA: laporan pengawasan rahasia':'Simulasi QA: laporan layanan privat'):main?'Simulasi teknis: saluran tersumbat di Cipondoh':companion?'Simulasi pendamping: saluran tersumbat di Cipondoh':'Simulasi: drainase tersumbat di Cipondoh';
  await page.getByLabel('Judul Singkat').fill(title);
  const prefix=name==='native-rfi-fix'?'Skenario RFI lanjutan 1080p. ':name==='native-case'?'Skenario teknis 1080p. ':name==='native-related'?'Skenario pendamping 1080p. ':main?'Skenario teknis. ':companion?'Skenario pendamping. ':'Skenario demonstrasi. ';
  await page.locator('#deskripsi-input').fill(prefix+'Saluran tersumbat sampah dan air menggenang di tepi jalan setelah hujan.');
  await page.locator('.sig-form__location-link').click();
  await page.getByLabel('Kecamatan',{exact:true}).fill('Cipondoh');
  await page.getByLabel('Kota',{exact:true}).fill('Kota Tangerang');
  await page.getByRole('button',{name:/Sematkan Koordinat GPS/}).click();
  await page.getByRole('button',{name:/GPS Terpasang/}).waitFor();
  await page.getByRole('button',{name:'Simpan',exact:true}).click();
  if(oversight){
    await page.locator('.sig-dropdown__trigger').first().click();
    await page.getByRole('button',{name:'Whistleblower',exact:true}).click();
  }else if(restricted){
    await page.getByRole('switch',{name:/Tampilkan di Beranda Publik/}).click();
  }
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=800;c.height=480;
    const g=c.getContext('2d')!;
    g.fillStyle='#828581';g.fillRect(0,0,800,480);
    g.fillStyle='#292e31';g.fillRect(120,80,560,275);
    g.fillStyle='#667e7e';g.fillRect(143,215,501,104);
    g.fillStyle='#3d4245';
    for(let x=150;x<690;x+=40)g.fillRect(x,82,18,275);
    g.fillStyle='#7d5b36';
    for(let i=0;i<32;i++)g.fillRect(174+(i*71)%432,189+(i*53)%112,26,10);
    g.fillStyle='#131918';g.fillRect(0,396,800,84);
    g.fillStyle='white';g.font='bold 30px sans-serif';g.fillText('ILUSTRASI SINTETIS · DRAINASE',30,450);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]').first().setInputFiles({name:'ilustrasi-sintetis.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button',{name:oversight?'Kirim Laporan Whistleblower':'Laporkan dan posting'}).click();
  const submitted=page.waitForResponse(r=>r.request().method()==='POST' && /\/drafts\/[^/]+\/submit$/.test(new URL(r.url()).pathname));
  await page.getByRole('button',{name:oversight?'Kirim Laporan Whistleblower':'Ya, Kirim Resmi'}).last().click();
  const response=await submitted;
  assert(response.ok(),'Submit must succeed');
  const result=await response.json();
  assert(result.complaintId,'Submit response must contain the complaint ID');
  const origin=new URL(page.url()).origin;
  const saved=await page.request.get(origin+'/api/citizen/complaints/'+result.complaintId);
  assert.equal(saved.status(),200);
  if(restricted){
    const body=await saved.json();
    const record=body.complaint??body;
    assert.equal(record.isPublic,false);
    if(oversight){
      const original=await page.request.get(origin+'/api/v1/complaints/'+result.complaintId+'/original');
      assert(original.ok());
      const source=await original.json();
      assert.equal((source.original??source).complaintType,'oversight');
    }
    const feed=await page.request.get(origin+'/api/citizen/feed?q='+encodeURIComponent(title));
    assert(feed.ok());
    assert(!(await feed.json()).complaints.some((item:any)=>item.complaintId===result.complaintId));
  }
  await writeFile('evidence/'+name+'.json',JSON.stringify({complaintId:result.complaintId,officialNumber:result.officialNumber,created:'browser submit',submitStatus:response.status(),persistedReadStatus:saved.status()},null,2));
  await page.getByText(/Terima Kasih|Lihat Riwayat|Lacak Laporan/i).first().waitFor({state:'visible',timeout:8000});
}
