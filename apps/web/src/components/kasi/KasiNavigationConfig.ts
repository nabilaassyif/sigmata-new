import {
  Activity,
  BarChart3,
  Building2,
  Clock3,
  FileSearch,
  Flame,
  History,
  LayoutDashboard,
  Map as MapIcon,
  Star,
  User,
  Users,
} from 'lucide-react';
import type { StaffNavGroup } from '../operator/StaffSidebar';

export const KASI_NAV_GROUPS: StaffNavGroup[] = [
  {
    key: 'ringkasan',
    title: 'Ringkasan',
    defaultOpen: true,
    items: [{ to: '/dashboard', label: 'Dashboard Eksekutif', Icon: LayoutDashboard }],
  },
  {
    key: 'supervisi',
    title: 'Supervisi Operasional',
    defaultOpen: true,
    items: [
      { to: '/pengaduan', label: 'Supervisi Pengaduan', Icon: FileSearch },
      { to: '/beban-kerja', label: 'Beban & Alih Tugas', Icon: Users },
    ],
  },
  {
    key: 'kinerja_sla',
    title: 'Kinerja & SLA',
    defaultOpen: true,
    items: [
      { to: '/kinerja-operator', label: 'Kinerja Operator', Icon: Activity },
      { to: '/kinerja-opd', label: 'Kinerja OPD', Icon: Building2 },
      { to: '/sla', label: 'Kepatuhan SLA', Icon: Clock3 },
      { to: '/kepuasan', label: 'Kepuasan Masyarakat', Icon: Star },
    ],
  },
  {
    key: 'analisis_spasial',
    title: 'Analisis & Spasial',
    defaultOpen: true,
    items: [
      { to: '/tren', label: 'Tren & Bottleneck', Icon: BarChart3 },
      { to: '/geospasial', label: 'Analisis Geospasial', Icon: MapIcon },
      { to: '/viral', label: 'Pengaduan Viral', Icon: Flame },
    ],
  },
  {
    key: 'tata_kelola',
    title: 'Tata Kelola',
    defaultOpen: true,
    items: [{ to: '/intervensi', label: 'Audit Intervensi', Icon: History }],
  },
  {
    key: 'akun',
    title: 'Akun',
    defaultOpen: true,
    items: [{ to: '/profil', label: 'Profil', Icon: User }],
  },
];

export const KASI_PAGE_META: Record<string, { title: string; breadcrumb: string }> = {
  '/dashboard': { title: 'Dashboard Eksekutif Kepala Seksi', breadcrumb: 'Dashboard' },
  '/pengaduan': { title: 'Supervisi Daftar Pengaduan', breadcrumb: 'Supervisi Pengaduan' },
  '/kinerja-operator': { title: 'Pemantauan Kinerja Operator', breadcrumb: 'Kinerja Operator' },
  '/kinerja-opd': { title: 'Analisis Performa Komparatif OPD', breadcrumb: 'Kinerja OPD' },
  '/sla': { title: 'Analisis Kepatuhan SLA & Risiko', breadcrumb: 'Kepatuhan SLA' },
  '/kepuasan': { title: 'Kepuasan Masyarakat & Sentimen Aspek', breadcrumb: 'Kepuasan Masyarakat' },
  '/beban-kerja': { title: 'Distribusi Beban Kerja & Penugasan Ulang', breadcrumb: 'Beban & Alih Tugas' },
  '/tren': { title: 'Tren Volume & Identifikasi Bottleneck', breadcrumb: 'Tren & Bottleneck' },
  '/geospasial': { title: 'Intelijen Geospasial & Sebaran Wilayah', breadcrumb: 'Analisis Geospasial' },
  '/viral': { title: 'Pemantauan Pengaduan Viral & Dukungan Publik', breadcrumb: 'Pengaduan Viral' },
  '/intervensi': { title: 'Riwayat Intervensi Supervisi', breadcrumb: 'Audit Intervensi' },
  '/profil': { title: 'Profil Kepala Seksi (Kasi)', breadcrumb: 'Profil' },
};
