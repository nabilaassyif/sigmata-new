import {readFile,writeFile} from 'node:fs/promises';
const file='RECORDING_PLAN.json';
const plan=JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
const titles:Record<string,string[]>={
 operator:['Operational dashboard','Complaint queue'],
 citizen:['Public feed','Complaint submission form'],
 opd:['Agency dashboard and scope'],
 kasi:['Executive dashboard','SLA compliance','Operator workload'],
 admin:['Category-to-agency routing','SLA version inventory','Working calendar'],
 'technical-kasi-performance':['Complaint supervision','Operator performance','Agency performance'],
 'technical-kasi-patterns':['Complaint trends and bottlenecks','Geospatial patterns','Viral complaints'],
 'technical-kasi-governance':['Citizen feedback and aspect analytics','Supervisory audit history'],
 'technical-admin-access':['Administration dashboard','Staff management','Role matrix'],
 'technical-admin-organizations':['Municipality configuration','Agency and department configuration'],
 'technical-admin-audit':['Administrative audit log','Integration health'],
 'technical-operator-map':['Operator map','Operator profile']
};
const idFor=(name:string)=>'raw-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');
const raw:any[]=[];
for(const [source,features] of Object.entries(titles)){
 const scene=plan.scenes.find((s:any)=>s.id===source);
 for(const [index,feature] of features.entries()){
  if(!scene.shots[index]) continue;
  raw.push({id:idFor(feature),role:scene.role,title:feature,sourceScene:source,shots:[{...scene.shots[index],holdMs:3200}]});
 }
}
const workflows=[
 ['Complaint submission','citizen_1','/',{submit:'native-case',click:'Buat Laporan Baru',expect:'Bukti Foto Wajib'}],
 ['Companion report','citizen_1','/',{submit:'native-related',click:'Buat Laporan Baru',expect:'Bukti Foto Wajib'}],
 ['Private citizen report','citizen_1','/',{submit:'native-private',click:'Buat Laporan Baru',expect:'Bukti Foto Wajib'}],
 ['Confidential oversight report','citizen_1','/',{submit:'native-oversight',click:'Buat Laporan Baru',expect:'Bukti Foto Wajib'}],
 ['Submit a report for advanced RFI','citizen_1','/',{submit:'native-rfi-fix',click:'Buat Laporan Baru',expect:'Bukti Foto Wajib'}],
 ['Operator reassignment','kasi_tng','/beban-kerja',{technical:'assign'}],
 ['Related case linkage','opr_tng2','/laporan',{technical:'link'}],
 ['Operator RFI issuance','opr_tng2','/laporan',{technical:'rfi-create'}],
 ['Citizen RFI reply','citizen_1','/',{technical:'rfi-reply'}],
 ['RFI review and acceptance','opr_tng2','/laporan',{technical:'rfi-review'}],
 ['Operator sends citizen-visible chat','opr_tng2','/laporan',{technical:'staff-chat'}],
 ['GRACE review and disposition','opr_tng2','/laporan',{technical:'route'}],
 ['OPD acceptance and resolution evidence','opd_pupr','/',{technical:'opd-evidence'}],
 ['Operator resolution approval','opr_tng2','/laporan',{technical:'approve'}],
 ['Before and after resolution evidence','opr_tng2','/laporan',{technical:'evidence-review'}],
 ['Citizen submits satisfaction feedback','citizen_1','/',{technical:'feedback'}],
 ['Citizen views persisted satisfaction rating','citizen_1','/',{technical:'feedback-view'}],
 ['Official complaint closure','opr_tng2','/laporan',{technical:'close'}],
 ['Public search and GPS confirmation','citizen_2','/',{technical:'citizen-search'}],
 ['Save and reopen a complaint draft','citizen_1','/',{technical:'draft-resume',click:'Buat Laporan Baru',expect:'Bukti Foto Wajib'}],
 ['Vote for a public complaint','citizen_2','/',{technical:'public-upvote'}],
 ['SLA calculation preview','adm_tng','/kebijakan-sla',{technical:'sla-preview'}],
 ['Holiday import preview','adm_tng','/kalender-kerja',{technical:'holiday-preview'}]
] as const;
for(const [title,role,path,step] of workflows)raw.push({id:idFor(title),role,title,shots:[{path,...step,holdMs:3500}]});
const extras=[
 ['Route companion case for exception testing','opr_tng2','/laporan','exception-route'],
 ['OPD returns an assignment','opd_pupr','/','opd-return'],
 ['Operator inspects a previously returned assignment','opr_tng2','/laporan','returned-history'],
 ['Operator redispatches a returned case','opr_tng2','/laporan','redispatch'],
 ['OPD submits first resolution','opd_pupr','/','opd-first-resolution'],
 ['Operator requests a resolution revision','opr_tng2','/laporan','request-revision'],
 ['OPD resubmits revised resolution','opd_pupr','/','opd-revised-resolution'],
 ['Citizen withdraws an upvote','citizen_2','/','undo-vote'],
 ['Citizen shares a public complaint','citizen_2','/','share'],
 ['Operator changes task availability','opr_tng1','/dashboard','availability'],
 ['Authenticated citizen role portal','citizen_1','/','role-session'],
 ['Authenticated operator role portal','opr_tng2','/dashboard','role-session'],
 ['PWA install manifest','citizen_1','/','pwa-manifest'],
 ['PWA installability and offline shell','citizen_1','/','pwa-offline-shell'],
 ['Install and launch PWA in a disposable desktop profile','citizen_1','/','pwa-install-app'],
 ['Operator unlinks related reports','opr_tng2','/laporan','unlink'],
 ['GRACE live similarity suggestions','opr_tng2','/laporan','similarity'],
 ['Operator dismisses a related suggestion','opr_tng2','/laporan','dismiss-related'],
 ['Operator restores a dismissed suggestion','opr_tng2','/laporan','restore-related'],
 ['Operator confirms a related case group','opr_tng2','/laporan','confirm-related-group'],
 ['Citizen satisfaction analytics refresh','kasi_tng','/kepuasan','absa-check'],
 ['Assign the advanced RFI case','kasi_tng','/beban-kerja','rfi-evidence-request'],
 ['Issue an RFI for additional evidence','opr_tng2','/laporan','rfi-evidence-issue'],
 ['Open formal RFI from history and attach evidence','citizen_1','/','rfi-browser-attachment'],
 ['Operator requests further RFI clarification','opr_tng2','/laporan','rfi-follow-up'],
 ['Citizen submits follow-up clarification','citizen_1','/','rfi-resubmit'],
 ['Operator rejects an RFI response','opr_tng2','/laporan','rfi-reject'],
 ['Operator cancels a redundant RFI','opr_tng2','/laporan','rfi-cancel'],
 ['Open a synthetic chat for a reconnect test','opr_tng2','/laporan','offline-prepare'],
 ['Citizen offline queue and message replay','citizen_1','/','offline-queue'],
 ['Operator sends an internal coordination note','opr_tng2','/laporan','internal-chat'],
 ['Citizen sends chat context for review','citizen_1','/','citizen-review-context'],
 ['Citizen read receipt and channel visibility','citizen_1','/','chat-receipt'],
 ['Operator selects reviewed chat context','opr_tng2','/laporan','reviewed-chat'],
 ['Administrator redacts a synthetic chat message','adm_tng','/audit-log','chat-redact'],
 ['Operator verifies a redacted chat message','opr_tng2','/laporan','verify-redaction'],
 ['Administrator configures a synthetic agency and department','adm_tng','/opd','admin-org'],
 ['Administrator creates a category routing rule','adm_tng','/kategori-routing','admin-routing'],
 ['Administrator saves a working calendar exception','adm_tng','/kalender-kerja','admin-calendar'],
 ['Administrator provisions staff and assigns a role','adm_tng','/staf','admin-staff-role'],
 ['Administrator publishes a future synthetic SLA version','adm_tng','/kebijakan-sla','admin-policy'],
 ['Citizen updates a profile avatar','citizen_2','/','citizen-avatar'],
 ['Operator saves staff profile changes','opr_tng1','/profil','staff-profile-save']
];
for(const [title,role,path,extra] of extras)raw.push({id:idFor(title),role,title,shots:[{path,extra,holdMs:4000}]});
plan.scenes=plan.scenes.filter((s:any)=>!s.id.startsWith('raw-')).concat(raw);
await writeFile(file,JSON.stringify(plan,null,2));
