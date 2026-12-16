import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises';
const cards = [
 {id:'governance',title:'Satu laporan, satu alur',callout:'Pelaporan • Penanganan • Pengawasan',narration:'Ketika pengaduan tersebar, warga sulit mengetahui siapa yang menangani laporan. SIGMATA menyatukan pelaporan, penanganan, dan pengawasan.',duration:11},
 {id:'citizen',title:'Warga menyampaikan laporan',narration:'Warga dapat membuka formulir pengaduan dan menyiapkan uraian kejadian serta bukti foto.'},
 {id:'citizen-submit',title:'Pengaduan resmi diterima',narration:'Warga mengirim laporan dengan lokasi dan ilustrasi bukti. Sistem memberikan nomor laporan yang tercatat pada riwayat.',},
 {id:'operator',title:'Operator meninjau pengaduan',narration:'Operator menggunakan dasbor dan antrean laporan untuk menentukan pengaduan mana yang perlu ditinjau.'},
 {id:'operator-route',title:'GRACE membantu menilai rute',narration:'GRACE menyarankan kategori drainase. Operator tetap memverifikasi laporan dan menetapkan dinas yang bertanggung jawab.'},
 {id:'opd',title:'Ruang kerja OPD',narration:'Petugas dinas membuka ruang kerja sesuai lingkup instansinya untuk melihat penugasan.'},
 {id:'opd-resolution',title:'OPD mengirim hasil penanganan',narration:'Dinas menerima penugasan dan mengirim hasil penanganan. Status menunggu verifikasi operator.'},
 {id:'operator-approval',title:'Operator memverifikasi penyelesaian',narration:'Setelah meninjau hasil penanganan, operator menyetujui penyelesaian pengaduan.'},
 {id:'kasi',title:'Kepala Seksi memantau layanan',narration:'Kepala Seksi dapat memantau kepatuhan tenggat dan melihat pembagian beban kerja operator.'},
 {id:'kasi-intervention',title:'Kepala Seksi menyeimbangkan beban',narration:'Kepala Seksi dapat mengalihkan laporan kepada operator lain. Penugasan ulang tercatat dalam lingkungan uji.'},
 {id:'admin',title:'Aturan layanan dapat dikonfigurasi',narration:'Administrator meninjau kategori dan perutean laporan, kebijakan tenggat, serta kalender kerja.'},
 {id:'engineering',title:'Arsitektur SIGMATA',narration:'PWA warga dan portal petugas menggunakan API yang sama. Keycloak mengelola identitas. GRACE dirancang untuk memberi rekomendasi kepada operator.',duration:13},
 {id:'citizen-feedback-view',title:'Warga memberi penilaian',narration:'Warga melihat kembali pengaduan yang telah selesai. Penilaian tersimpan pada tiket yang sama.'},
 {id:'closing',title:'SIGMATA',callout:'Layanan publik berbantuan kecerdasan. Alur transparan. Tata kelola akuntabel.',narration:'Mendukung SDG 16, Perdamaian, Keadilan, dan Kelembagaan yang Tangguh.',duration:9}
];
const timeline=[];
await mkdir('public',{recursive:true});
for(const card of cards){
 let clip=null;
 let duration=card.duration;
 if(!duration){
  const evidence=await readFile('evidence/'+card.id+'.json','utf8').then(JSON.parse).catch(()=>null);
  if(evidence?.status!=='verified' && card.id==='citizen-feedback-view'){
   const result=await readFile('evidence/lifecycle-feedback.json','utf8').then(JSON.parse).catch(()=>[]);
   if(result.some((entry:{status:number})=>entry.status===201)){const report=JSON.parse(await readFile('evidence/primary-case.json','utf8')); timeline.push({...card,clip:null,callout:report.officialNumber+' · Penilaian tersimpan',frames:9*60});}
   continue;
  }
  if(evidence?.status!=='verified') continue;
  clip=card.id+'.webm';
  if(!(await stat('recordings/'+clip)).size) continue;
  await copyFile('recordings/'+clip,'public/'+clip);
  duration={citizen:12,'citizen-submit':16,operator:12,'operator-route':12,opd:8,'opd-resolution':9,'operator-approval':12,kasi:12,'kasi-intervention':7,admin:12,'citizen-feedback-view':9}[card.id];
 }
 timeline.push({...card,clip,frames:duration*60});
}
let offset=0;
const time=(seconds:number)=>new Date(seconds*1000).toISOString().slice(11,23).replace('.',',');
const cues=timeline.map((item,index)=>{
 const start=offset;
 offset+=item.frames/60;
 return (index+1)+'\n'+time(start)+' --> '+time(offset)+'\n'+item.narration;
});
await writeFile('compositions/timeline.json',JSON.stringify(timeline,null,2));
await writeFile('narration/TIMING.json',JSON.stringify(timeline,null,2));
await writeFile('narration/SUBTITLES_ID.srt',cues.join('\n\n')+'\n');
await writeFile('narration/SCRIPT_ID.md','# Naskah Bahasa Indonesia\n\n'+timeline.map(item=>'## '+item.title+'\n\n'+item.narration).join('\n\n')+'\n');
