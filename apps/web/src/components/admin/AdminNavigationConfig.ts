import {
  Activity,
  Building2,
  CalendarClock,
  Clock3,
  FolderGit2,
  Landmark,
  LayoutDashboard,
  ScrollText,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import type { StaffNavGroup } from '../operator/StaffSidebar';

export const ADMIN_NAV_GROUPS: StaffNavGroup[] = [
  {
    key: 'ringkasan',
    title: 'Ringkasan',
    defaultOpen: true,
    items: [{ to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard }],
  },
  {
    key: 'manajemen_akses',
    title: 'Manajemen Akses',
    defaultOpen: true,
    items: [
      { to: '/staf', label: 'Manajemen Staf', Icon: Users },
      { to: '/hak-akses', label: 'Hak Akses', Icon: ShieldCheck },
    ],
  },
  {
    key: 'organisasi',
    title: 'Organisasi',
    defaultOpen: true,
    items: [
      { to: '/pemda', label: 'Pemerintah Daerah', Icon: Landmark },
      { to: '/opd', label: 'Organisasi Perangkat Daerah', Icon: Building2 },
    ],
  },
  {
    key: 'konfigurasi',
    title: 'Konfigurasi',
    defaultOpen: true,
    items: [
      { to: '/kategori-routing', label: 'Kategori dan Routing', Icon: FolderGit2 },
      { to: '/kebijakan-sla', label: 'Kebijakan SLA', Icon: Clock3 },
      { to: '/kalender-kerja', label: 'Kalender Kerja', Icon: CalendarClock },
    ],
  },
  {
    key: 'sistem',
    title: 'Sistem',
    defaultOpen: true,
    items: [
      { to: '/audit-log', label: 'Audit Log', Icon: ScrollText },
      { to: '/integrasi', label: 'Integrasi Sistem', Icon: Activity },
    ],
  },
  {
    key: 'akun',
    title: 'Akun',
    defaultOpen: true,
    items: [{ to: '/profil', label: 'Profil', Icon: User }],
  },
];

export const ADMIN_PAGE_META: Record<string, { title: string; breadcrumb: string }> = {
  '/dashboard': { title: 'Dashboard Administrasi Sistem', breadcrumb: 'Dashboard' },
  '/staf': { title: 'Manajemen Staf & Akun', breadcrumb: 'Manajemen Staf' },
  '/hak-akses': { title: 'Hak Akses & Matriks Peran', breadcrumb: 'Hak Akses' },
  '/pemda': { title: 'Pemerintah Daerah', breadcrumb: 'Pemerintah Daerah' },
  '/opd': { title: 'Organisasi Perangkat Daerah (OPD)', breadcrumb: 'OPD & Organisasi' },
  '/kategori-routing': { title: 'Kategori Laporan & Routing OPD', breadcrumb: 'Kategori & Routing' },
  '/kebijakan-sla': { title: 'Kebijakan & Aturan SLA', breadcrumb: 'Kebijakan SLA' },
  '/kalender-kerja': { title: 'Kalender Kerja & Hari Libur', breadcrumb: 'Kalender Kerja' },
  '/audit-log': { title: 'Log Audit Administratif', breadcrumb: 'Audit Log' },
  '/integrasi': { title: 'Pemantauan Integrasi Sistem', breadcrumb: 'Integrasi Sistem' },
  '/profil': { title: 'Profil Administrator', breadcrumb: 'Profil' },
};
