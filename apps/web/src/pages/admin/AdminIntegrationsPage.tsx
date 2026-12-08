import { useQuery } from '@tanstack/react-query';
import { Bot, RefreshCw } from 'lucide-react';
import { adminPortalApi } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { IntegrationStatusCard } from '../../components/admin/IntegrationStatusCard';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

export function AdminIntegrationsPage() {
  const query = useQuery({
    queryKey: adminKeys.integrationsHealth(),
    queryFn: ({ signal }) => adminPortalApi.getIntegrationsHealth(signal),
    refetchInterval: 30_000,
  });

  if (query.isLoading) {
    return (
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 7 }).map((_, idx) => (
          <div key={idx} className="h-36 animate-pulse-subtle rounded-md bg-neutral-200" />
        ))}
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800">
        <p className="font-bold">Gagal mengambil status kesehatan integrasi sistem.</p>
        <button type="button" onClick={() => void query.refetch()} className="mt-2 rounded-lg border border-rose-300 bg-white px-3 py-1 font-semibold">
          Coba Lagi
        </button>
      </div>
    );
  }

  const { overallStatus, overallStatusLabel, checkedAt, services, inferenceTelemetry } = query.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <ResourceStatusBadge status={overallStatus} label={`Status Keseluruhan: ${overallStatusLabel}`} />
          <span className="text-xs text-neutral-500">
            Pemeriksaan terakhir: {new Date(checkedAt).toLocaleString('id-ID')}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:border-[var(--primary)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          Periksa Ulang Layanan
        </button>
      </div>

      {/* 7 Dependency Cards */}
      <section aria-label="Inventaris layanan terintegrasi" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {services.map((svc) => (
          <IntegrationStatusCard key={svc.key} service={svc} />
        ))}
      </section>

      {/* AI Inference Telemetry */}
      <section className="rounded-md border border-neutral-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-neutral-900">
            <Bot className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            Telemetri Antrean & Layanan Inferensi AI
          </h2>
          <ResourceStatusBadge status={inferenceTelemetry.status} />
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <div className="rounded-lg bg-neutral-50 p-3">
            <div className="text-neutral-500">Antrean Tertunda</div>
            <div className="mt-1 text-xl font-bold text-neutral-900">{inferenceTelemetry.pendingJobs}</div>
          </div>
          <div className="rounded-lg bg-neutral-50 p-3">
            <div className="text-neutral-500">Sedang Diproses</div>
            <div className="mt-1 text-xl font-bold text-[var(--primary)]">{inferenceTelemetry.runningJobs}</div>
          </div>
          <div className="rounded-lg bg-rose-50/70 p-3">
            <div className="text-rose-700">Pekerjaan Gagal</div>
            <div className="mt-1 text-xl font-bold text-rose-800">{inferenceTelemetry.failedJobs}</div>
          </div>
          <div className="rounded-lg bg-neutral-50 p-3">
            <div className="text-neutral-500">Versi Model Aktif</div>
            <div className="mt-1 truncate font-mono text-xs font-bold text-neutral-900">
              {inferenceTelemetry.modelVersion || 'Tidak tersedia'}
            </div>
          </div>
          <div className="rounded-lg bg-neutral-50 p-3">
            <div className="text-neutral-500">Rata-rata Latensi / Sukses Terakhir</div>
            <div className="mt-1 font-bold text-neutral-900">
              {typeof inferenceTelemetry.avgLatencyMs === 'number'
                ? `${Math.round(inferenceTelemetry.avgLatencyMs)} ms`
                : 'Belum ada data'}
            </div>
            <div className="text-[10.5px] text-neutral-500">
              {inferenceTelemetry.lastSuccessAt
                ? new Date(inferenceTelemetry.lastSuccessAt).toLocaleString('id-ID')
                : '-'}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
