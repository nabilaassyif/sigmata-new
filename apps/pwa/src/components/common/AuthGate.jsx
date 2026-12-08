
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import {
  ArrowRightIcon,
  ClockHistoryIcon,
  LocationPinIconSolid,
  SigmataLogo,
  UpvoteIcon,
} from '../icons/Icons';
import { ThemeToggleButton } from './ThemeToggleButton';

const FACTS = [
  { value: '2 Daerah', label: 'Perwali Tangerang & Yogyakarta' },
  { value: 'Radius 5 km', label: 'Validasi warga sekitar lokasi' },
  { value: '4 Langkah', label: 'Dari lapor sampai tuntas' },
];

const FEATURES = [
  {
    image: '/visualcard1.png',
    alt: 'Pratinjau beranda laporan warga sekitar di SIGMATA',
    title: 'Cek kondisi sekitar melalui Beranda',
    desc: 'Lihat permasalahan yang terjadi pada orang-orang di sekitarmu.',
  },
  {
    image: '/visualcard2.png',
    alt: 'Pratinjau fitur dukungan dan upvote laporan warga',
    title: 'Ikut mengonfirmasi laporan dengan Upvote!',
    desc: 'Warga sekitar 5 km bisa mendukung dan memvalidasi laporan untuk menaikkan perhatian petugas.',
  },
  {
    image: '/visualcard3.png',
    alt: 'Pratinjau log riwayat status penanganan laporan',
    title: 'Pantau perubahan status laporan secara berkala',
    desc: 'Ikuti perjalanan laporanmu mulai dari diterima sampai dengan selesai.',
  },
  {
    image: '/visualcard4.png',
    alt: 'Pratinjau percakapan konfirmasi dengan operator',
    title: 'Komunikasi dengan operator bila diperlukan',
    desc: 'Beri konfirmasi dan lengkapi data tambahan yang diminta jika memang dibutuhkan.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '1',
    image: '/cuate1.png',
    alt: 'Ilustrasi pelapor menandai lokasi dan membuat laporan',
    title: 'Buat Laporan',
    desc: 'Tandai lokasi atau GPS, tulis deskripsi pengaduan, dan lampirkan dokumentasi untuk dikirim sebagai laporan publik atau privat.',
  },
  {
    step: '2',
    image: '/cuate2.png',
    alt: 'Ilustrasi operator memverifikasi kelengkapan laporan',
    title: 'Verifikasi Operator',
    desc: 'Laporan dicek kelengkapannya, lalu diteruskan ke dinas yang berwenang. Kalau belum jelas, petugas membantu meninjau.',
  },
  {
    step: '3',
    image: '/cuate3.png',
    alt: 'Ilustrasi penanganan dan pengerjaan oleh dinas terkait',
    title: 'Penanganan OPD',
    desc: 'Dinas menanggapi dan mengerjakan laporan sesuai target waktu yang berlaku.',
  },
  {
    step: '4',
    image: '/cuate4.png',
    alt: 'Ilustrasi penyelesaian laporan hingga tuntas',
    title: 'Laporan Tuntas',
    desc: 'Laporan tidak ditutup begitu saja hanya karena tenggat dinas terlewati. Setiap tahap tercatat, jadi kamu bisa melihat riwayatnya.',
  },
];

