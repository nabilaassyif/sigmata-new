export interface ComplaintReport {
  id: string
  no: number
  tanggal: string
  lokasi: string
  kecamatan: string
  isuHal: string
  kategori: string
  isPublic: boolean
  jumlahLaporanSerupa: number
  status: 'Baru masuk' | 'Perlu Review Manual' | 'Ditugaskan ke OPD' | 'Sedang Ditangani' | 'Selesai'
  assignedAgencyId?: string
  assignedAgencyName?: string
  assignedAt?: string
  whatsappNotificationStatus?: 'Terkirim' | 'Gagal' | 'Pending'
  whatsappRecipient?: string
  confidenceScore: number // 0-100%
  confidenceStatus: 'Yakin (Otomatis)' | 'Ragu-ragu (Perlu Review)'
  description: string
  pelapor: string
  fotoUrl?: string
  koordinat: { lat: number; lng: number }
  similarReportsPreview?: {
    id: string
    waktu: string
    catatan: string
    jarakMeter: number
  }[]
}

export interface HotspotArea {
  id: string
  nama: string
  wilayah: string
  isuUtama: string
  kategori: string
  jumlahLaporan: number
  lonjakanPersen: string
  statusUrgensi: 'Tinggi' | 'Sedang' | 'Normal'
  lat: number
  lng: number
  radiusMeter: number
  deskripsi: string
}

export interface OPD {
  id: string
  code: string
  nama: string
  kategoriHandled: string[]
  whatsappNumber: string
  liaisonOfficer: string
  slaTargetHours: number
}

export const OPDS_LIST: OPD[] = [
  {
    id: 'opd-dishub',
    code: 'DISHUB',
    nama: 'Dinas Perhubungan',
    kategoriHandled: ['Jalan & Transportasi', 'Lalu Lintas & Lampu Jalan', 'Parkir Liar', 'Rambu & Traffic Light'],
    whatsappNumber: '+62 812-9844-1101',
    liaisonOfficer: 'Budi Santoso, S.Tr.Tra (Koordinator Lapangan Dishub)',
    slaTargetHours: 24,
  },
  {
    id: 'opd-binamarga',
    code: 'BINA_MARGA',
    nama: 'Dinas Bina Marga',
    kategoriHandled: ['Jalan & Transportasi', 'Jalan Rusak & Berlubang', 'Trotoar & JPO', 'Jembatan'],
    whatsappNumber: '+62 813-8821-2245',
    liaisonOfficer: 'Ir. Hendra Wijaya (Kasi Pemeliharaan Jalan)',
    slaTargetHours: 48,
  },
  {
    id: 'opd-pln-esdm',
    code: 'PLN_ESDM',
    nama: 'PLN UID / Dinas ESDM',
    kategoriHandled: ['Penerangan Jalan & Kelistrikan', 'Kabel Menjuntai', 'Trafo & Tiang Listrik'],
    whatsappNumber: '+62 811-2099-3388',
    liaisonOfficer: 'Ahmad Fauzi (Posko Reaksi Cepat Kelistrikan)',
    slaTargetHours: 12,
  },
  {
    id: 'opd-satpolpp',
    code: 'SATPOL_PP',
    nama: 'Satuan Polisi Pamong Praja (Satpol PP)',
    kategoriHandled: ['Ketertiban Umum', 'Premanisme & Pungli', 'Pedagang Kaki Lima Liar', 'Iklan/Spanduk Liar'],
    whatsappNumber: '+62 815-7733-4412',
    liaisonOfficer: 'Kompol (Purn) Suryadi (Kanit Trantibum)',
    slaTargetHours: 6,
  },
  {
    id: 'opd-dlh',
    code: 'DLH',
    nama: 'Dinas Lingkungan Hidup',
    kategoriHandled: ['Kebersihan & Sampah', 'Penumpukan Sampah Liar', 'Pohon Tumbang', 'Polusi Udara'],
    whatsappNumber: '+62 812-4455-6677',
    liaisonOfficer: 'Ratna Dewi, M.Env (Kabid Pengelolaan Sampah)',
    slaTargetHours: 24,
  },
  {
    id: 'opd-sda',
    code: 'DSDA',
    nama: 'Dinas Sumber Daya Air',
    kategoriHandled: ['Drainase & Banjir', 'Saluran Air Mampet', 'Pompa Banjir'],
    whatsappNumber: '+62 813-9988-7711',
    liaisonOfficer: 'Bambang Irawan, ST (Satgas Banjir)',
    slaTargetHours: 24,
  },
]

