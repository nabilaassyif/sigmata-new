import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, Lock, ShieldCheck } from 'lucide-react';
import { kasiApi, type KasiInterventionItem } from '../../api/kasi';
import { kasiKeys } from '../../lib/queryKeys';
import { ResourceDetailSheet } from '../../components/admin/ResourceDetailSheet';
import { ConfigurationDiffViewer } from '../../components/admin/ConfigurationDiffViewer';

interface KasiInterventionsPageProps {
  onInspectComplaint: (id: string) => void;
}

export function KasiInterventionsPage({ onInspectComplaint }: KasiInterventionsPageProps) {
  const [outcome, setOutcome] = useState('');
  const [interventionType, setInterventionType] = useState('');
  const [page, setPage] = useState(0);
  const [selectedItem, setSelectedItem] = useState<KasiInterventionItem | null>(null);
  const limit = 25;

  const query = useQuery({
    queryKey: kasiKeys.interventions({ outcome, interventionType, page }),
    queryFn: ({ signal }) =>
      kasiApi.getInterventions(
        { outcome: outcome || undefined, interventionType: interventionType || undefined, limit, offset: page * limit },
        signal
      ),
  });

  const items = query.data?.items || [];
  const total = query.data?.total || 0;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
        <span>
          <strong>Log Audit Append-Only Permanen:</strong> Seluruh intervensi supervisi Kasi (berhasil, ditolak, maupun konflik pembaruan) diamankan dengan trigger PostgreSQL yang melarang <code>UPDATE</code> maupun <code>DELETE</code>.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-md border border-neutral-200 bg-white p-3">
        <select
          aria-label="Filter Jenis Intervensi"
          value={interventionType}
          onChange={(e) => {
            setInterventionType(e.target.value);
            setPage(0);
          }}
          className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">Semua Jenis Intervensi</option>
          <option value="operator_reassignment">Penugasan Ulang Operator</option>
          <option value="unassigned_assignment">Penugasan Antrean Unassigned</option>
          <option value="supervisory_note">Catatan Supervisi</option>
          <option value="sla_escalation_note">Eskalasi SLA</option>
        </select>

        <select
          aria-label="Filter Hasil Intervensi"
          value={outcome}
          onChange={(e) => {
            setOutcome(e.target.value);
            setPage(0);
          }}
          className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">Semua Hasil</option>
          <option value="succeeded">succeeded (Berhasil)</option>
          <option value="rejected">rejected (Ditolak Validasi)</option>
          <option value="conflict">conflict (Konflik Bersamaan)</option>
          <option value="failed">failed</option>
        </select>
      </div>

      <section className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-50 text-[11px] uppercase text-neutral-500">
              <tr className="border-b border-neutral-200">
                <th className="px-4 py-2.5">Waktu</th>
                <th className="px-3 py-2.5">Pengaduan</th>
                <th className="px-3 py-2.5">Aktor &amp; Jenis</th>
                <th className="px-3 py-2.5">Alasan Supervisi</th>
                <th className="px-3 py-2.5">Hasil</th>
                <th className="px-4 py-2.5 text-right">Diff State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {query.isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Memuat riwayat intervensi supervisi...
                  </td>
                </tr>
              )}
              {!query.isLoading && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Belum ada riwayat intervensi supervisi tercatat.
                  </td>
                </tr>
              )}
              {items.map((iv) => (
                <tr key={iv.id} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5 text-neutral-600">
                    {new Date(iv.createdAt).toLocaleString('id-ID')}
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onInspectComplaint(iv.complaintId)}
                      className="font-mono font-bold text-[var(--primary)] hover:underline"
                    >
                      {iv.officialNumber || iv.complaintId.slice(0, 8)}
                    </button>
                    <div className="text-[11px] text-neutral-600">{iv.complaintTitle}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-neutral-900">{iv.actorName || iv.actorSubject}</div>
                    <div className="text-[11px] text-neutral-500">{iv.interventionType}</div>
                  </td>
                  <td className="max-w-xs px-3 py-2.5 text-neutral-700">
                    <div className="line-clamp-2">{iv.reason}</div>
                    {iv.errorMessage && (
                      <div className="mt-0.5 text-[11px] text-rose-700">{iv.errorMessage}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        iv.outcome === 'succeeded'
                          ? 'bg-emerald-100 text-emerald-800'
                          : iv.outcome === 'conflict'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {iv.outcome}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedItem(iv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-50"
                    >
                      <Eye className="h-3 w-3" /> Rincian State
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-neutral-200 px-4 py-2.5 text-xs text-neutral-600">
          <span>
            Menampilkan {items.length} dari {total} catatan intervensi
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-neutral-300 px-2.5 py-1 disabled:opacity-45"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={(page + 1) * limit >= total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-neutral-300 px-2.5 py-1 disabled:opacity-45"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </section>

      <ResourceDetailSheet
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title="Rincian Intervensi Supervisi"
        subtitle={
          selectedItem ? `ID Intervensi: ${selectedItem.id}` : undefined
        }
      >
        {selectedItem && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2 rounded-lg bg-neutral-50 p-3">
              <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
              <div>
                <div className="font-semibold text-neutral-900">
                  {selectedItem.interventionType} · Hasil: {selectedItem.outcome}
                </div>
                <div className="text-[11px] text-neutral-500">
                  Alasan: {selectedItem.reason}
                </div>
              </div>
            </div>
            <ConfigurationDiffViewer
              previousState={selectedItem.previousState}
              newState={selectedItem.newState}
              changedFields={Array.from(
                new Set([
                  ...Object.keys(selectedItem.previousState || {}),
                  ...Object.keys(selectedItem.newState || {}),
                ])
              )}
            />
          </div>
        )}
      </ResourceDetailSheet>
    </div>
  );
}
