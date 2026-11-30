import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { adminApi, type AdminAgencyItem, type AdminCategoryItem } from '../../api/admin';

type CatalogTab = 'categories' | 'agencies';

export function AdminCatalogPanel() {
  const [tab, setTab] = useState<CatalogTab>('categories');
  const [categories, setCategories] = useState<AdminCategoryItem[]>([]);
  const [agencies, setAgencies] = useState<AdminAgencyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [query, setQuery] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  // Inline edit state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listAdminCatalog();
      setCategories(res.categories || []);
      setAgencies(res.agencies || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat katalog kategori & OPD.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories.filter((c) => !q || c.label.toLowerCase().includes(q));
  }, [categories, query]);

  const filteredAgencies = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agencies.filter((a) => !q || a.label.toLowerCase().includes(q));
  }, [agencies, query]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const val = newLabel.trim();
    if (!val || savingNew) return;
    setSavingNew(true);
    setError('');
    setFeedback('');
    try {
      if (tab === 'categories') {
        await adminApi.createCategory(val);
        setFeedback(`Kategori "${val}" berhasil ditambahkan.`);
      } else {
        await adminApi.createAgency(val);
        setFeedback(`OPD "${val}" berhasil ditambahkan.`);
      }
      setNewLabel('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan item.');
    } finally {
      setSavingNew(false);
    }
  };

  const handleSaveCategory = async (oldLabel: string, enabled: boolean) => {
    const trimmed = editValue.trim();
    if (!trimmed) return;
    setBusyKey(oldLabel);
    setError('');
    setFeedback('');
    try {
      await adminApi.updateCategory(oldLabel, trimmed, enabled);
      setEditingKey(null);
      setFeedback(`Kategori "${trimmed}" diperbarui.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui kategori.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCategory = async (cat: AdminCategoryItem) => {
    setBusyKey(cat.label);
    setError('');
    setFeedback('');
    try {
      await adminApi.updateCategory(cat.label, cat.label, !cat.enabled);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status kategori.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteCategory = async (cat: AdminCategoryItem) => {
    if (!window.confirm(`Hapus atau nonaktifkan kategori "${cat.label}"?`)) return;
    setBusyKey(cat.label);
    setError('');
    setFeedback('');
    try {
      const res = await adminApi.deleteCategory(cat.label);
      setFeedback(
        res.deleted
          ? `Kategori "${cat.label}" dihapus permanen.`
          : `Kategori "${cat.label}" sudah terpakai pada laporan sehingga dinonaktifkan.`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kategori.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveAgency = async (agency: AdminAgencyItem) => {
    const trimmed = editValue.trim();
    if (!trimmed) return;
    setBusyKey(agency.id);
    setError('');
    setFeedback('');
    try {
      await adminApi.updateAgency(agency.id, trimmed, agency.enabled);
      setEditingKey(null);
      setFeedback(`OPD "${trimmed}" diperbarui.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui OPD.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAgency = async (agency: AdminAgencyItem) => {
    setBusyKey(agency.id);
    setError('');
    setFeedback('');
    try {
      await adminApi.updateAgency(agency.id, agency.label, !agency.enabled);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status OPD.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteAgency = async (agency: AdminAgencyItem) => {
    if (!window.confirm(`Hapus atau nonaktifkan OPD "${agency.label}"?`)) return;
    setBusyKey(agency.id);
    setError('');
    setFeedback('');
    try {
      const res = await adminApi.deleteAgency(agency.id);
      setFeedback(
        res.deleted
          ? `OPD "${agency.label}" dihapus permanen.`
          : `OPD "${agency.label}" masih terhubung ke data laporan/petugas sehingga dinonaktifkan.`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus OPD.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">Manajemen Kategori &amp; OPD Penerima</h2>
          <p className="text-xs text-neutral-500">
            Kelola daftar resmi kategori aduan dan perangkat daerah tujuan disposisi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Segarkan
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{feedback}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs">
        <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('categories');
              setEditingKey(null);
            }}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              tab === 'categories' ? 'bg-white text-teal-800 shadow-2xs' : 'text-neutral-600'
            }`}
          >
            Kategori ({categories.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('agencies');
              setEditingKey(null);
            }}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
              tab === 'agencies' ? 'bg-white text-teal-800 shadow-2xs' : 'text-neutral-600'
            }`}
          >
            OPD / Label Penerima ({agencies.length})
          </button>
        </div>

        <form onSubmit={handleAdd} className="flex flex-1 min-w-[260px] max-w-md gap-2">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={tab === 'categories' ? 'Tambah nama kategori baru...' : 'Tambah nama OPD / instansi baru...'}
            className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingNew || !newLabel.trim()}
            className="inline-flex items-center gap-1 rounded-xl bg-[#007a7a] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#006262] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah
          </button>
        </form>
      </div>

      <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-100 pb-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-neutral-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === 'categories' ? 'Cari kategori...' : 'Cari nama OPD...'}
              className="w-full rounded-lg border border-neutral-200 py-1.5 pr-3 pl-8 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
          <span className="text-xs font-medium text-neutral-500">
            Menampilkan {tab === 'categories' ? filteredCategories.length : filteredAgencies.length} item
          </span>
        </div>

        <div className="mt-3 max-h-[520px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-neutral-50 text-[11px] font-semibold text-neutral-600 uppercase">
              <tr>
                <th className="px-3 py-2.5">Nama Label</th>
                <th className="px-3 py-2.5 text-center">Status</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {tab === 'categories'
                ? filteredCategories.map((cat) => {
                    const isEditing = editingKey === cat.label;
                    const busy = busyKey === cat.label;
                    return (
                      <tr key={cat.label} className="hover:bg-neutral-50/70">
                        <td className="px-3 py-2 font-medium text-neutral-900">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="w-full rounded border border-teal-500 px-2.5 py-1 text-xs"
                            />
                          ) : (
                            cat.label
                          )}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleCategory(cat)}
                            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                              cat.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-200 text-neutral-600'
                            }`}
                          >
                            {cat.enabled ? 'Aktif' : 'Nonaktif'}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSaveCategory(cat.label, cat.enabled)}
                                  className="rounded-lg bg-teal-700 p-1.5 text-white hover:bg-teal-800"
                                  title="Simpan"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingKey(null)}
                                  className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600"
                                  title="Batal"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setEditingKey(cat.label);
                                    setEditValue(cat.label);
                                  }}
                                  className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-100"
                                  title="Ubah nama"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeleteCategory(cat)}
                                  className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                                  title="Hapus"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                : filteredAgencies.map((ag) => {
                    const isEditing = editingKey === ag.id;
                    const busy = busyKey === ag.id;
                    return (
                      <tr key={ag.id} className="hover:bg-neutral-50/70">
                        <td className="px-3 py-2 font-medium text-neutral-900">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="w-full rounded border border-teal-500 px-2.5 py-1 text-xs"
                            />
                          ) : (
                            ag.label
                          )}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleAgency(ag)}
                            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                              ag.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-200 text-neutral-600'
                            }`}
                          >
                            {ag.enabled ? 'Aktif' : 'Nonaktif'}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSaveAgency(ag)}
                                  className="rounded-lg bg-teal-700 p-1.5 text-white hover:bg-teal-800"
                                  title="Simpan"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingKey(null)}
                                  className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600"
                                  title="Batal"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setEditingKey(ag.id);
                                    setEditValue(ag.label);
                                  }}
                                  className="rounded-lg border border-neutral-200 p-1.5 text-neutral-600 hover:bg-neutral-100"
                                  title="Ubah nama"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeleteAgency(ag)}
                                  className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                                  title="Hapus"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