const REGULATIONS = [
  {
    badge: 'TNG-PERWALI-40-2025',
    title: 'Kota Tangerang',
    law: 'Perwali No. 40 Tahun 2025',
    rows: [
      ['Verifikasi aduan', 'Pasal 17 ayat 2', '3 hari kerja'],
      ['Respon OPD non-pengawasan', 'Pasal 21 ayat 3', '14 hari kerja'],
      ['Tanggapan tindak lanjut pelapor', 'Pasal 21 ayat 6-7', '10 hari kerja'],
      ['Aduan pengawasan APIP', 'Pasal 22 ayat 3', '60 hari kerja'],
    ],
  },
  {
    badge: 'JOG-PERWALI-79-2023',
    title: 'Kota Yogyakarta',
    law: 'Perwali No. 79 Tahun 2023',
    rows: [
      ['Respon awal pengaduan', 'Pasal 6 ayat 2', '24 jam'],
      ['Verifikasi & SP4N-LAPOR', 'Pasal 7 & Pasal 15', '3 hari kalender'],
      ['Koordinasi lintas OPD', 'Pasal 19 ayat 1', '144 jam'],
      ['Penyelesaian berjenjang', 'Pasal 20', '2 / 6 / 14 s.d. 60 hari kalender'],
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
    <svg
      className={className}
      viewBox="0 0 240 130"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="240" height="130" fill="#cfe5e5" />
      <rect y="0" width="240" height="48" fill="#e3f1f1" />
      <polygon points="96,48 144,48 238,130 2,130" fill="#587070" />
      <path
        d="M120 52v8M120 68v12M120 88v16M120 112v18"
        stroke="#e8f3f3"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <ellipse cx="150" cy="104" rx="26" ry="9" fill="#2c3f3f" />
      <ellipse cx="150" cy="102" rx="20" ry="6" fill="#1d2b2b" />
    </svg>
  );
}

export function AuthGate({ children }) {
  const [state, setState] = useState('loading');
  const [selectedCity, setSelectedCity] = useState('Kota Tangerang');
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
                  <a
                    className="sig-button sig-button--secondary sig-button--sm sig-lp-nav__secondary"
                    href={api.registerUrl()}
                  >
                    Daftar
                  </a>
                  <a
                    className="sig-button sig-button--primary sig-button--sm"
                    href={api.loginUrl()}
                  >
                    Masuk
                  </a>
                </>
              )}
            </div>
          </div>
        </header>

        <main id="top">
          {/* HERO SECTION - TETAP MENGGUNAKAN DESAIN LAMA */}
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
                Platform pelaporan warga berbasis bukti foto wajib, validasi tetangga radius 5 km,
                perutean AI otomatis, serta penghitungan tenggat resmi sesuai Peraturan Wali Kota.
              </p>

              {state === 'error' && (
                <div className="sig-lp-error">
                  <p className="sig-auth-error">
                    Tidak dapat terhubung ke layanan. Silakan coba beberapa saat lagi.
                  </p>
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
                        <a
                          className="sig-button sig-button--secondary sig-button--lg"
                          href={api.loginUrl()}
                        >
                          Masuk ke akun
                        </a>
                        <a
                          className="sig-button sig-button--secondary sig-button--lg"
                          href={api.registerUrl()}
                        >
                          Daftar warga baru
                        </a>
                      </>
                    )}
                  </div>
                </div>
              )}

              {state === 'signedOut' && showAuthCtas && (
                <div className="sig-lp-cta-row">
                  <a
                    className="sig-button sig-button--primary sig-button--lg"
                    href={api.loginUrl()}
                  >
                    <span>Masuk ke akun warga</span>
                    <ArrowRightIcon size={17} color="#ffffff" />
                  </a>
                  <a
                    className="sig-button sig-button--secondary sig-button--lg"
                    href={api.registerUrl()}
                  >
                    Daftar warga baru
                  </a>
                </div>
              )}
            </div>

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
                <small>
                  Dinas PUPR. Perwali Kota Tangerang No. 40/2025, Ps. 21 ayat 3.
                </small>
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

          <section id="fitur" className="sig-lp-section">
            <div className="sig-lp-head">
              <span className="sig-lp-kicker">Mengapa SIGMATA?</span>
              <h2>
                Laporanmu tidak berhenti sampai di <span>terkirim</span>
              </h2>
              <p>
                Dukungan warga membantu menentukan prioritas, sementara tenggat penanganan tetap
                berjalan untuk setiap laporan.
              </p>
            </div>

            <div className="sig-lp-features">
              {FEATURES.map((item) => (
                <article className="sig-lp-feature-card" key={item.title}>
                  <div className="sig-lp-viz sig-lp-viz--media">
                    <img
                      className="sig-lp-viz__img"
                      src={item.image}
                      alt={item.alt}
                      loading="lazy"
                    />
                  </div>
                  <div className="sig-lp-card__text">
                    <h3>{item.title}</h3>
                    <p>{item.desc}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* ALUR SIGMATA */}
          <section id="alur" className="sig-lp-section sig-lp-workflow">
            <div className="sig-lp-head">
              <span className="sig-lp-kicker">Bagaimana cara kerja SIGMATA?</span>
              <h2>
                Empat langkah dari <br />
                <span>Lapor</span> sampai <span>Beres</span>
              </h2>
            </div>

            <div className="sig-lp-workflow-grid">
              {WORKFLOW_STEPS.map((item) => (
                <article className="sig-lp-workflow-card" key={item.step}>
                  <span className="sig-lp-workflow-number">{item.step}</span>

                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>

                  <div className={`sig-lp-workflow-visual visual-${item.step}`}>
                    <img
                      className="sig-lp-workflow-img"
                      src={item.image}
                      alt={item.alt}
                      loading="lazy"
                    />
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* REGULASI */}
          <section id="regulasi" className="sig-lp-section sig-lp-regulation">
            <div className="sig-lp-head">
              <span className="sig-lp-kicker">Dasar hukum</span>
              <h2>
                Berapa lama laporanmu <span>diproses?</span>
              </h2>
            </div>

            <div className="sig-lp-city-tabs" role="tablist" aria-label="Pilih kota">
              {REGULATIONS.map((reg) => (
                <button
                  key={reg.badge}
                  id={`tab-${reg.badge}`}
                  type="button"
                  role="tab"
                  aria-selected={selectedCity === reg.title}
                  className={selectedCity === reg.title ? 'is-active' : ''}
                  onClick={() => setSelectedCity(reg.title)}
                >
                  {reg.title}
                </button>
              ))}
            </div>

            {REGULATIONS.filter((reg) => reg.title === selectedCity).map((reg) => (
              <div
                className="sig-lp-timeline"
                key={reg.badge}
                role="tabpanel"
                aria-labelledby={`tab-${reg.badge}`}
              >
                {reg.rows.map(([label, pasal, value], index) => (
                  <article className="sig-lp-timeline-item" key={label}>
                    <div className="sig-lp-timeline-track">
                      <span className="sig-lp-timeline-node">
                        {index < 3 ? <CheckGlyph size={13} /> : null}
                      </span>
                    </div>

                    <div className="sig-lp-timeline-content">
                      <span className="sig-lp-timeline-badge">{value}</span>
                      <h3>{label}</h3>
                      <p>{pasal}</p>
                    </div>
                  </article>
                ))}
              </div>
            ))}

            <p className="sig-lp-regulation-law">
              {REGULATIONS.find((reg) => reg.title === selectedCity)?.law}
            </p>
          </section>

          {/* CTA */}
          {showAuthCtas && (
            <section className="sig-lp-band-wrap">
              <div className="sig-lp-band">
                <h2>Siap melapor? Yuk, mulai dari sini!</h2>
                <p>
                  Masuk atau daftar sebagai pelapor untuk mulai mengirim aduan dengan bukti foto.
                </p>
                <div className="sig-lp-cta-row sig-lp-cta-row--center">
                  <a
                    className="sig-button sig-button--lg sig-lp-btn-light"
                    href={api.loginUrl()}
                  >
                    Masuk sekarang
                    <ArrowRightIcon size={16} color="currentColor" />
                  </a>
                  <a
                    className="sig-button sig-button--lg sig-lp-btn-ghost"
                    href={api.registerUrl()}
                  >
                    Daftarkan Akun
                  </a>
                </div>
              </div>
            </section>
          )}
        </main>

        {/* FOOTER */}
        <footer className="sig-lp-footer">
          <div className="sig-lp-footer__brand">
            <SigmataLogo size={24} />
            <span>SIGMATA-LAKSA</span>
          </div>
          <p>
            Layanan aspirasi &amp; aduan publik. Perwali Tangerang dan Yogyakarta.
          </p>
        </footer>
      </div>
    </div>
  );
}
