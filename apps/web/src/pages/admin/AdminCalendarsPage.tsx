import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Plus, Trash2, Upload } from 'lucide-react';
import { adminPortalApi, type AdminCalendarItem } from '../../api/adminPortal';
import { adminKeys } from '../../lib/queryKeys';
import { ResourceStatusBadge } from '../../components/admin/ResourceStatusBadge';

const WEEKDAY_NAMES = [
  { id: 1, label: 'Sen' },
  { id: 2, label: 'Sel' },
  { id: 3, label: 'Rab' },
  { id: 4, label: 'Kam' },
  { id: 5, label: 'Jum' },
  { id: 6, label: 'Sab' },
  { id: 7, label: 'Min' },
];

export function AdminCalendarsPage() {
  const queryClient = useQueryClient();
  const calsQuery = useQuery({
    queryKey: adminKeys.calendars(),
    queryFn: ({ signal }) => adminPortalApi.listCalendars(signal),
  });

  const [selectedId, setSelectedId] = useState('');
  const [editDays, setEditDays] = useState<number[] | null>(null);
  const [editTZ, setEditTZ] = useState('');
  const [editEffFrom, setEditEffFrom] = useState('');
  const [editEffTo, setEditEffTo] = useState('');

  const [exDate, setExDate] = useState('');
  const [exDesc, setExDesc] = useState('');
  const [exType, setExType] = useState<'public_holiday' | 'municipal_holiday' | 'exceptional_non_working' | 'exceptional_working'>('public_holiday');
  const [exWorking, setExWorking] = useState(false);

  const [viewMonth, setViewMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const [importOpen, setImportOpen] = useState(false);
  const [importRaw, setImportRaw] = useState('');
  const [importPreview, setImportPreview] = useState<Awaited<ReturnType<typeof adminPortalApi.previewCalendarImport>> | null>(null);
  const [parsedEntries, setParsedEntries] = useState<Array<{ exceptionDate: string; description: string; isWorkingDay: boolean; exceptionType: string }>>([]);

  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const items = calsQuery.data?.items || [];
  const selected = items.find((c) => c.id === selectedId) || items[0] || null;

  const chooseCalendar = (c: AdminCalendarItem) => {
    setSelectedId(c.id);
    setEditDays([...c.workingDays]);
    setEditTZ(c.timezone);
    setEditEffFrom(c.effectiveFrom || '');
    setEditEffTo(c.effectiveTo || '');
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: adminKeys.calendars() });
  };

  const saveCalMut = useMutation({
    mutationFn: () =>
      adminPortalApi.updateCalendar(selected!.id, {
        name: selected!.name,
        timezone: editTZ || selected!.timezone,
        workingDays: editDays || selected!.workingDays,
        effectiveFrom: editEffFrom || null,
        effectiveTo: editEffTo || null,
        isActive: selected!.isActive,
      }),
    onSuccess: () => {
      setToast({ kind: 'ok', text: 'Konfigurasi hari kerja dan rentang efektif kalender disimpan.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan kalender' }),
  });

  const addExMut = useMutation({
    mutationFn: () =>
      adminPortalApi.addCalendarException(selected!.id, {
        exceptionDate: exDate,
        description: exDesc,
        isWorkingDay: exType === 'exceptional_working' ? true : exWorking,
        exceptionType: exType,
      }),
    onSuccess: () => {
      setExDate('');
      setExDesc('');
      setToast({ kind: 'ok', text: 'Pengecualian hari kerja/libur ditambahkan ke kalender.' });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menambah tanggal libur' }),
  });

  const delExMut = useMutation({
    mutationFn: (exId: string) => adminPortalApi.deleteCalendarException(selected!.id, exId),
    onSuccess: refresh,
  });

  const previewImportMut = useMutation({
    mutationFn: (entries: typeof parsedEntries) => adminPortalApi.previewCalendarImport(selected!.id, entries),
    onSuccess: (res) => setImportPreview(res),
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Pratinjau impor gagal' }),
  });

  const commitImportMut = useMutation({
    mutationFn: () => adminPortalApi.commitCalendarImport(selected!.id, parsedEntries),
    onSuccess: (res) => {
      setImportOpen(false);
      setImportPreview(null);
      setImportRaw('');
      setToast({
        kind: 'ok',
        text: `Impor dikonfirmasi: ${res.insertedCount} hari libur baru ditambahkan (${res.duplicateCount} duplikat dilewati tanpa menimpa).`,
      });
      refresh();
    },
    onError: (err) => setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mengimpor kalender' }),
  });

  const parseImportText = () => {
    const lines = importRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const entries = lines.map((line) => {
      const [datePart, descPart, typePart] = line.split(/[;,|]/).map((s) => s.trim());
      return {
        exceptionDate: datePart || '',
        description: descPart || 'Hari Libur Resmi',
        isWorkingDay: typePart === 'exceptional_working',
        exceptionType: typePart || 'public_holiday',
      };
    });
    setParsedEntries(entries);
    if (entries.length > 0 && selected) {
      previewImportMut.mutate(entries);
    }
  };

  if (calsQuery.isLoading) return <div className="h-64 animate-pulse-subtle rounded-md bg-neutral-200" />;

  const workingDays = selected && editDays && selected.id === selectedId ? editDays : selected?.workingDays || [1, 2, 3, 4, 5];

  // Build simple monthly visualization grid
  const [yrStr, moStr] = viewMonth.split('-');
  const yr = Number(yrStr) || 2026;
  const mo = (Number(moStr) || 1) - 1;
  const firstDay = new Date(yr, mo, 1);
  const daysInMonth = new Date(yr, mo + 1, 0).getDate();
  const startPad = ((firstDay.getDay() || 7) - 1);
  const exMap = new Map((selected?.exceptions || []).map((e) => [e.exceptionDate, e]));

  return (
    <div className="space-y-4">
      {toast && (
        <div role={toast.kind === 'err' ? 'alert' : 'status'} className={`rounded-md border px-4 py-2.5 text-xs font-medium ${toast.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {toast.text}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Calendar Inventory */}
        <aside className="space-y-2 rounded-md border border-neutral-200 bg-white p-3 lg:col-span-4">
          <h2 className="px-1 text-xs font-bold uppercase tracking-wide text-neutral-500">Daftar Kalender Kerja</h2>
          {items.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => chooseCalendar(c)}
              className={`w-full rounded-md border p-3 text-left transition ${
                selected?.id === c.id ? 'border-[var(--primary)] bg-[var(--primary-subtle)]' : 'border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-neutral-900">{c.name}</div>
                  <div className="font-mono text-[11px] text-neutral-500">{c.code} · {c.timezone}</div>
                </div>
                <ResourceStatusBadge status={c.isActive ? 'active' : 'inactive'} />
              </div>
              <div className="mt-1.5 text-[11px] text-neutral-600">
                {c.municipalityName || 'Pemda'} · {c.holidayCount} pengecualian · {c.linkedActivePolicies} SLA aktif
              </div>
            </button>
          ))}
        </aside>

        {/* Calendar Editor + Monthly Grid + Exceptions Table */}
        <section className="space-y-4 lg:col-span-8">
          {selected && (
            <>
              <div className="rounded-md border border-neutral-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-neutral-900">
                      <CalendarClock className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      {selected.name}
                    </h2>
                    <p className="text-[11px] text-neutral-500">
                      Perubahan kalender hanya memengaruhi perhitungan batas waktu baru dan tidak mengubah tenggat historis yang telah tersimpan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--primary-subtle)]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Impor Hari Libur
                  </button>
                </div>

                {/* Working weekdays & effective range */}
                <div className="mt-3 space-y-3 text-xs">
                  <div>
                    <span className="font-semibold text-neutral-700">Hari Kerja Mingguan:</span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {WEEKDAY_NAMES.map((d) => {
                        const checked = workingDays.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              const next = checked ? workingDays.filter((x) => x !== d.id) : [...workingDays, d.id].sort();
                              setEditDays(next);
                            }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              checked ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-[var(--primary)]' : 'border-neutral-200 bg-neutral-50 text-neutral-500'
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <label className="block font-semibold text-neutral-700">
                      Zona Waktu
                      <select
                        value={editTZ || selected.timezone}
                        onChange={(e) => setEditTZ(e.target.value)}
                        className="mt-1 block rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
                      >
                        <option value="Asia/Jakarta">Asia/Jakarta</option>
                        <option value="Asia/Makassar">Asia/Makassar</option>
                        <option value="Asia/Jayapura">Asia/Jayapura</option>
                      </select>
                    </label>
                    <label className="block font-semibold text-neutral-700">
                      Berlaku Dari
                      <input type="date" value={editEffFrom} onChange={(e) => setEditEffFrom(e.target.value)} className="mt-1 block rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs" />
                    </label>
                    <label className="block font-semibold text-neutral-700">
                      Berlaku Sampai
                      <input type="date" value={editEffTo} onChange={(e) => setEditEffTo(e.target.value)} className="mt-1 block rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs" />
                    </label>
                    <button
                      type="button"
                      disabled={saveCalMut.isPending}
                      onClick={() => saveCalMut.mutate()}
                      className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      Simpan Kalender
                    </button>
                  </div>
                </div>
              </div>

              {/* Monthly Calendar Visualization */}
              <div className="rounded-md border border-neutral-200 bg-white p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-600">Visualisasi Kalender Bulanan</h3>
                  <input
                    type="month"
                    aria-label="Bulan visualisasi kalender"
                    value={viewMonth}
                    onChange={(e) => setViewMonth(e.target.value)}
                    className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs"
                  />
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
                  {WEEKDAY_NAMES.map((w) => (
                    <div key={w.id} className="py-1 font-bold text-neutral-500">{w.label}</div>
                  ))}
                  {Array.from({ length: startPad }).map((_, idx) => (
                    <div key={`pad-${idx}`} />
                  ))}
                  {Array.from({ length: daysInMonth }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const isoDate = `${yr}-${String(mo + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                    const dt = new Date(yr, mo, dayNum);
                    const isoWd = dt.getDay() || 7;
                    const ex = exMap.get(isoDate);
                    const isWork = ex ? ex.isWorkingDay : workingDays.includes(isoWd);
                    return (
                      <div
                        key={isoDate}
                        title={ex ? ex.description : isWork ? 'Hari Kerja' : 'Akhir Pekan'}
                        className={`rounded-lg border p-1.5 ${
                          ex
                            ? ex.isWorkingDay
                              ? 'border-sky-300 bg-sky-50 text-sky-900'
                              : 'border-rose-300 bg-rose-50 text-rose-900'
                            : isWork
                              ? 'border-neutral-200 bg-white text-neutral-800'
                              : 'border-neutral-200 bg-neutral-100 text-neutral-400'
                        }`}
                      >
                        <div className="font-bold">{dayNum}</div>
                        {ex && <div className="truncate text-[11px] font-semibold">{ex.description}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Editable Exceptions Table */}
              <div className="rounded-md border border-neutral-200 bg-white p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-600">
                  Daftar Pengecualian & Hari Libur ({selected.exceptions.length})
                </h3>

                <form
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    addExMut.mutate();
                  }}
                  className="mt-3 flex flex-wrap items-end gap-2 text-xs"
                >
                  <input
                    type="date"
                    required
                    aria-label="Tanggal pengecualian atau hari libur"
                    value={exDate}
                    onChange={(e) => setExDate(e.target.value)}
                    className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    required
                    aria-label="Keterangan hari libur atau pengecualian"
                    value={exDesc}
                    onChange={(e) => setExDesc(e.target.value)}
                    placeholder="Keterangan hari libur..."
                    className="min-w-[200px] flex-1 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
                  />
                  <select
                    aria-label="Jenis pengecualian kalender"
                    value={exType}
                    onChange={(e) => {
                      const val = e.target.value as typeof exType;
                      setExType(val);
                      setExWorking(val === 'exceptional_working');
                    }}
                    className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="public_holiday">Libur Nasional</option>
                    <option value="municipal_holiday">Libur Daerah</option>
                    <option value="exceptional_non_working">Non-Kerja Khusus</option>
                    <option value="exceptional_working">Hari Kerja Khusus</option>
                  </select>
                  <button type="submit" disabled={addExMut.isPending} className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white">
                    <Plus className="h-3.5 w-3.5" /> Tambah
                  </button>
                </form>

                <div className="mt-3 max-h-60 overflow-y-auto divide-y divide-neutral-100 border-t border-neutral-100">
                  {selected.exceptions.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between py-2 text-xs">
                      <div>
                        <span className="font-mono font-bold text-neutral-900">{ex.exceptionDate}</span>
                        <span className="ml-2 text-neutral-700">{ex.description}</span>
                        <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${ex.isWorkingDay ? 'bg-sky-50 text-sky-800' : 'bg-rose-50 text-rose-800'}`}>
                          {ex.isWorkingDay ? 'Hari Kerja Khusus' : 'Libur'}
                        </span>
                      </div>
                      <button type="button" onClick={() => delExMut.mutate(ex.id)} aria-label="Hapus tanggal libur" className="rounded p-1 text-rose-700 hover:bg-rose-50">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Impor Hari Libur Kalender">
          <div className="w-full max-w-xl rounded-lg border border-neutral-200 bg-white p-5 shadow-xl text-xs">
            <h2 className="text-sm font-bold text-neutral-900">Impor Daftar Hari Libur (Pratinjau & Validasi Duplikat)</h2>
            <p className="mt-1 text-neutral-500">Masukkan satu entri per baris dengan format: <code>YYYY-MM-DD, Keterangan</code></p>
            <textarea
              rows={5}
              aria-label="Daftar hari libur untuk diimpor"
              value={importRaw}
              onChange={(e) => setImportRaw(e.target.value)}
              placeholder={"2026-03-19, Hari Suci Nyepi\n2026-03-31, Idul Fitri 1447 H"}
              className="mt-3 w-full rounded-lg border border-neutral-300 p-2.5 font-mono text-xs"
            />
            <div className="mt-2 flex justify-end">
              <button type="button" onClick={parseImportText} className="rounded-lg border border-[var(--primary)] px-3 py-1.5 font-semibold text-[var(--primary)]">
                Pratinjau Impor
              </button>
            </div>

            {importPreview && (
              <div className="mt-3 space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-3">
                <div className="flex gap-3 font-semibold">
                  <span className="text-emerald-700">Siap Impor: {importPreview.readyCount}</span>
                  <span className="text-amber-700">Duplikat (Dilewati): {importPreview.duplicateCount}</span>
                  <span className="text-rose-700">Tidak Valid: {importPreview.invalidCount}</span>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {importPreview.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between rounded bg-white px-2 py-1 text-[11px]">
                      <span><strong>{it.exceptionDate}</strong> — {it.description}</span>
                      <span className="font-semibold">{it.status} {it.reason ? `(${it.reason})` : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setImportOpen(false)} className="rounded-lg border border-neutral-300 px-3.5 py-1.5 font-semibold">Tutup</button>
              <button
                type="button"
                disabled={!importPreview || importPreview.readyCount === 0 || commitImportMut.isPending}
                onClick={() => commitImportMut.mutate()}
                className="rounded-lg bg-[var(--primary)] px-4 py-1.5 font-semibold text-white disabled:opacity-40"
              >
                Konfirmasi Impor ({importPreview?.readyCount ?? 0})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
