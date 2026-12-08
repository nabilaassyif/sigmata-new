import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  CheckCircle2,
  Clock3,
  FolderGit2,
  Landmark,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router';
import { adminPortalApi } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdminSummaryCard } from '../../components/admin/AdminSummaryCard';
import { AdministrativeActivityFeed } from '../../components/admin/AdministrativeActivityFeed';
import { ConfigurationIssueCard } from '../../components/admin/ConfigurationIssueCard';
import { IntegrationStatusCard } from '../../components/admin/IntegrationStatusCard';

export function AdminDashboardPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: adminKeys.dashboard(),
    queryFn: ({ signal }) => adminPortalApi.getDashboard(signal),
    refetchInterval: 30_000,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse-subtle rounded-md bg-neutral-200" />
          ))}
        </div>
        <div className="h-56 animate-pulse-subtle rounded-md bg-neutral-200" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-6 text-xs text-rose-800">
        <p className="font-bold">Gagal memuat ringkasan administrasi sistem.</p>
        <p className="mt-1">{error instanceof Error ? error.message : 'Kesalahan jaringan'}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-800"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Coba Lagi
        </button>
      </div>
    );
  }

  const { counters, issues, services, recentActivity } = data;

  return (
    <div className="space-y-5">
      {/* Header action strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-neutral-600">
          Ikhtisar kelengkapan konfigurasi organisasi, akun staf, tata kelola SLA, dan ketersediaan layanan terintegrasi.
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          Segarkan Ringkasan
        </button>
      </div>

      {/* 6 Actionable Summary Cards */}
      <section aria-label="Ringkasan inventaris administratif" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <AdminSummaryCard
          title="Total Staf Terdaftar"
          value={counters.totalStaff}
          subtitle="Kelola direktori staf"
          to="/staf"
          Icon={Users}
        />
        <AdminSummaryCard
          title="Akun Staf Aktif"
          value={counters.activeStaff}
          subtitle="Filter staf berstatus aktif"
          to="/staf?status=active"
          Icon={UserCheck}
          highlight="teal"
        />
        <AdminSummaryCard
          title="Pemerintah Daerah Terdaftar"
          value={counters.registeredMunicipalities}
          subtitle="Kelola yurisdiksi pemda"
          to="/pemda"
          Icon={Landmark}
        />
        <AdminSummaryCard
          title="OPD Terdaftar"
          value={counters.registeredOpds}
          subtitle="Kelola perangkat daerah"
          to="/opd"
          Icon={Building2}
        />
        <AdminSummaryCard
          title="Kategori Laporan Aktif"
          value={counters.activeCategories}
          subtitle="Katalog kategori & routing"
          to="/kategori-routing?status=active"
          Icon={FolderGit2}
        />
        <AdminSummaryCard
          title="Kebijakan SLA Aktif"
          value={counters.activeSlaPolicies}
          subtitle="Kelola versi aturan SLA"
          to="/kebijakan-sla"
          Icon={Clock3}
          highlight="teal"
        />
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Configuration Completeness Issues */}
        <section className="rounded-md border border-neutral-200 bg-white p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Kelengkapan Konfigurasi Sistem</h2>
              <p className="text-[11px] text-neutral-500">
                Temuan administratif yang diturunkan langsung dari data konfigurasi saat ini.
              </p>
            </div>
            <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-bold text-neutral-700">
              {issues.length} Temuan
            </span>
          </div>

          {issues.length === 0 ? (
            <div className="flex items-center gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <div>
                <div className="font-bold">Seluruh konfigurasi administratif inti lengkap</div>
                <p className="text-[11px] text-emerald-800">
                  Tidak ada akun tanpa organisasi, OPD tanpa staf, kategori tanpa routing, atau pemda tanpa kebijakan SLA aktif.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {issues.map((issue) => (
                <ConfigurationIssueCard key={issue.id} issue={issue} />
              ))}
            </div>
          )}
        </section>

        {/* System Integration Summary */}
        <section className="rounded-md border border-neutral-200 bg-white p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-neutral-900">
                <Activity className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                Ringkasan Integrasi Sistem
              </h2>
              <p className="text-[11px] text-neutral-500">Status langsung layanan pendukung aplikasi.</p>
            </div>
            <Link to="/integrasi" className="text-xs font-semibold text-[var(--primary)] hover:underline">
              Detail Integrasi
            </Link>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {services.map((svc) => (
              <IntegrationStatusCard key={svc.key} service={svc} compact />
            ))}
          </div>
        </section>
      </div>

      {/* Recent Administrative Activity */}
      <section className="rounded-md border border-neutral-200 bg-white p-4">
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-neutral-100 pb-2.5">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">Aktivitas Administratif Terbaru</h2>
            <p className="text-[11px] text-neutral-500">
              Riwayat perubahan akun staf, organisasi, kategori, routing, dan kebijakan SLA.
            </p>
          </div>
          <Link to="/audit-log" className="text-xs font-semibold text-[var(--primary)] hover:underline">
            Buka Audit Log Lengkap
          </Link>
        </div>

        <AdministrativeActivityFeed items={recentActivity} />
      </section>
    </div>
  );
}