export const INITIAL_COMPLAINTS: ComplaintReport[] = [
  {
    id: 'LAP-2026-1189',
    no: 1,
    tanggal: '17 Nov 2026',
    lokasi: 'Grogol, Jakarta Barat',
    kecamatan: 'Grogol Petamburan',
    isuHal: 'Jalan Rusak',
    kategori: 'Jalan & Transportasi',
    isPublic: true,
    jumlahLaporanSerupa: 128,
    status: 'Baru masuk',
    confidenceScore: 42,
    confidenceStatus: 'Ragu-ragu (Perlu Review)',
    description: 'Banyak lubang besar berdiameter 1 meter di Jalan Kyai Tapa dekat Roxy Grogol. Sangat berbahaya bagi pengendara motor saat malam hari atau hujan tergenang.',
    pelapor: 'Warga Grogol (Anonim via Mobile App)',
    fotoUrl: 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=600&auto=format&fit=crop&q=80',
    koordinat: { lat: -6.1674, lng: 106.7892 },
    similarReportsPreview: [
      { id: 'LAP-2026-1188', waktu: '17 Nov 2026 14:15', catatan: 'Aspal mengelupas parah di depan halte Transjakarta Grogol', jarakMeter: 45 },
      { id: 'LAP-2026-1187', waktu: '17 Nov 2026 13:40', catatan: 'Lubang dalam bikin velg motor penyok', jarakMeter: 120 },
      { id: 'LAP-2026-1186', waktu: '17 Nov 2026 11:22', catatan: 'Mohon segera ditambal, tadi pagi ada pengendara jatuh', jarakMeter: 80 },
    ],
  },
  {
    id: 'LAP-2026-1142',
    no: 2,
    tanggal: '17 Nov 2026',
    lokasi: 'Perempatan Slipi, Jakarta Barat',
    kecamatan: 'Palmerah',
    isuHal: 'Lampu Merah & Penerangan Mati',
    kategori: 'Lalu Lintas & Lampu Jalan',
    isPublic: true,
    jumlahLaporanSerupa: 84,
    status: 'Baru masuk',
    confidenceScore: 48,
    confidenceStatus: 'Ragu-ragu (Perlu Review)',
    description: 'Traffic light mati total di perempatan Slipi Jaya arah Tomang sejak kemarin malam. Lalu lintas semrawut dan lampu PJU jalanan sekitar juga padam.',
    pelapor: 'Dimas Aditya',
    fotoUrl: 'https://images.unsplash.com/photo-1545459720-aac8509eb02c?w=600&auto=format&fit=crop&q=80',
    koordinat: { lat: -6.1963, lng: 106.7975 },
    similarReportsPreview: [
      { id: 'LAP-2026-1141', waktu: '17 Nov 2026 09:10', catatan: 'Traffic light mati bikin macet mengular sampai jalan S. Parman', jarakMeter: 20 },
      { id: 'LAP-2026-1139', waktu: '16 Nov 2026 23:45', catatan: 'PJU padam gelap gulita rawan kecelakaan di bawah flyover Slipi', jarakMeter: 95 },
    ],
  },
  {
    id: 'LAP-2026-1120',
    no: 3,
    tanggal: '16 Nov 2026',
    lokasi: 'Stasiun Grogol, Jakarta Barat',
    kecamatan: 'Grogol Petamburan',
    isuHal: 'Trotoar Rusak & Amblas',
    kategori: 'Jalan & Transportasi',
    isPublic: true,
    jumlahLaporanSerupa: 56,
    status: 'Perlu Review Manual',
    confidenceScore: 51,
    confidenceStatus: 'Ragu-ragu (Perlu Review)',
    description: 'Ubin pemandu tuna netra (guiding block) pecah dan trotoar berlubang sedalam 30cm tepat di pintu keluar Stasiun Grogol.',
    pelapor: 'Komunitas Peduli Pejalan Kaki',
    fotoUrl: 'https://images.unsplash.com/photo-1584463623578-301557876a3e?w=600&auto=format&fit=crop&q=80',
    koordinat: { lat: -6.1612, lng: 106.7865 },
    similarReportsPreview: [
      { id: 'LAP-2026-1118', waktu: '16 Nov 2026 17:30', catatan: 'Trotoar amblas dekat tiang reklame, pejalan kaki harus turun ke aspal', jarakMeter: 15 },
    ],
  },
  {
    id: 'LAP-2026-1098',
    no: 4,
    tanggal: '16 Nov 2026',
    lokasi: 'Pasar Pagi Asemka, Jakarta Barat',
    kecamatan: 'Taman Sari',
    isuHal: 'Pungli Parkir Liar & Premanisme',
    kategori: 'Ketertiban Umum',
    isPublic: false,
    jumlahLaporanSerupa: 39,
    status: 'Baru masuk',
    confidenceScore: 61,
    confidenceStatus: 'Ragu-ragu (Perlu Review)',
    description: 'Oknum meminta tarif parkir 20 ribu tanpa karcis resmi dan menutup bahu jalan utama, memicu kemacetan parah di kawasan kolong jembatan.',
    pelapor: 'Pedagang Asemka (Laporan Pribadi)',
    koordinat: { lat: -6.1385, lng: 106.8156 },
    similarReportsPreview: [
      { id: 'LAP-2026-1097', waktu: '16 Nov 2026 12:00', catatan: 'Pungutan liar parkir sepeda motor memaksa warga bayar tidak wajar', jarakMeter: 50 },
    ],
  },
  {
    id: 'LAP-2026-1077',
    no: 5,
    tanggal: '15 Nov 2026',
    lokasi: 'Jl. Daan Mogot KM 11, Cengkareng',
    kecamatan: 'Cengkareng',
    isuHal: 'Penumpukan Sampah Liar di Saluran Air',
    kategori: 'Kebersihan & Lingkungan Hidup',
    isPublic: true,
    jumlahLaporanSerupa: 34,
    status: 'Ditugaskan ke OPD',
    assignedAgencyId: 'opd-dlh',
    assignedAgencyName: 'Dinas Lingkungan Hidup',
    assignedAt: '15 Nov 2026 10:45',
    whatsappNotificationStatus: 'Terkirim',
    whatsappRecipient: '+62 812-4455-6677 (Ratna Dewi)',
    confidenceScore: 89,
    confidenceStatus: 'Yakin (Otomatis)',
    description: 'Tumpukan kantong plastik dan limbah rumah tangga menyumbat gorong-gorong sehingga bau menyengat dan air meluap ke badan jalan.',
    pelapor: 'Warga RW 04 Cengkareng',
    fotoUrl: 'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?w=600&auto=format&fit=crop&q=80',
    koordinat: { lat: -6.1555, lng: 106.7412 },
  },
  {
    id: 'LAP-2026-1050',
    no: 6,
    tanggal: '15 Nov 2026',
    lokasi: 'Jl. Letjen S. Parman (Tomang)',
    kecamatan: 'Grogol Petamburan',
    isuHal: 'Kabel Menjuntai ke Jalan',
    kategori: 'Penerangan Jalan & Kelistrikan',
    isPublic: true,
    jumlahLaporanSerupa: 27,
    status: 'Baru masuk',
    confidenceScore: 44,
    confidenceStatus: 'Ragu-ragu (Perlu Review)',
    description: 'Kabel fiber optic atau kabel listrik kendor menggelantung setinggi 1.5 meter tepat di lajur kiri jalan raya, rawan tersangkut bus atau truk.',
    pelapor: 'Ojek Online Mitra',
    koordinat: { lat: -6.1751, lng: 106.7925 },
  },
  {
    id: 'LAP-2026-1011',
    no: 7,
    tanggal: '14 Nov 2026',
    lokasi: 'Jl. Tubagus Angke, Tambora',
    kecamatan: 'Tambora',
    isuHal: 'Saluran Drainase Mampet',
    kategori: 'Drainase & Banjir',
    isPublic: true,
    jumlahLaporanSerupa: 19,
    status: 'Ditugaskan ke OPD',
    assignedAgencyId: 'opd-sda',
    assignedAgencyName: 'Dinas Sumber Daya Air',
    assignedAt: '14 Nov 2026 16:30',
    whatsappNotificationStatus: 'Terkirim',
    whatsappRecipient: '+62 813-9988-7711 (Bambang Irawan)',
    confidenceScore: 82,
    confidenceStatus: 'Yakin (Otomatis)',
    description: 'Sedimentasi lumpur tebal menutupi selokan air utama di pinggir kali, saat hujan gerimis langsung timbul genangan 20 cm.',
    pelapor: 'Ketua RT 02/05',
    koordinat: { lat: -6.1432, lng: 106.7942 },
  },
  {
    id: 'LAP-2026-0988',
    no: 8,
    tanggal: '14 Nov 2026',
    lokasi: 'Jl. Tanjung Duren Raya',
    kecamatan: 'Grogol Petamburan',
    isuHal: 'Mati Lampu Penerangan Jalan (PJU)',
    kategori: 'Penerangan Jalan & Kelistrikan',
    isPublic: true,
    jumlahLaporanSerupa: 92,
    status: 'Baru masuk',
    confidenceScore: 46,
    confidenceStatus: 'Ragu-ragu (Perlu Review)',
    description: 'Deretan 14 tiang lampu jalan padam total dari depan Mall Central Park hingga perempatan Tanjung Duren Barat.',
    pelapor: 'Satpam Kompleks',
    koordinat: { lat: -6.1762, lng: 106.7841 },
  },
]

