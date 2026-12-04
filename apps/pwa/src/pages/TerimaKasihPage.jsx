import { Button } from '../components/common/Button';
import { ThemeToggleButton } from '../components/common/ThemeToggleButton';
import { CloseIcon } from '../components/icons/Icons';

function ThankYouIllustration() {
  return (
    <svg
      className="sig-thankyou__illustration"
      viewBox="0 0 360 280"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Subtle architectural background */}
      <g opacity="0.9">
        {/* Left hanging lamps */}
        <line x1="68" y1="10" x2="68" y2="62" stroke="#cbd5e1" strokeWidth="1.5" />
        <path d="M58 62H78L88 78H48L58 62Z" fill="#e2e8f0" />
        <ellipse cx="68" cy="79" rx="14" ry="3" fill="#f1f5f9" />

        <line x1="108" y1="10" x2="108" y2="96" stroke="#cbd5e1" strokeWidth="1.5" />
        <path d="M98 96H118L128 112H88L98 96Z" fill="#e2e8f0" />
        <ellipse cx="108" cy="113" rx="14" ry="3" fill="#f1f5f9" />

        {/* Subtle wall bricks */}
        <rect x="34" y="48" width="22" height="8" rx="1.5" stroke="#e2e8f0" strokeWidth="1" />
        <rect x="46" y="59" width="22" height="8" rx="1.5" stroke="#e2e8f0" strokeWidth="1" />
        <rect x="282" y="130" width="20" height="7" rx="1.5" stroke="#e2e8f0" strokeWidth="1" />
        <rect x="294" y="140" width="20" height="7" rx="1.5" stroke="#e2e8f0" strokeWidth="1" />

        {/* Shelf & books on top right */}
        <rect x="242" y="88" width="76" height="5" rx="2" fill="#e2e8f0" />
        <rect x="252" y="54" width="9" height="34" rx="1.5" fill="#cbd5e1" />
        <rect x="263" y="60" width="8" height="28" rx="1.5" fill="#e2e8f0" />
        <rect x="273" y="56" width="9" height="32" rx="1.5" fill="#cbd5e1" />
        <rect x="285" y="74" width="12" height="14" rx="2" fill="#cbd5e1" />
        <path d="M291 74C291 66 285 60 282 58C287 58 292 64 292 74" fill="#cbd5e1" />
        <path d="M292 74C293 65 299 59 302 58C297 62 294 68 293 74" fill="#e2e8f0" />

        {/* Soft circular emblem behind phone */}
        <circle cx="96" cy="134" r="18" fill="#f1f5f9" />
        <circle cx="272" cy="176" r="18" fill="#f1f5f9" />
      </g>

      {/* Ground shadow */}
      <ellipse cx="180" cy="244" rx="135" ry="12" fill="#e2e8f0" opacity="0.65" />

      {/* Center Smartphone Frame */}
      <rect x="114" y="28" width="128" height="214" rx="16" fill="#1e293b" />
      <rect x="119" y="34" width="118" height="202" rx="12" fill="#ffffff" />
      {/* Top Speaker / Notch */}
      <rect x="165" y="30.5" width="26" height="2.5" rx="1.25" fill="#475569" />

      {/* Phone Teal App Bar */}
      <path d="M119 46C119 39.3726 124.373 34 131 34H225C231.627 34 237 39.3726 237 46V56H119V46Z" fill="#069494" />
      <text x="178" y="48.5" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="700" letterSpacing="0.8">
        SIGMATA
      </text>

      {/* Phone Screen Inner Wireframe Cards */}
      <rect x="128" y="64" width="100" height="58" rx="6" fill="#f1f5f9" stroke="#cbd5e1" strokeDasharray="3 2" />
      <rect x="128" y="130" width="100" height="32" rx="6" fill="#f8fafc" stroke="#e2e8f0" />
      <circle cx="139" cy="142" r="5" fill="#cbd5e1" />
      <rect x="148" y="139" width="44" height="3.5" rx="1.75" fill="#cbd5e1" />
      <rect x="148" y="145" width="68" height="3" rx="1.5" fill="#e2e8f0" />

      <rect x="128" y="168" width="100" height="36" rx="6" fill="#f8fafc" stroke="#e2e8f0" />
      <circle cx="139" cy="180" r="5" fill="#cbd5e1" />
      <rect x="148" y="177" width="50" height="3.5" rx="1.75" fill="#cbd5e1" />
      <rect x="148" y="183" width="60" height="3" rx="1.5" fill="#e2e8f0" />

      {/* Floating Pop-out Report Card on Left */}
      <g>
        <rect x="36" y="102" width="128" height="78" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        {/* Card avatar & lines */}
        <circle cx="51" cy="116" r="6" fill="#069494" opacity="0.22" />
        <circle cx="51" cy="114.5" r="2.2" fill="#045959" />
        <path d="M47 120C47.8 118 49.3 117.2 51 117.2C52.7 117.2 54.2 118 55 120" fill="#045959" />
        <rect x="62" y="112" width="38" height="4" rx="2" fill="#94a3b8" />
        <rect x="62" y="118.5" width="68" height="3" rx="1.5" fill="#cbd5e1" />
        {/* Mountain photo thumbnail */}
        <rect x="44" y="128" width="54" height="42" rx="4" fill="#069494" />
        <circle cx="54" cy="138" r="4.5" fill="#045959" />
        <path d="M44 166L59 149L71 160L81 146L98 166V170H44V166Z" fill="#045959" />
        {/* Card lines right of photo */}
        <rect x="106" y="132" width="46" height="3.5" rx="1.75" fill="#cbd5e1" />
        <rect x="106" y="140" width="40" height="3.5" rx="1.75" fill="#e2e8f0" />
        <rect x="106" y="148" width="44" height="3.5" rx="1.75" fill="#e2e8f0" />
        <rect x="106" y="160" width="28" height="6" rx="3" fill="#e6f7f7" />
      </g>

      {/* Potted Plant on Right */}
      <g>
        <path d="M276 218H298L295 242H279L276 218Z" fill="#334155" />
        <path d="M287 218C286 202 279 190 270 184" stroke="#045959" strokeWidth="2" strokeLinecap="round" />
        <path d="M287 218C287 198 289 184 292 174" stroke="#045959" strokeWidth="2" strokeLinecap="round" />
        <path d="M288 218C293 204 301 194 309 188" stroke="#045959" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="268" cy="182" rx="11" ry="7" transform="rotate(-25 268 182)" fill="#069494" />
        <ellipse cx="292" cy="172" rx="10" ry="13" transform="rotate(10 292 172)" fill="#045959" />
        <ellipse cx="310" cy="186" rx="11" ry="7" transform="rotate(28 310 186)" fill="#069494" />
        <ellipse cx="277" cy="200" rx="9" ry="6" transform="rotate(-18 277 200)" fill="#058585" />
      </g>

      {/* Seated Citizen Character */}
      <g>
        {/* Back arm */}
        <path d="M84 202L70 232L77 238L94 210Z" fill="#a85c48" />
        <path d="M68 232C66 237 70 242 76 242L81 240L75 231Z" fill="#a85c48" />
        {/* Legs */}
        <path d="M92 222L146 218L198 228L192 242L126 238L84 238Z" fill="#334155" />
        <path d="M126 226L158 198C164 193 172 197 174 206L182 232L166 236L156 214L134 234Z" fill="#475569" />
        {/* Teal Sneaker */}
        <path d="M196 226L222 234C226 236 227 242 222 243H190L196 226Z" fill="#069494" />
        <rect x="189" y="241" width="36" height="3" rx="1.5" fill="#e2e8f0" />
        {/* Torso / Teal Striped Shirt */}
        <path d="M85 186C90 176 108 175 114 185L120 220H84L85 186Z" fill="#069494" />
        <path d="M86 196H116" stroke="#045959" strokeWidth="2.5" />
        <path d="M85 206H118" stroke="#045959" strokeWidth="2.5" />
        <path d="M85 215H119" stroke="#045959" strokeWidth="2" />
        {/* Front Arm Holding Phone */}
        <path d="M108 189L127 204L142 196L146 202L126 214L103 196Z" fill="#b86b56" />
        {/* Handheld Phone */}
        <rect x="139" y="185" width="11" height="18" rx="2.5" transform="rotate(-18 139 185)" fill="#1e293b" />
        <rect x="141" y="187" width="7" height="13" rx="1" transform="rotate(-18 141 187)" fill="#e6f7f7" />
        {/* Head & Teal Cap */}
        <circle cx="102" cy="166" r="10.5" fill="#b86b56" />
        <path d="M92 162C92 155 98 152 105 153C110 154 113 158 112 162Z" fill="#069494" />
        <path d="M106 159H120C121 159 121 161.5 119 162H106Z" fill="#045959" />
        {/* Face details */}
        <circle cx="105" cy="166" r="1.1" fill="#1e293b" />
        <circle cx="110" cy="166" r="1.1" fill="#1e293b" />
        <path d="M105 170.5C106.5 172 109 172 110.5 170.5" stroke="#1e293b" strokeWidth="1.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function TerimaKasihPage({
  onViewReport,
  onBackHome,
}) {
  return (
    <div className="sig-page sig-thankyou-page">
      <header className="sig-thankyou__header">
        <button
          type="button"
          onClick={onBackHome}
          className="sig-navbar__btn"
          aria-label="Tutup dan kembali ke Beranda"
        >
          <CloseIcon size={20} color="var(--text-secondary)" />
        </button>
        <div className="sig-navbar__actions">
          <ThemeToggleButton variant="icon" />
        </div>
      </header>

      <main className="sig-thankyou__main">
        <div className="sig-thankyou__hero">
          <ThankYouIllustration />
          <h1 className="sig-thankyou__title">Terima kasih telah melapor</h1>
          <p className="sig-thankyou__subtitle">
            Kami akan segera memproses laporanmu. Mohon tunggu dan pantau selama beberapa hari ke depan.
          </p>
        </div>

        <div className="sig-thankyou__actions">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={onViewReport}
          >
            Lihat Laporan
          </Button>
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            onClick={onBackHome}
          >
            Kembali ke Beranda
          </Button>
        </div>
      </main>
    </div>
  );
}
