import { Eye, Lock, Mail, MapPin, Phone, ShieldAlert, User } from 'lucide-react';
import type { ReporterInfo } from '../../api/lifecycle';

interface ReporterInformationPanelProps {
  reporter?: ReporterInfo | null;
  isPublic: boolean;
  complaintType: string;
}

export function ReporterInformationPanel({
  reporter,
  isPublic,
  complaintType,
}: ReporterInformationPanelProps) {
  const isConfidential = !isPublic || reporter?.isConfidential;

  return (
    <section
      aria-label="Panel Informasi Pelapor"
      className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs"
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900">
            <User className="h-3.5 w-3.5 text-[#007a7a]" aria-hidden="true" />
            Informasi Pelapor
          </h3>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
              isConfidential
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            {isConfidential ? <Lock className="h-3 w-3" aria-hidden="true" /> : <Eye className="h-3 w-3" aria-hidden="true" />}
            {isConfidential ? 'Rahasia / Privat' : 'Publik'}
          </span>
        </div>

        {reporter?.redacted ? (
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
            Identitas pelapor dibatasi dan tidak ditampilkan untuk cakupan akses saat ini.
          </div>
        ) : (
          <div className="space-y-1.5 text-xs text-neutral-700">
            <div className="font-bold text-neutral-900">
              {reporter?.displayName || 'Pelapor Terdaftar'}
            </div>
            {reporter?.email && (
              <div className="flex items-center gap-1.5 text-[11.5px]">
                <Mail className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
                <span className="truncate">{reporter.email}</span>
              </div>
            )}
            <div className="flex items-center gap-1.5 text-[11.5px]">
              <Phone className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
              <span>{reporter?.phoneNumber || 'Nomor telepon tidak dicantumkan'}</span>
            </div>
            {(reporter?.districtCode || reporter?.municipalityCode) && (
              <div className="flex items-center gap-1.5 text-[11.5px]">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
                <span>
                  Domisili: {[reporter?.districtCode, reporter?.municipalityCode].filter(Boolean).join(', ')}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 space-y-1.5 border-t border-neutral-100 pt-2.5 text-[11px]">
        <div className="flex items-center justify-between text-neutral-600">
          <span>Jalur Pengaduan:</span>
          <strong className="text-neutral-900">
            {complaintType === 'oversight' ? 'Pengawasan Internal (APIP)' : 'Layanan Publik Reguler'}
          </strong>
        </div>
        {isConfidential && (
          <div className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10.5px] text-amber-900">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Lindungi kerahasiaan identitas pelapor; dilarang menyebarkan data ke publik atau pihak tak berwenang.</span>
          </div>
        )}
      </div>
    </section>
  );
}