export const HOTSPOT_AREAS: HotspotArea[] = [
  {
    id: 'hotspot-grogol',
    nama: 'Kawasan Grogol Petamburan & Kyai Tapa',
    wilayah: 'Jakarta Barat',
    isuUtama: 'Mati Lampu PJU & Jalan Berlubang',
    kategori: 'Penerangan & Jalan',
    jumlahLaporan: 128,
    lonjakanPersen: '+340%',
    statusUrgensi: 'Tinggi',
    lat: -6.1674,
    lng: 106.7892,
    radiusMeter: 1200,
    deskripsi: 'Penumpukan laporan tertinggi minggu ini akibat pemadaman beruntun lampu penerangan jalan dan lubang aspal di jalur utama.',
  },
  {
    id: 'hotspot-slipi',
    nama: 'Simpang Susun Slipi & Tomang',
    wilayah: 'Jakarta Barat',
    isuUtama: 'Slipi Macet & Traffic Light Padam',
    kategori: 'Lalu Lintas & Transportasi',
    jumlahLaporan: 84,
    lonjakanPersen: '+180%',
    statusUrgensi: 'Tinggi',
    lat: -6.1963,
    lng: 106.7975,
    radiusMeter: 900,
    deskripsi: 'Lampu lalu lintas padam memicu simpul kemacetan parah di jam sibuk pagi dan sore hari.',
  },
  {
    id: 'hotspot-asemka',
    nama: 'Kawasan Niaga Asemka - Glodok',
    wilayah: 'Jakarta Barat',
    isuUtama: 'Pungli Parkir Liar & Premanisme',
    kategori: 'Ketertiban Umum',
    jumlahLaporan: 48,
    lonjakanPersen: '+95%',
    statusUrgensi: 'Sedang',
    lat: -6.1385,
    lng: 106.8156,
    radiusMeter: 600,
    deskripsi: 'Banyak aduan warga dan pedagang terkait pungutan liar oknum pada area parkir badan jalan.',
  },
  {
    id: 'hotspot-cengkareng',
    nama: 'Jl. Daan Mogot KM 11 - 14',
    wilayah: 'Jakarta Barat',
    isuUtama: 'Jalan Rusak & Sampah Saluran',
    kategori: 'Infrastruktur Lingkungan',
    jumlahLaporan: 42,
    lonjakanPersen: '+60%',
    statusUrgensi: 'Sedang',
    lat: -6.1555,
    lng: 106.7412,
    radiusMeter: 850,
    deskripsi: 'Kerusakan jalan setelah hujan lebat dan tumpukan sampah yang menghambat aliran air.',
  },
]

