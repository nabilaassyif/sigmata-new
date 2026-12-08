import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { GovernmentOperatorProfile } from '../../api/operator';
import type { StaffActorScope } from '../../api/lifecycle';
import { operatorKeys } from '../../lib/queryKeys';
import { OperatorAvailabilityControl } from '../../components/operator/OperatorAvailabilityControl';
import { OperatorProfileForm } from '../../components/operator/OperatorProfileForm';

interface OperatorProfilePageProps {
  profile: GovernmentOperatorProfile | null;
  identity: {
    subject: string;
    email: string;
    emailVerified: boolean;
    name: string;
    preferredUsername: string;
    roles: string[] | null;
  };
  statistics: {
    awaitingReviewCount: number;
    agencyAssignedCount: number;
    decisionsMadeByOperator: number;
    overdueSlaCount: number;
  };
  actorScope: StaffActorScope;
  municipalityName: string;
  onRefreshContext: () => Promise<void>;
}

export function OperatorProfilePage({
  profile,
  identity,
  statistics,
  actorScope,
  municipalityName,
  onRefreshContext,
}: OperatorProfilePageProps) {
  const queryClient = useQueryClient();
  const [availToast, setAvailToast] = useState<string>('');
  const [availErr, setAvailErr] = useState<string>('');
  const pageRef = useRef<HTMLDivElement | null>(null);

  // Ensure file upload control rendered inside OperatorProfileForm always exposes an accessible label
  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    const ensureFileInputLabels = () => {
      const inputs = root.querySelectorAll<HTMLInputElement>('input[type="file"]');
      inputs.forEach((el) => {
        const hasLabel =
          Boolean(el.getAttribute('aria-label')) ||
          Boolean(el.getAttribute('aria-labelledby')) ||
          Boolean(el.labels && el.labels.length > 0);
        if (!hasLabel) {
          el.setAttribute('aria-label', 'Foto Profil (JPEG/PNG, maks 5 MB)');
        }
      });
    };
    ensureFileInputLabels();
    const observer = new MutationObserver(ensureFileInputLabels);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [profile]);

  const handleSaved = () => {
    void onRefreshContext();
    void queryClient.invalidateQueries({ queryKey: operatorKeys.dashboard() });
    void queryClient.invalidateQueries({ queryKey: operatorKeys.profile() });
  };

  return (
    <div ref={pageRef} className="space-y-4">
      {availToast && (
        <div role="status" className="rounded border border-[var(--success-border)] bg-[var(--success-subtle)] px-3 py-2 text-xs font-medium text-[var(--success)]">
          {availToast}
        </div>
      )}
      {availErr && (
        <div role="alert" className="rounded border border-[var(--danger-border)] bg-[var(--danger-subtle)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
          {availErr}
        </div>
      )}

      <OperatorAvailabilityControl
        isAvailable={profile?.isAvailable ?? true}
        onChanged={(next) => {
          setAvailErr('');
          setAvailToast(
            next
              ? 'Status ketersediaan diubah menjadi Tersedia untuk penugasan laporan baru.'
              : 'Status ketersediaan diubah menjadi Tidak Tersedia.'
          );
          handleSaved();
        }}
        onError={(msg) => setAvailErr(msg)}
      />

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <OperatorProfileForm
          profile={profile}
          identity={identity}
          actorScope={actorScope}
          municipalityName={municipalityName}
          onSaved={handleSaved}
        />

        <aside className="space-y-3.5">
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="text-xs font-semibold text-[var(--ink-secondary)]">
              Ringkasan Beban Kerja Saat Ini
            </h2>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-center">
              <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="font-data text-lg font-semibold text-[var(--primary)]">
                  {statistics.awaitingReviewCount}
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)]">Antrean Tinjauan</div>
              </div>
              <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="font-data text-lg font-semibold text-[var(--primary)]">
                  {statistics.decisionsMadeByOperator}
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)]">Disposisi Diteruskan</div>
              </div>
              <div className="rounded border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-2.5">
                <div className="font-data text-lg font-semibold text-[var(--danger)]">{statistics.overdueSlaCount}</div>
                <div className="text-[11px] text-[var(--danger)]">SLA Terlewati</div>
              </div>
              <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[13px] font-semibold text-[var(--ink)]">
                  {profile?.isAvailable ?? true ? 'Aktif' : 'Nonaktif'}
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)]">Penugasan Otomatis</div>
              </div>
            </div>
          </section>

          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 text-xs text-[var(--ink-secondary)]">
            <h2 className="text-xs font-semibold text-[var(--ink)]">
              Kebijakan Akses Operator
            </h2>
            <p className="mt-1.5 leading-relaxed">
              Perubahan peran, cakupan wilayah hukum, maupun status nonaktif/suspensi akun hanya dapat dilakukan oleh Administrator Sistem melalui layanan manajemen identitas.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
