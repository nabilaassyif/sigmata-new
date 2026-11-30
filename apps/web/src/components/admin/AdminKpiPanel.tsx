import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, Search, ShieldAlert, Target, Users } from 'lucide-react';
import { adminApi, type KpiAnalyticsResponse } from '../../api/admin';

export function AdminKpiPanel() {
  const [data, setData] = useState<KpiAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [opdQuery, setOpdQuery] = useState('');
  const [onlyWithComplaints, setOnlyWithComplaints] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.getKpiAnalytics();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat analitik KPI & SLA/SLO');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredOpds = useMemo(() => {
    if (!data?.opdMetrics) return [];
    const q = opdQuery.trim().toLowerCase();
    return data.opdMetrics.filter((o) => {
      if (onlyWithComplaints && o.totalAssigned === 0) return false;
      if (q && !o.agencyLabel.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, opdQuery, onlyWithComplaints]);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">
        Memuat laporan KPI, SLA &amp; SLO seluruh OPD dan operator...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">KPI, SLA &amp; SLO — Seluruh OPD &amp; Operator</h2>
          <p className="text-xs text-neutral-500">
            Pemantauan kepatuhan tenggat regulasi daerah dan produktivitas tim secara menyeluruh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Segarkan
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">{error}</div>
      )}

      {data && (
        <>
          {/* SLO Summary Banner */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
                <span>Target SLO Kepatuhan SLA</span>
                <Target className="h-4 w-4 text-teal-700" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-neutral-900">
                {data.slo.slaComplianceTargetPct}%
              </div>
              <div className="mt-1 text-[11px] text-neutral-500">
                Verifikasi &le; {data.slo.verificationTargetWorkingDays} hr kerja • Respon OPD &le;{' '}
                {data.slo.opdResolutionTargetWorkingDays} hr kerja
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs">
              <div className="text-xs font-medium text-neutral-500">Capaian SLA Keseluruhan</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-neutral-900">
                  {data.summary?.overallOnTimePct ?? 100}%
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                    data.summary?.meetsSloTarget
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {data.summary?.meetsSloTarget ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" /> Memenuhi SLO
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3 w-3" /> Di bawah SLO
                    </>
                  )}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-neutral-500">
                {data.summary?.totalComplaints ?? 0} total aduan tercatat
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs">
              <div className="text-xs font-medium text-neutral-500">Selesai vs Dalam Proses</div>
              <div className="mt-2 text-2xl font-extrabold text-teal-700">
                {data.summary?.resolvedCount ?? 0} <span className="text-sm font-semibold text-neutral-400">/</span>{' '}
                <span className="text-lg font-bold text-neutral-800">{data.summary?.inProgressCount ?? 0}</span>
              </div>
              <div className="mt-1 text-[11px] text-neutral-500">
                {data.summary?.pendingVerification ?? 0} menunggu verifikasi / RFI
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs">
              <div className="text-xs font-medium text-neutral-500">Melewati SLA &amp; RFI Aktif</div>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-2xl font-extrabold text-rose-700">{data.summary?.overdueCount ?? 0}</span>
                <span className="text-xs font-semibold text-amber-700">
                  +{data.summary?.activeRfiCount ?? 0} RFI aktif
                </span>
              </div>
              <div className="mt-1 text-[11px] text-neutral-500">
                Perlu tindak lanjut segera
              </div>
            </div>
          </div>

          {/* All OPDs KPI/SLA Table */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Kinerja Seluruh OPD ({filteredOpds.length} dari {data.opdMetrics.length} OPD)
                </h3>
                <p className="text-[11px] text-neutral-500">
                  Total laporan masuk ke OPD, penyelesaian, keterlambatan SLA, dan status target SLO {data.slo.slaComplianceTargetPct}%.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-neutral-700">
                  <input
                    type="checkbox"
                    checked={onlyWithComplaints}
                    onChange={(e) => setOnlyWithComplaints(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-neutral-300 text-teal-700"
                  />
                  Hanya OPD yang memiliki laporan
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-neutral-400" />
                  <input
                    type="search"
                    value={opdQuery}
                    onChange={(e) => setOpdQuery(e.target.value)}
                    placeholder="Cari nama OPD..."
                    className="rounded-lg border border-neutral-200 py-1.5 pr-3 pl-8 text-xs focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 max-h-96 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-neutral-50 text-[11px] font-semibold text-neutral-600 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">OPD / Instansi</th>
                    <th className="px-3 py-2.5 text-right">Masuk</th>
                    <th className="px-3 py-2.5 text-right">Selesai</th>
                    <th className="px-3 py-2.5 text-right">Proses</th>
                    <th className="px-3 py-2.5 text-right">Lewat SLA</th>
                    <th className="px-3 py-2.5 text-right">Kepatuhan SLA</th>
                    <th className="px-3 py-2.5 text-center">Target SLO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredOpds.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-neutral-500">
                        Tidak ada OPD yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOpds.map((opd) => (
                      <tr key={opd.agencyId} className="hover:bg-neutral-50/70">
                        <td className="px-3 py-2.5 font-semibold text-neutral-900">
                          {opd.agencyLabel}
                          {!opd.enabled && (
                            <span className="ml-2 rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600">
                              Nonaktif
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{opd.totalAssigned}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700">{opd.resolvedCount}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-neutral-700">{opd.inProgressCount}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-700">{opd.overdueCount}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold">{opd.onTimePct}%</td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              opd.meetsSloTarget
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {opd.meetsSloTarget ? 'Sesuai SLO' : 'Perlu Perhatian'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* All Operators KPI Table */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div>
                <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-neutral-900">
                  <Users className="h-4 w-4 text-teal-700" />
                  Kinerja Operator &amp; Petugas Terdaftar ({data.operatorMetrics.length})
                </h3>
                <p className="text-[11px] text-neutral-500">
                  Verifikasi aduan, keputusan klasifikasi &amp; disposisi, serta penanganan RFI per operator.
                </p>
              </div>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 text-[11px] font-semibold text-neutral-600 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Nama Petugas</th>
                    <th className="px-3 py-2.5">Instansi / OPD</th>
                    <th className="px-3 py-2.5 text-right">Verifikasi</th>
                    <th className="px-3 py-2.5 text-right">Klasifikasi</th>
                    <th className="px-3 py-2.5 text-right">RFI Dibuat</th>
                    <th className="px-3 py-2.5 text-right">RFI Ditinjau</th>
                    <th className="px-3 py-2.5 text-right">Total Aksi</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {data.operatorMetrics.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-6 text-center text-neutral-500">
                        Belum ada data operator dengan profil aktif.
                      </td>
                    </tr>
                  ) : (
                    data.operatorMetrics.map((op) => (
                      <tr key={op.subject} className="hover:bg-neutral-50/70">
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-neutral-900">{op.fullName}</div>
                          <div className="text-[11px] text-neutral-500">{op.email}</div>
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700">{op.agencyLabel || '-'}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{op.verifications}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{op.decisionsMade}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{op.rfisIssued}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{op.rfisReviewed}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-teal-800">{op.totalActions}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              op.accountStatus === 'active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-neutral-100 text-neutral-600'
                            }`}
                          >
                            {op.accountStatus === 'active' ? 'Aktif' : op.accountStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