export const MONTHLY_TREND_DATA = [
  { bulan: 'Jan', masuk: 58, selesai: 28 },
  { bulan: 'Feb', masuk: 40, selesai: 12 },
  { bulan: 'Mar', masuk: 74, selesai: 29 },
  { bulan: 'Apr', masuk: 46, selesai: 16 },
  { bulan: 'May', masuk: 65, selesai: 34 },
  { bulan: 'Jun', masuk: 42, selesai: 26 },
]

export const WORD_CLOUD_ITEMS = [
  { text: 'Mati Lampu Grogol', weight: 48, color: '#045959', cluster: 'Grogol' },
  { text: 'Jalan Rusak', weight: 36, color: '#1e293b', cluster: 'Grogol' },
  { text: 'Slipi Macet', weight: 30, color: '#069494', cluster: 'Slipi' },
  { text: 'Pencurian', weight: 20, color: '#475569', cluster: 'Umum' },
  { text: 'Begal', weight: 18, color: '#64748b', cluster: 'Umum' },
  { text: 'Premanisme', weight: 22, color: '#334155', cluster: 'Asemka' },
  { text: 'Pungli', weight: 24, color: '#0f172a', cluster: 'Asemka' },
  { text: 'Lampu merah mati', weight: 22, color: '#0e7490', cluster: 'Slipi' },
  { text: 'Grogol Pemadaman Listrik', weight: 26, color: '#069494', cluster: 'Grogol' },
  { text: 'Trotoar Stasiun Grogol Rusak', weight: 20, color: '#64748b', cluster: 'Grogol' },
]

