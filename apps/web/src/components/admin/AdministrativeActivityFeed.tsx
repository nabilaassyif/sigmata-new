import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { ResourceStatusBadge } from './ResourceStatusBadge';

export interface ActivityFeedEntry {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  municipalityCode: string;
  result: string;
  reason: string;
  createdAt: string;
}

const ACTION_LABELS: Record<string, string> = {
  staff_provisioned: 'Akun staf ditambahkan',
  staff_updated: 'Profil staf diperbarui',
  staff_role_changed: 'Peran staf diubah',
  staff_activated: 'Akun staf diaktifkan',
  staff_deactivated: 'Akun staf dinonaktifkan',
  staff_soft_deactivated: 'Akun staf dinonaktifkan (riwayat dipertahankan)',
  staff_password_reset: 'Reset kata sandi sementara diterbitkan',
  municipality_created: 'Pemerintah daerah didaftarkan',
  municipality_updated: 'Konfigurasi pemda diperbarui',
  municipality_deactivated: 'Pemerintah daerah dinonaktifkan',
  organization_created: 'OPD / unit organisasi didaftarkan',
  organization_updated: 'Data OPD diperbarui',
  organization_deactivated: 'OPD dinonaktifkan',
  organization_staff_associated: 'Staf diasosiasikan ke OPD',
  category_created: 'Kategori laporan ditambahkan',
  category_updated: 'Kategori laporan diperbarui',
  routing_mapping_created: 'Pemetaan routing OPD dibuat',
  routing_mapping_updated: 'Pemetaan routing OPD diperbarui',
  sla_policy_created: 'Kebijakan SLA baru dibuat (Draft)',
  sla_version_draft_created: 'Versi Draft kebijakan SLA dibuat',
  sla_policy_published: 'Kebijakan SLA dipublikasikan & diaktifkan',
  sla_policy_archived: 'Versi kebijakan SLA diarsipkan',
  calendar_updated: 'Kalender kerja diperbarui',
  calendar_exception_added: 'Pengecualian hari libur ditambahkan',
  calendar_holidays_imported: 'Impor hari libur kalender dikonfirmasi',
};

export function formatAdminActionLabel(action: string): string {
  return ACTION_LABELS[action] || action.replaceAll('_', ' ');
}

export function AdministrativeActivityFeed({ items }: { items: ActivityFeedEntry[] }) {
  if (items.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-xs text-neutral-500">
        Belum ada aktivitas administratif tercatat.
      </div>
    );
  }

  return (
    <div className="divide-y divide-neutral-100">
      {items.map((item) => (
        <div key={item.id} className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-neutral-900">
                {formatAdminActionLabel(item.action)}
              </span>
              <ResourceStatusBadge status={item.result} />
              {item.municipalityCode && (
                <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-600">
                  {item.municipalityCode}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-neutral-600">
              Oleh <strong className="text-neutral-800">{item.actorName || item.actorRole}</strong> ·{' '}
              <span className="font-mono">{item.resourceType}:{item.resourceId.slice(0, 18)}</span>
              {item.reason ? ` — ${item.reason}` : ''}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3 text-[11px] text-neutral-500">
            <span>
              {new Date(item.createdAt).toLocaleString('id-ID', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
            <Link
              to={`/audit-log?resourceId=${encodeURIComponent(item.resourceId)}`}
              className="inline-flex items-center gap-0.5 font-semibold text-[var(--primary)] hover:underline"
            >
              Audit <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
