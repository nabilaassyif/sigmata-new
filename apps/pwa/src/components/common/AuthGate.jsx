import { useEffect, useRef, useState } from 'react';
import { api, IS_MOCK } from '../../api';
import {
  ArrowRightIcon,
  ClockHistoryIcon,
  LocationPinIconSolid,
  SigmataLogo,
  UpvoteIcon,
} from '../icons/Icons';
import { ThemeToggleButton } from './ThemeToggleButton';

const FACTS = [
  { value: '2 daerah', label: 'Perwali Tangerang & Yogyakarta' },
  { value: 'Radius 5 km', label: 'Validasi warga sekitar lokasi' },
  { value: 'Asia/Jakarta', label: 'Jam kerja & hari libur resmi' },
];

const WORKFLOW_STEPS = [
  {
    step: '1',
    title: 'Lapor + foto',
    desc: 'Ambil foto kondisi lapangan, tandai lokasi atau GPS, lalu kirim aduan sebagai laporan publik atau privat.',
  },
  {
    step: '2',
    title: 'Verifikasi & disposisi AI',
    desc: 'Sistem memeriksa kelengkapan lalu merutekan laporan ke perangkat daerah berwenang atau operator peninjau.',
  },
  {
    step: '3',
    title: 'Penanganan OPD',
    desc: 'Dinas menindaklanjuti dengan SLA respon dan SLA penyelesaian yang dipantau secara terpisah.',
  },
  {
    step: '4',
    title: 'Tuntas substantif',
    desc: 'Laporan tidak pernah ditutup otomatis hanya karena lewat tenggat. Setiap tahap tercatat di log audit.',
  },
];

const REGULATIONS = [
  {
    badge: 'TNG-PERWALI-40-2025',
    title: 'Kota Tangerang',
    law: 'Perwali No. 40 Tahun 2025',
    rows: [
      ['Verifikasi aduan', 'Ps. 17 ayat 2', '3 hari kerja'],
      ['Respon OPD non-pengawasan', 'Ps. 21 ayat 3', '14 hari kerja'],
      ['Tanggapan tindak lanjut pelapor', 'Ps. 21 ayat 6-7', '10 hari kerja'],
      ['Aduan pengawasan APIP', 'Ps. 22 ayat 3', '60 hari kerja'],
    ],
  },
  {
    badge: 'JOG-PERWALI-79-2023',
    title: 'Kota Yogyakarta',
    law: 'Perwali No. 79 Tahun 2023',
    rows: [
      ['Respon awal pengaduan', 'Ps. 6 ayat 2', '24 jam'],
      ['Verifikasi & SP4N-LAPOR', 'Ps. 7 & Ps. 15', '3 hari kalender'],
      ['Koordinasi lintas OPD', 'Ps. 19 ayat 1', '144 jam'],
      ['Penyelesaian berjenjang', 'Ps. 20', '2 / 6 / 14 s.d. 60 hari kalender'],
    ],
  },
];