export interface AssignmentLog {
  id: string
  complaintId: string
  isuHal: string
  lokasi: string
  assignedToOpd: string
  operatorName: string
  timestamp: string
  whatsappStatus: 'Terkirim' | 'Gagal'
  whatsappRecipient: string
  note: string
}

export const INITIAL_ASSIGNMENT_LOGS: AssignmentLog[] = [
  {
    id: 'LOG-001',
    complaintId: 'LAP-2026-1077',
    isuHal: 'Penumpukan Sampah Liar di Saluran Air',
    lokasi: 'Jl. Daan Mogot KM 11',
    assignedToOpd: 'Dinas Lingkungan Hidup',
    operatorName: 'Nama - OPR12345 [Jakarta Barat]',
    timestamp: '15 Nov 2026, 10:45 WIB',
    whatsappStatus: 'Terkirim',
    whatsappRecipient: '+62 812-4455-6677 (Ratna Dewi)',
    note: 'Disposisi manual berhasil dialirkan ke Dashboard DLH & Notifikasi WhatsApp terkirim instan.',
  },
  {
    id: 'LOG-002',
    complaintId: 'LAP-2026-1011',
    isuHal: 'Saluran Drainase Mampet',
    lokasi: 'Jl. Tubagus Angke, Tambora',
    assignedToOpd: 'Dinas Sumber Daya Air',
    operatorName: 'Nama - OPR12345 [Jakarta Barat]',
    timestamp: '14 Nov 2026, 16:30 WIB',
    whatsappStatus: 'Terkirim',
    whatsappRecipient: '+62 813-9988-7711 (Bambang Irawan)',
    note: 'Kategori drainase ditugaskan langsung ke Satgas DSDA via WhatsApp bot gateway.',
  },
]
