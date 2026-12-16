import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import ffmpeg from 'ffmpeg-static';

const specs=[
 ['technical-link','Laporan terkait','Operator menghubungkan dua laporan sintetis. Hubungan yang tersimpan tampil pada kasus. Saran kemiripan sedang tidak tersedia.'],
 ['technical-rfi-create-companion','Permintaan informasi resmi','Operator meminta klarifikasi lokasi sebelum melanjutkan penanganan.'],
 ['technical-rfi-reply-companion','Warga menjawab RFI','Setelah melihat permintaan di percakapan, pelapor mengirim koreksi lokasi. Jawaban resmi dikirim dan diverifikasi melalui API.'],
 ['technical-rfi-review-companion','Operator meninjau jawaban','Operator menerima jawaban. Status penerimaan tersimpan pada permintaan informasi.'],
 ['technical-route','Rekomendasi dan perutean','GRACE memberi saran klasifikasi. Operator menetapkan kategori dan instansi, dengan transisi diverifikasi melalui API.'],
 ['technical-opd-evidence','Unggah bukti penyelesaian','OPD menerima penugasan, mengunggah ilustrasi sintetis setelah penanganan, lalu mengirim bukti bersama catatan penyelesaian.'],
 ['technical-approve','Verifikasi akhir','Operator meninjau dan menyetujui penyelesaian tiket yang memiliki lampiran.'],
 ['technical-citizen-search','Pencarian dan konfirmasi warga','Pencarian memfilter laporan di server. Konfirmasi warga menggunakan koordinat untuk memastikan jarak.'],
 ['technical-operator-map','Peta dan profil operator','Operator membuka tampilan peta dan profilnya. Peta memakai data lokasi yang tersedia pada lingkungan uji.'],
 ['technical-kasi-performance','Supervisi kinerja','Kepala Seksi meninjau antrean pengaduan dan membandingkan kinerja operator serta OPD.'],
 ['technical-kasi-patterns','Tren dan sebaran pengaduan','Kepala Seksi memeriksa volume, hambatan alur, sebaran wilayah, dan pengaduan yang mendapat perhatian publik.'],
 ['technical-kasi-governance','Umpan balik dan jejak intervensi','Dasbor menampilkan tampilan kepuasan warga dan riwayat keputusan supervisi.'],
 ['technical-admin-access','Staf dan hak akses','Administrator membuka dasbor sistem, inventaris staf, dan matriks peran.'],
 ['technical-admin-organizations','Organisasi pemerintah daerah','Administrator melihat konfigurasi pemerintah daerah dan organisasi perangkat daerah.'],
 ['technical-admin-audit','Audit dan kesehatan integrasi','Administrator memeriksa catatan audit dan status integrasi yang tersedia pada lingkungan uji.'],
 ['technical-sla-preview','Simulasi tenggat SLA','Administrator menghitung tenggat dari versi kebijakan yang dipilih sebelum menerapkan perubahan.'],
 ['technical-holiday-preview','Validasi kalender kerja','Administrator memeriksa entri hari libur yang siap diimpor, duplikat, dan tidak valid sebelum menyimpan.'],
 ['technical-staff-chat','Percakapan tindak lanjut','Operator mengirim pesan yang dapat dibaca pelapor. Pesan tampil pada percakapan dan tersimpan di server.']
];
const timeline:any[]=[{id:'technical-intro',title:'SIGMATA · Demonstrasi teknis',callout:'Alur pengaduan, supervisi, dan administrasi',narration:'Fitur direkam dari aplikasi yang berjalan dengan akun dan data sintetis.',clip:null,frames:420}];
await mkdir('public',{recursive:true});
for (const [id,title,narration] of specs){
 const record=await readFile('evidence/'+id+'.json','utf8').then(JSON.parse).catch(()=>null);
 if(record?.status!=='verified') continue;
 const clip=id+'.webm';
 const file='recordings/'+clip;
 const metadata=spawnSync(ffmpeg!,['-hide_banner','-i',file],{encoding:'utf8'}).stderr;
 const length=metadata.match(/Duration: (\d+):(\d+):([\d.]+)/);
 if(!length) throw new Error('Missing duration for '+clip);
 const frames=Math.round((Number(length[1])*3600+Number(length[2])*60+Number(length[3]))*60);
 if(frames<60) continue;
 await copyFile(file,'public/'+clip);
 timeline.push({id,title,narration,clip,frames});
}
timeline.push({id:'technical-closing',title:'SIGMATA',callout:'Administrasi yang dapat ditelusuri',narration:'Demonstrasi ini mendukung SDG 16, Perdamaian, Keadilan, dan Kelembagaan yang Tangguh.',clip:null,frames:420});
let time=0;
const srt=(t:number)=>new Date(t*1000).toISOString().slice(11,23).replace('.',',');
const entries=timeline.map((scene,i)=>{
 const start=time;
 time+=scene.frames/60;
 return {scene:scene.id, startSeconds:start,endSeconds:time, record:scene.clip?'evidence/'+scene.id+'.json':null, srt:(i+1)+'\n'+srt(start)+' --> '+srt(time)+'\n'+scene.narration};
});
await writeFile('compositions/timeline-technical.json',JSON.stringify(timeline,null,2));
await writeFile('evidence/TECHNICAL_SCENE_MANIFEST.json',JSON.stringify({durationSeconds:time,scenes:entries.map(({srt,...entry})=>entry)},null,2));
await writeFile('narration/SUBTITLES_TECHNICAL_ID.srt',entries.map(x=>x.srt).join('\n\n')+'\n');
await writeFile('narration/SCRIPT_TECHNICAL_ID.md','# Naskah demonstrasi teknis\n\n'+timeline.map(s=>'## '+s.title+'\n\n'+s.narration).join('\n\n')+'\n');