function Glyph({ size = 16, children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const CheckGlyph = (props) => (
  <Glyph {...props}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Glyph>
);

const SparkGlyph = (props) => (
  <Glyph {...props}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18" />
  </Glyph>
);

function RoadPhoto({ className }) {
  return (
    <svg className={className} viewBox="0 0 240 130" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="240" height="130" fill="#cfe5e5" />
      <rect y="0" width="240" height="48" fill="#e3f1f1" />
      <polygon points="96,48 144,48 238,130 2,130" fill="#587070" />
      <path d="M120 52v8M120 68v12M120 88v16M120 112v18" stroke="#e8f3f3" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="150" cy="104" rx="26" ry="9" fill="#2c3f3f" />
      <ellipse cx="150" cy="102" rx="20" ry="6" fill="#1d2b2b" />
    </svg>
  );
}

// Blocks the app until a citizen session exists (always signed in when running against the mock API).
export function AuthGate({ children }) {
  const [state, setState] = useState('loading'); // loading | signedIn | signedOut | error
  const stageRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getSession()
      .then((session) => !cancelled && setState(session ? 'signedIn' : 'signedOut'))
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
  }, []);

  // Subtle pointer depth on the hero cards only: fine pointers, no reduced motion.
  useEffect(() => {
    if (state === 'signedIn' || state === 'loading') return undefined;
    const el = stageRef.current;
    if (!el || !window.matchMedia) return undefined;
    const allowed = window.matchMedia(
      '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    );
    if (!allowed.matches) return undefined;

    let raf = 0;
    const apply = (x, y) => {
      raf = 0;
      el.style.setProperty('--px', x.toFixed(3));
      el.style.setProperty('--py', y.toFixed(3));
    };
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
      const y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
      if (raf) window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => apply(x, y));
    };
    const onLeave = () => {
      if (raf) window.cancelAnimationFrame(raf);
      apply(0, 0);
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [state]);

  if (state === 'signedIn') return children;

  if (state === 'loading') {
    return (
      <div className="sig-lp sig-lp-loading" role="status" aria-live="polite">
        <SigmataLogo size={42} />
        <div className="sig-lp-loading__text">
          <span className="sig-lp-pulse" />
          <span>Memeriksa sesi akunmu...</span>
        </div>
      </div>
    );
  }

  const showAuthCtas = true;

  return (
    <div className="sig-lp">
      <div className="sig-lp-top">
        <header className="sig-lp-nav">
          <div className="sig-lp-nav__pill">
            <a href="#top" className="sig-lp-brand" aria-label="SIGMATA-LAKSA, ke atas">
              <SigmataLogo size={30} />
              <span className="sig-lp-brand__text">
                <strong>SIGMATA-LAKSA</strong>
                <small>Civic AI &amp; Statutory SLA</small>
              </span>
            </a>

            <nav className="sig-lp-links" aria-label="Navigasi landing page">
              <a href="#fitur">Fitur</a>
              <a href="#alur">Alur SLA</a>
              <a href="#regulasi">Regulasi</a>
            </nav>

            <div className="sig-lp-nav__actions">
              <ThemeToggleButton variant="icon" />
              {showAuthCtas && (
                <>
                  <a className="sig-button sig-button--secondary sig-button--sm sig-lp-nav__secondary" href={api.registerUrl()}>
                    Daftar
                  </a>
                  <a className="sig-button sig-button--primary sig-button--sm" href={api.loginUrl()}>
                    Masuk
                  </a>
                </>
              )}
            </div>
          </div>
        </header>

        <main id="top">
          <section className="sig-lp-hero">
            <div className="sig-lp-hero__copy">
              <span className="sig-lp-eyebrow">
                <i aria-hidden="true" />
                Layanan aspirasi &amp; aduan publik terverifikasi
              </span>

              <h1 className="sig-lp-title">
                Laporkan masalah kota. <span>Kawal batas waktu SLA secara real-time.</span>
              </h1>

              <p className="sig-lp-subtitle">
                Platform pelaporan warga berbasis bukti foto wajib, validasi tetangga radius 5 km, perutean AI otomatis,
                serta penghitungan tenggat resmi sesuai Peraturan Wali Kota.
              </p>

              {state === 'error' && (
                <div className="sig-lp-error">
                  <p className="sig-auth-error">Tidak dapat terhubung ke layanan. Silakan coba beberapa saat lagi.</p>
                  <div className="sig-lp-cta-row">
                    <button
                      type="button"
                      className="sig-button sig-button--primary sig-button--lg"
                      onClick={() => window.location.reload()}
                    >
                      Coba lagi
                    </button>
                    {showAuthCtas && (
                      <>
                        <a className="sig-button sig-button--secondary sig-button--lg" href={api.loginUrl()}>
                          Masuk ke akun
                        </a>
                        <a className="sig-button sig-button--secondary sig-button--lg" href={api.registerUrl()}>
                          Daftar warga baru
                        </a>
                      </>
                    )}
                  </div>
                </div>
              )}

              {state === 'signedOut' && showAuthCtas && (
                <div className="sig-lp-cta-row">
                  <a className="sig-button sig-button--primary sig-button--lg" href={api.loginUrl()}>
                    <span>Masuk ke akun warga</span>
                    <ArrowRightIcon size={17} color="#ffffff" />
                  </a>
                  <a className="sig-button sig-button--secondary sig-button--lg" href={api.registerUrl()}>
                    Daftar warga baru
                  </a>
                </div>
              )}
            </div>

            {/* Product preview: one phone, three supporting cards */}
            <div className="sig-lp-stage" ref={stageRef} aria-hidden="true">
              <div className="sig-lp-phone-crop">
                <div className="sig-lp-phone">
                  <div className="sig-lp-phone__bar">
                    <span>Detail laporan</span>
                    <em>Diproses</em>
                  </div>
                  <RoadPhoto className="sig-lp-phone__photo" />
                  <div className="sig-lp-phone__row">
                    <strong>Infrastruktur jalan</strong>
                    <span className="sig-lp-phone__sla">13 hari kerja</span>
                  </div>
                  <div className="sig-lp-phone__loc">
                    <LocationPinIconSolid size={13} color="currentColor" />
                    <span>Kec. Cipondoh, Kota Tangerang</span>
                  </div>
                  <div className="sig-lp-phone__steps">
                    {['Dikirim', 'Diverifikasi', 'Ditangani', 'Tuntas'].map((label, i) => (
                      <div key={label} className={i < 2 ? 'is-done' : i === 2 ? 'is-active' : ''}>
                        <i />
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                  <div className="sig-lp-phone__support">
                    <UpvoteIcon size={14} filled color="currentColor" />
                    <span>24 warga mendukung</span>
                  </div>
                </div>
              </div>

              <div className="sig-lp-float sig-lp-float--sla">
                <span className="sig-lp-float__label">
                  <ClockHistoryIcon size={14} color="currentColor" />
                  SLA respon OPD
                </span>
                <strong>13 hari kerja tersisa</strong>
                <div className="sig-lp-bar">
                  <span style={{ width: '93%' }} />
                </div>
                <small>Dinas PUPR. Perwali Kota Tangerang No. 40/2025, Ps. 21 ayat 3.</small>
              </div>

              <div className="sig-lp-float sig-lp-float--ai">
                <span className="sig-lp-float__label">
                  <SparkGlyph size={14} />
                  Klasifikasi AI otomatis
                </span>
                <strong>Infrastruktur jalan</strong>
                <small>Yakin 94,2%. Diteruskan ke OPD berwenang.</small>
              </div>

              <div className="sig-lp-float sig-lp-float--community">
                <span className="sig-lp-float__label">
                  <LocationPinIconSolid size={14} color="currentColor" />
                  Kolaborasi warga
                </span>
                <div className="sig-lp-avatars">
                  <i>A</i>
                  <i>R</i>
                  <i>S</i>
                  <i>D</i>
                  <span className="sig-lp-avatars__score">
                    <UpvoteIcon size={12} filled color="currentColor" />
                    +3,5 skor
                  </span>
                </div>
                <strong>8 warga radius &lt; 500 m mengonfirmasi</strong>
              </div>
            </div>
          </section>

          <section className="sig-lp-facts" aria-label="Ringkasan layanan">
            {FACTS.map((f) => (
              <div key={f.value}>
                <strong>{f.value}</strong>
                <span>{f.label}</span>
              </div>
            ))}
          </section>

          {/* Fitur */}
          <section id="fitur" className="sig-lp-section">
            <div className="sig-lp-head">
              <span className="sig-lp-kicker">Keunggulan platform</span>
              <h2>Akuntabilitas publik yang bisa diukur</h2>
              <p>
                Prioritas suara warga dipisahkan dari tenggat hukum instansi, sehingga setiap laporan diproses adil dan
                transparan.
              </p>
            </div>

            <div className="sig-lp-bento">
              <article className="sig-lp-card sig-lp-card--wide">
                <div className="sig-lp-card__text">
                  <h3>Bukti foto wajib &amp; lokasi akurat</h3>
                  <p>Setiap aduan dilengkapi bukti foto terverifikasi dan koordinat presisi untuk mencegah laporan fiktif.</p>
                </div>
                <div className="sig-lp-viz sig-lp-viz--proof" aria-hidden="true">
                  <RoadPhoto className="sig-lp-viz__thumb" />
                  <div className="sig-lp-viz__lines">
                    <strong>Jalan berlubang di Jl. Raya Cipondoh</strong>
                    <div>
                      <span className="sig-lp-chip">
                        <LocationPinIconSolid size={12} color="currentColor" />
                        Koordinat terkunci
                      </span>
                      <span className="sig-lp-chip">
                        <CheckGlyph size={12} />
                        2 foto
                      </span>
                    </div>
                  </div>
                </div>
              </article>

              <article className="sig-lp-card sig-lp-card--narrow">
                <div className="sig-lp-card__text">
                  <h3>Validasi tetangga 5 km</h3>
                  <p>Warga sekitar mendukung dan mengonfirmasi kejadian untuk menaikkan skor prioritas antrean.</p>
                </div>
                <div className="sig-lp-viz sig-lp-viz--radius" aria-hidden="true">
                  <svg viewBox="0 0 200 120" role="presentation">
                    <circle cx="100" cy="60" r="52" className="ring" />
                    <circle cx="100" cy="60" r="34" className="ring" />
                    <circle cx="100" cy="60" r="16" className="ring ring--solid" />
                    <circle cx="100" cy="60" r="4.5" className="dot dot--main" />
                    <circle cx="72" cy="44" r="3.5" className="dot" />
                    <circle cx="128" cy="50" r="3.5" className="dot" />
                    <circle cx="116" cy="82" r="3.5" className="dot" />
                    <circle cx="146" cy="76" r="3.5" className="dot dot--far" />
                    <circle cx="58" cy="78" r="3.5" className="dot dot--far" />
                    <text x="152" y="18" className="label">5 km</text>
                  </svg>
                </div>
              </article>

              <article className="sig-lp-card sig-lp-card--narrow">
                <div className="sig-lp-card__text">
                  <h3>Klasifikasi AI otomatis</h3>
                  <p>AI menentukan kategori aduan dan memetakannya ke OPD terkait tanpa input manual.</p>
                </div>
                <div className="sig-lp-viz sig-lp-viz--ai" aria-hidden="true">
                  <div className="sig-lp-route">
                    <span className="sig-lp-chip sig-lp-chip--solid">Infrastruktur jalan</span>
                    <ArrowRightIcon size={14} color="currentColor" />
                    <span className="sig-lp-chip">Dinas PUPR</span>
                  </div>
                  <div className="sig-lp-conf">
                    <span>Tingkat keyakinan</span>
                    <strong>94,2%</strong>
                  </div>
                  <div className="sig-lp-bar">
                    <span style={{ width: '94%' }} />
                  </div>
                </div>
              </article>

              <article className="sig-lp-card sig-lp-card--wide">
                <div className="sig-lp-card__text">
                  <h3>SLA sesuai regulasi Perwali</h3>
                  <p>
                    Batas waktu respon dan penyelesaian dihitung resmi berdasarkan regulasi daerah di zona Asia/Jakarta,
                    dengan hari libur dikecualikan.
                  </p>
                </div>
                <div className="sig-lp-viz sig-lp-viz--sla" aria-hidden="true">
                  <div className="sig-lp-sla-row is-done">
                    <div>
                      <span>Verifikasi aduan</span>
                      <strong>3 hari kerja</strong>
                    </div>
                    <div className="sig-lp-bar">
                      <span style={{ width: '100%' }} />
                    </div>
                    <small>
                      <CheckGlyph size={12} /> Selesai tepat waktu
                    </small>
                  </div>
                  <div className="sig-lp-sla-row">
                    <div>
                      <span>Respon OPD</span>
                      <strong>14 hari kerja</strong>
                    </div>
                    <div className="sig-lp-bar">
                      <span style={{ width: '93%' }} />
                    </div>
                    <small>13 hari kerja tersisa</small>
                  </div>
                </div>
              </article>
            </div>
          </section>

          {/* Alur */}
          <section id="alur" className="sig-lp-section">
            <div className="sig-lp-head">
              <span className="sig-lp-kicker">Alur penanganan</span>
              <h2>Dari foto laporan hingga tuntas substantif</h2>
            </div>

            <ol className="sig-lp-steps">
              {WORKFLOW_STEPS.map((item, i) => (
                <li key={item.step} className={i === WORKFLOW_STEPS.length - 1 ? 'is-last' : ''}>
                  <span className="sig-lp-steps__node">{item.step}</span>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </li>
              ))}
            </ol>
          </section>

          {/* Regulasi */}
          <section id="regulasi" className="sig-lp-section">
            <div className="sig-lp-head">
              <span className="sig-lp-kicker">Dasar hukum</span>
              <h2>Tenggat yang dihitung dari peraturan, bukan perkiraan</h2>
            </div>

            <div className="sig-lp-reg">
              {REGULATIONS.map((reg) => (
                <article key={reg.badge} className="sig-lp-reg__card">
                  <header>
                    <span className="sig-lp-chip">{reg.badge}</span>
                    <h3>{reg.title}</h3>
                    <p>{reg.law}</p>
                  </header>
                  <dl>
                    {reg.rows.map(([label, pasal, value]) => (
                      <div key={label}>
                        <dt>
                          {label}
                          <small>{pasal}</small>
                        </dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          </section>

          {showAuthCtas && (
            <section className="sig-lp-band-wrap">
              <div className="sig-lp-band">
                <h2>Siap melapor dan mengawal kotamu?</h2>
                <p>Masuk atau daftar sebagai warga untuk mulai mengirim aduan dengan bukti foto.</p>
                <div className="sig-lp-cta-row sig-lp-cta-row--center">
                  <a className="sig-button sig-button--lg sig-lp-btn-light" href={api.loginUrl()}>
                    Masuk sekarang
                  </a>
                  <a className="sig-button sig-button--lg sig-lp-btn-ghost" href={api.registerUrl()}>
                    Daftar warga baru
                  </a>
                </div>
              </div>
            </section>
          )}
        </main>

        <footer className="sig-lp-footer">
          <div className="sig-lp-footer__brand">
            <SigmataLogo size={24} />
            <span>SIGMATA-LAKSA</span>
          </div>
          <p>Layanan aspirasi &amp; aduan publik. Perwali Tangerang dan Yogyakarta.</p>
        </footer>
      </div>
    </div>
  );
}