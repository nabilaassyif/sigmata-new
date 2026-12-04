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
    <div ref={pageRef} className="space-y-5">
      {availToast && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
          {availToast}
        </div>
      )}
      {availErr && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-900">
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

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <OperatorProfileForm
          profile={profile}
          identity={identity}
          actorScope={actorScope}
          municipalityName={municipalityName}
          onSaved={handleSaved}
        />

        <aside className="space-y-4">
          <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs">
            <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
              Ringkasan Beban Kerja Saat Ini
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5 text-center">
              <div className="rounded-lg bg-[#f4f8f8] p-3">
                <div className="text-xl font-bold text-[#007a7a]">
                  {statistics.awaitingReviewCount}
                </div>
                <div className="text-[11px] text-neutral-600">Antrean Tinjauan</div>
              </div>
              <div className="rounded-lg bg-[#f4f8f8] p-3">
                <div className="text-xl font-bold text-[#007a7a]">
                  {statistics.decisionsMadeByOperator}
                </div>
                <div className="text-[11px] text-neutral-600">Disposisi Diteruskan</div>
              </div>
              <div className="rounded-lg bg-rose-50 p-3">
                <div className="text-xl font-bold text-rose-700">{statistics.overdueSlaCount}</div>
                <div className="text-[11px] text-rose-700">SLA Terlewati</div>
              </div>
              <div className="rounded-lg bg-neutral-50 p-3">
                <div className="text-sm font-bold text-neutral-800">
                  {profile?.isAvailable ?? true ? 'Aktif' : 'Nonaktif'}
                </div>
                <div className="text-[11px] text-neutral-600">Penugasan Otomatis</div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-neutral-200 bg-white p-4 text-xs text-neutral-700 shadow-2xs">
            <h2 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
              Kebijakan Akses Operator
            </h2>
            <p className="mt-2 leading-relaxed text-neutral-600">
              Perubahan peran, cakupan wilayah hukum, maupun status nonaktif/suspensi akun hanya dapat dilakukan oleh Administrator Sistem melalui layanan manajemen identitas.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
