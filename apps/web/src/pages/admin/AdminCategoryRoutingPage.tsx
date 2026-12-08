import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Cpu, FolderGit2, Plus, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { adminPortalApi, type AdminCategoryRichItem } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { AdminDataTable, type AdminColumnDef } from '../../components/admin/AdminDataTable';
import { AdminTableFilters } from '../../components/admin/AdminTableFilters';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

export function AdminCategoryRoutingPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'mappings' ? 'mappings' : 'categories';

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | ''>('');
  const [unmappedOnly, setUnmappedOnly] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<AdminCategoryRichItem | null>(null);
  const [catCode, setCatCode] = useState('');
  const [catLabel, setCatLabel] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catMun, setCatMun] = useState('36.71');
  const [catEvReq, setCatEvReq] = useState(true);
  const [catEnabled, setCatEnabled] = useState(true);

  const [mapMun, setMapMun] = useState('36.71');
  const [mapCat, setMapCat] = useState('');
  const [mapAgency, setMapAgency] = useState('');
  const [mapPrio, setMapPrio] = useState(1);
  const [mapNotes, setMapNotes] = useState('');

  const [valMun, setValMun] = useState('36.71');
  const [valCat, setValCat] = useState('');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const catsQuery = useQuery({
    queryKey: adminKeys.categories({ page, pageSize: 25, q: search, status: statusFilter, unmappedOnly }),
    queryFn: ({ signal }) =>
      adminPortalApi.listCategories({ page, pageSize: 25, q: search, status: statusFilter, unmappedOnly }, signal),
  });

  const mappingsQuery = useQuery({
    queryKey: adminKeys.routingMappings({ q: search }),
    queryFn: ({ signal }) => adminPortalApi.listRoutingMappings({ q: search }, signal),
  });

  const orgsQuery = useQuery({
    queryKey: adminKeys.organizations({ page: 1, pageSize: 200, status: 'active' }),
    queryFn: ({ signal }) => adminPortalApi.listOrganizations({ page: 1, pageSize: 200, status: 'active' }, signal),
  });

  const munsQuery = useQuery({
    queryKey: adminKeys.municipalities(),
    queryFn: ({ signal }) => adminPortalApi.listMunicipalities(undefined, 'active', signal),
  });

  const validationQuery = useQuery({
    queryKey: adminKeys.routingValidation(valMun, valCat),
    queryFn: ({ signal }) => adminPortalApi.validateRouting(valMun, valCat, signal),
    enabled: Boolean(valCat),
  });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'routingMappings'] });
    void queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const saveCatMut = useMutation({
    mutationFn: () =>
      adminPortalApi.upsertCategory(!editingCat, {
        oldLabel: editingCat?.label,
        code: catCode,
        label: catLabel,
        description: catDesc,
        municipalityCode: catMun,
        evidenceRequired: catEvReq,
        enabled: catEnabled,
      }),
    onSuccess: () => {
      setCatModalOpen(false);
      setToast({ kind: 'ok', text: editingCat ? 'Kategori diperbarui (rekam historis tetap terjaga).' : 'Kategori baru ditambahkan sebagai kategori administratif.' });
      refreshAll();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan kategori' }),
  });

  const createMapMut = useMutation({
    mutationFn: () =>
      adminPortalApi.createRoutingMapping({
        municipalityCode: mapMun,
        categoryLabel: mapCat,
        agencyId: mapAgency,
        priority: mapPrio,
        enabled: true,
        notes: mapNotes,
      }),
    onSuccess: () => {
      setMapNotes('');
      setToast({ kind: 'ok', text: 'Pemetaan kategori ke OPD berhasil ditambahkan.' });
      refreshAll();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menambah pemetaan' }),
  });

  const toggleMapMut = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      adminPortalApi.updateRoutingMapping(id, { enabled }),
    onSuccess: refreshAll,
  });

  const delMapMut = useMutation({
    mutationFn: (id: string) => adminPortalApi.deleteRoutingMapping(id),
    onSuccess: () => {
      setToast({ kind: 'ok', text: 'Aturan pemetaan routing dihapus.' });
      refreshAll();
    },
  });

  const openCatModal = (c: AdminCategoryRichItem | null) => {
    setEditingCat(c);
    setCatCode(c?.code || '');
    setCatLabel(c?.label || '');
    setCatDesc(c?.description || '');
    setCatMun(c?.municipalityCode || '36.71');
    setCatEvReq(c?.evidenceRequired ?? true);
    setCatEnabled(c?.enabled ?? true);
    setCatModalOpen(true);
  };

  const catColumns: AdminColumnDef<AdminCategoryRichItem>[] = [
    {
      key: 'label',
      header: 'Kategori & Kode',
      render: (c) => (
        <div>
          <div className="font-bold text-neutral-900">{c.label}</div>
          <div className="text-[11px] text-neutral-500">
            {c.code ? `Kode: ${c.code}` : 'Tanpa kode'} · Wilayah: {c.municipalityCode}
          </div>
        </div>
      ),
    },
    {
      key: 'opds',
      header: 'OPD Tujuan Terpetakan',
      render: (c) =>
        c.eligibleOpds.length === 0 ? (
          <ResourceStatusBadge status="partial" label="Belum Dipetakan" />
        ) : (
          <div className="flex flex-wrap gap-1">
            {c.eligibleOpds.slice(0, 3).map((o) => (
              <span key={o.mappingId} className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10.5px] font-medium text-neutral-700">
                {o.agencyLabel}
              </span>
            ))}
            {c.eligibleOpds.length > 3 && <span className="text-[10.5px] text-neutral-500">+{c.eligibleOpds.length - 3}</span>}
          </div>
        ),
    },
    {
      key: 'modelCompat',
      header: 'Kompatibilitas Model AI',
      render: (c) =>
        c.isModelSupported ? (
          <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
            <Cpu className="h-3 w-3" /> Didukung Model
          </span>
        ) : (
          <span className="inline-flex rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
            Baru (Administratif Saja)
          </span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => <ResourceStatusBadge status={c.enabled ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (c) => (
        <div className="flex justify-end gap-1.5">
          <button type="button" onClick={() => openCatModal(c)} className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold">
            Ubah
          </button>
          <button
            type="button"
            onClick={() => {
              setValMun(c.municipalityCode || '36.71');
              setValCat(c.label);
            }}
            className="rounded-lg bg-[var(--primary-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--primary)]"
          >
            Validasi
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {toast && (
        <div role={toast.kind === 'err' ? 'alert' : 'status'} className={`rounded-md border px-4 py-2.5 text-xs font-medium ${toast.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {toast.text}
        </div>
      )}

      {/* Honest Model Compatibility Note */}
      <div className="rounded-md border border-neutral-200 bg-white px-4 py-2.5 text-[11.5px] text-neutral-600">
        Penambahan kategori atau OPD administratif tidak otomatis memperluas label prediksi model AI. Entri baru ditandai sebagai <strong>Baru (Administratif Saja)</strong> dan tetap dapat digunakan operator dalam disposisi manual serta pemetaan routing.
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${activeTab === 'categories' ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-[var(--primary)]' : 'border-neutral-200 bg-white text-neutral-600'}`}
        >
          Katalog Kategori Laporan
        </button>
        <button
          type="button"
          onClick={() => setSearchParams({ tab: 'mappings' })}
          className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${activeTab === 'mappings' ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-[var(--primary)]' : 'border-neutral-200 bg-white text-neutral-600'}`}
        >
          Pemetaan Routing Kategori → OPD ({mappingsQuery.data?.total ?? 0})
        </button>
      </div>

      {activeTab === 'categories' ? (
        <>
          <AdminTableFilters
            searchValue={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Cari nama atau kode kategori..."
            actions={
              <button type="button" onClick={() => openCatModal(null)} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Tambah Kategori
              </button>
            }
          >
            <select aria-label="Filter status kategori" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as 'active' | 'inactive' | ''); setPage(1); }} className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs">
              <option value="">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700">
              <input type="checkbox" checked={unmappedOnly} onChange={(e) => { setUnmappedOnly(e.target.checked); setPage(1); }} />
              Belum Dipetakan Saja
            </label>
          </AdminTableFilters>

          <AdminDataTable
            rows={catsQuery.data?.items || []}
            columns={catColumns}
            getRowId={(c) => c.label}
            loading={catsQuery.isLoading}
            error={catsQuery.isError ? 'Gagal memuat daftar kategori' : null}
            onRetry={() => void catsQuery.refetch()}
            page={page}
            pageSize={25}
            total={catsQuery.data?.total ?? 0}
            onPageChange={setPage}
          />
        </>
      ) : (
        <div className="space-y-4">
          {/* Add Mapping Form */}
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              createMapMut.mutate();
            }}
            className="rounded-md border border-neutral-200 bg-white p-4"
          >
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-neutral-600">
              <FolderGit2 className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
              Tambah Pemetaan Kategori ke OPD Tujuan
            </h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-5">
              <select value={mapMun} onChange={(e) => setMapMun(e.target.value)} className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs">
                {(munsQuery.data?.items || []).map((m) => (
                  <option key={m.code} value={m.code}>{m.code} — {m.name}</option>
                ))}
              </select>
              <select required value={mapCat} onChange={(e) => setMapCat(e.target.value)} className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs sm:col-span-2">
                <option value="">-- Pilih Kategori --</option>
                {(catsQuery.data?.items || []).map((c) => (
                  <option key={c.label} value={c.label}>{c.label}</option>
                ))}
              </select>
              <select required value={mapAgency} onChange={(e) => setMapAgency(e.target.value)} className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs sm:col-span-2">
                <option value="">-- Pilih OPD Tujuan --</option>
                {(orgsQuery.data?.items || []).map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-neutral-700">
                Prioritas:
                <input type="number" min={1} max={100} value={mapPrio} onChange={(e) => setMapPrio(Number(e.target.value) || 1)} className="ml-2 w-20 rounded-lg border border-neutral-300 px-2 py-1 text-xs" />
              </label>
              <input value={mapNotes} onChange={(e) => setMapNotes(e.target.value)} placeholder="Catatan pemetaan (opsional)" className="min-w-[200px] flex-1 rounded-lg border border-neutral-300 px-2.5 py-1 text-xs" />
              <button type="submit" disabled={createMapMut.isPending} className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white">
                Simpan Pemetaan
              </button>
            </div>
          </form>

          {/* Mappings List */}
          <div className="overflow-x-auto rounded-md border border-neutral-200 bg-white">
            <table className="min-w-full divide-y divide-neutral-200 text-left text-xs">
              <thead className="bg-neutral-50 text-[11px] font-bold uppercase text-neutral-500">
                <tr>
                  <th className="px-3.5 py-2.5">Pemda</th>
                  <th className="px-3.5 py-2.5">Kategori</th>
                  <th className="px-3.5 py-2.5">OPD Tujuan</th>
                  <th className="px-3.5 py-2.5">Prioritas</th>
                  <th className="px-3.5 py-2.5">Validitas</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(mappingsQuery.data?.items || []).length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-neutral-500">Belum ada aturan pemetaan kategori ke OPD yang dikonfigurasi.</td></tr>
                ) : (
                  mappingsQuery.data!.items.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3.5 py-2.5">{m.municipalityCode}</td>
                      <td className="px-3.5 py-2.5 font-semibold">{m.categoryLabel}</td>
                      <td className="px-3.5 py-2.5">{m.agencyLabel} <span className="text-[11px] text-neutral-500">({m.eligibleOpdStaffCount} staf)</span></td>
                      <td className="px-3.5 py-2.5 font-mono">P{m.priority}</td>
                      <td className="px-3.5 py-2.5">
                        <ResourceStatusBadge status={m.isValid ? 'active' : 'partial'} label={m.isValid ? 'Valid' : 'Target Nonaktif'} />
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          <button type="button" onClick={() => toggleMapMut.mutate({ id: m.id, enabled: !m.enabled })} className="rounded border border-neutral-300 px-2 py-1 text-[11px] font-semibold">
                            {m.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button type="button" onClick={() => delMapMut.mutate(m.id)} aria-label="Hapus pemetaan" className="rounded border border-rose-200 px-2 py-1 text-rose-700 hover:bg-rose-50">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Read-Only Routing Validation Panel */}
      {valCat && (
        <section className="rounded-md border border-[var(--primary-border)] bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-bold text-neutral-900">
              <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />
              Pratinjau Validasi Routing (Baca Saja) — {valCat} ({valMun})
            </h2>
            <button type="button" onClick={() => setValCat('')} className="text-xs font-semibold text-neutral-500">Tutup</button>
          </div>
          {validationQuery.data && (
            <div className="mt-2.5 space-y-2 text-xs">
              <div className="flex flex-wrap gap-2">
                <ResourceStatusBadge status={validationQuery.data.valid ? 'active' : 'partial'} label={validationQuery.data.valid ? 'Siap Disalurkan' : 'Perlu Konfigurasi'} />
                <span className="text-neutral-600">OPD memenuhi syarat: <strong>{validationQuery.data.eligibleOpds.length}</strong></span>
              </div>
              {validationQuery.data.warnings.map((w, idx) => (
                <div key={idx} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11.5px] text-amber-900">{w}</div>
              ))}
            </div>
          )}
        </section>
      )}

      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Formulir Kategori">
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); saveCatMut.mutate(); }} className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-5 shadow-xl">
            <h2 className="text-sm font-bold text-neutral-900">{editingCat ? 'Ubah Kategori Laporan' : 'Tambah Kategori Laporan Baru'}</h2>
            <div className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-neutral-700">
                Nama Kategori *
                <input required value={catLabel} onChange={(e) => setCatLabel(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Kode Kategori
                <input value={catCode} onChange={(e) => setCatCode(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Wilayah Pemerintah Daerah
                <select value={catMun} onChange={(e) => setCatMun(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                  {(munsQuery.data?.items || []).map((m) => (
                    <option key={m.code} value={m.code}>{m.code} — {m.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-neutral-700">
                Deskripsi
                <textarea rows={2} value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-xs" />
              </label>
              <label className="flex items-center gap-2 text-xs text-neutral-700">
                <input type="checkbox" checked={catEvReq} onChange={(e) => setCatEvReq(e.target.checked)} />
                Wajib menyertakan bukti foto saat pelaporan
              </label>
              <label className="flex items-center gap-2 text-xs text-neutral-700">
                <input type="checkbox" checked={catEnabled} onChange={(e) => setCatEnabled(e.target.checked)} />
                Kategori aktif di katalog sistem
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setCatModalOpen(false)} className="rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-semibold">Batal</button>
              <button type="submit" disabled={saveCatMut.isPending} className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
