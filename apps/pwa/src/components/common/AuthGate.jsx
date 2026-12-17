import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { INTERNAL_PORTAL_URL } from '../../api/config';
import {
  ArrowRightIcon,
  LocationPinIconSolid,
  SigmataLogo,
} from '../icons/Icons';
import { AnimatedCivicCity } from './AnimatedCivicCity';
import { ThemeToggleButton } from './ThemeToggleButton';



const FEATURES = [
  {
    image: '/visualcard1.webp',
    alt: 'Pratinjau beranda laporan warga sekitar di SIGMATA',
    title: 'Lihat kondisi sekitarmu',
    desc: 'Pantau laporan warga di sekitar lokasimu.',
  },
  {
    image: '/visualcard2.webp',
    alt: 'Pratinjau fitur dukungan dan upvote laporan warga',
    title: 'Dukung dengan Upvote',
    desc: 'Warga dalam radius 5 km membantu menaikkan prioritas laporan.',
  },
  {
    image: '/visualcard3.webp',
    alt: 'Pratinjau log riwayat status penanganan laporan',
    title: 'Pantau status laporan',
    desc: 'Ikuti progres dari diterima sampai selesai.',
  },
  {
    image: '/visualcard4.webp',
    alt: 'Pratinjau percakapan konfirmasi dengan operator',
    title: 'Terhubung dengan operator',
    desc: 'Lengkapi data tambahan jika diminta.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '1',
    image: '/cuate1.webp',
    alt: 'Ilustrasi pelapor menandai lokasi dan membuat laporan',
    title: 'Buat Laporan',
    desc: 'Tandai lokasi, tulis aduan, dan lampirkan foto.',
  },
  {
    step: '2',
    image: '/cuate2.webp',
    alt: 'Ilustrasi operator memverifikasi kelengkapan laporan',
    title: 'Verifikasi',
    desc: 'Operator memeriksa laporan dan meneruskannya ke dinas terkait.',
  },
  {
    step: '3',
    image: '/cuate3.webp',
    alt: 'Ilustrasi penanganan dan pengerjaan oleh dinas terkait',
    title: 'Penanganan',
    desc: 'Dinas menindaklanjuti sesuai batas waktu yang berlaku.',
  },
  {
    step: '4',
    image: '/cuate4.webp',
    alt: 'Ilustrasi penyelesaian laporan hingga tuntas',
    title: 'Tuntas',
    desc: 'Setiap tahap tercatat, jadi riwayatnya bisa kamu lihat.',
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
      ['Verifikasi & SP4N-LAPOR', 'Pasal 7 & 15', '3 hari kalender'],
      ['Koordinasi lintas OPD', 'Pasal 19 ayat 1', '144 jam'],
      ['Penyelesaian Berjenjang', 'Pasal 20', '2 s.d. 60 hari kalender'],
    ],
  },
];

const COMMAND_PROMPTS = [
  'Jalan berlubang di depan rumah saya...',
  'Trotoar rusak membahayakan pejalan kaki...',
  'Lampu jalan mati di lingkungan saya...',
  'Saluran drainase tersumbat...',
];

const DEMO_CITIES = ['Kota Tangerang', 'Kota Yogyakarta'];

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

const ChevronDownGlyph = (props) => (
  <Glyph {...props}>
    <path d="M6 9l6 6 6-6" />
  </Glyph>
);

const ShieldCheckGlyph = (props) => (
  <Glyph {...props}>
    <path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z" />
    <path d="M9.5 12.2l1.8 1.8 3.5-3.8" />
  </Glyph>
);

function StarSparkleSvg() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 1 Q12 12 23 12 Q12 12 12 23 Q12 12 1 12 Q12 12 12 1 Z" />
    </svg>
  );
}

function AnimatedReportCommandBar({ startReportUrl }) {
  const [promptIndex, setPromptIndex] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [phase, setPhase] = useState('typing'); // 'typing' | 'pausing' | 'deleting'
  const [cityIndex, setCityIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq?.addEventListener) return undefined;
    const onChange = (e) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return undefined;

    const activeText = COMMAND_PROMPTS[promptIndex];
    let timerId = 0;

    if (phase === 'typing') {
      if (charCount < activeText.length) {
        timerId = window.setTimeout(() => setCharCount((c) => c + 1), 46);
      } else {
        timerId = window.setTimeout(() => setPhase('pausing'), 1900);
      }
    } else if (phase === 'pausing') {
      timerId = window.setTimeout(() => setPhase('deleting'), 200);
    } else if (phase === 'deleting') {
      if (charCount > 0) {
        timerId = window.setTimeout(() => setCharCount((c) => c - 1), 24);
      } else {
        timerId = window.setTimeout(() => {
          setPromptIndex((idx) => (idx + 1) % COMMAND_PROMPTS.length);
          setPhase('typing');
        }, 120);
      }
    }

    return () => window.clearTimeout(timerId);
  }, [charCount, phase, promptIndex, reducedMotion]);

  const displayedText = reducedMotion
    ? COMMAND_PROMPTS[0]
    : COMMAND_PROMPTS[promptIndex].slice(0, charCount);

  const activeCity = DEMO_CITIES[cityIndex];

  return (
    <div className="sig-cmd-bar" aria-label="Contoh alur cepat pembuatan laporan">
      <div className="sig-cmd-bar__prompt">
        <span className="sig-cmd-bar__text" aria-live="off">
          {displayedText}
          <span
            className={`sig-cmd-bar__cursor ${reducedMotion ? 'is-static' : ''}`}
            aria-hidden="true"
          />
        </span>
      </div>

      <div className="sig-cmd-bar__footer">
        <button
          type="button"
          className="sig-cmd-bar__loc"
          onClick={() => setCityIndex((i) => (i + 1) % DEMO_CITIES.length)}
          title="Ganti contoh kota layanan"
          aria-label={`Lokasi contoh: ${activeCity}. Klik untuk beralih kota`}
        >
          <LocationPinIconSolid size={14} color="currentColor" />
          <span>{activeCity}</span>
          <ChevronDownGlyph size={14} />
        </button>

        <div className="sig-cmd-bar__actions">
  

          <a className="sig-cmd-bar__submit" href={startReportUrl}>
            <span>Mulai melapor</span>
            <ArrowRightIcon size={15} color="currentColor" />
          </a>
        </div>
      </div>
    </div>
  );
}

function WorkflowHorizontal({ steps, head }) {
  const wrapRef = useRef(null);
  const stickyRef = useRef(null);
  const viewRef = useRef(null);
  const trackRef = useRef(null);
  const barRef = useRef(null);
  const [active, setActive] = useState(0);

useEffect(() => {
  const wrap = wrapRef.current;
  const sticky = stickyRef.current;
  const view = viewRef.current;
  const track = trackRef.current;
  const bar = barRef.current;
  if (!wrap || !sticky || !view || !track || !bar) return undefined;

  const motionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (motionMq?.matches) return undefined;

  const desktopMq = window.matchMedia('(min-width: 1024px)');

  let shift = 0;
  let dist = 1;
  let top = 84;
  let raf = 0;
  let last = -1;

  const resetDesktop = () => {
    wrap.style.height = '';
    track.style.transform = '';
    bar.style.transform = '';
  };

const measure = () => {
  if (desktopMq.matches) {
    resetDesktop();
    return;
  }

  sticky.style.setProperty('--hs-content-h', `${sticky.offsetHeight}px`);

  top = parseFloat(getComputedStyle(sticky).top) || 0;
  const cs = getComputedStyle(view);
  const inner =
    view.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  shift = Math.max(0, track.offsetWidth - inner);
  dist = Math.max(shift * 1.5, window.innerHeight * 0.8);
  wrap.style.height = `${sticky.offsetHeight + dist}px`;
};

  const update = () => {
    raf = 0;
    if (desktopMq.matches) return;
    const rect = wrap.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (top - rect.top) / dist));
    track.style.transform = `translate3d(${-p * shift}px, 0, 0)`;
    bar.style.transform = `scaleX(${p})`;
    const idx = Math.min(steps.length - 1, Math.round(p * (steps.length - 1)));
    if (idx !== last) {
      last = idx;
      setActive(idx);
    }
  };

  const onScroll = () => {
    if (!raf) raf = window.requestAnimationFrame(update);
  };
  const onResize = () => {
    measure();
    update();
  };

  measure();
  update();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(track);

  return () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    ro?.disconnect();
    if (raf) window.cancelAnimationFrame(raf);
    resetDesktop();
  };
}, [steps.length]);

  return (
    <div className="sig-lp-hscroll" ref={wrapRef}>
      <div className="sig-lp-hscroll__sticky" ref={stickyRef}>
        {head}
        <div className="sig-lp-hscroll__view" ref={viewRef}>
          <div className="sig-lp-hscroll__track" ref={trackRef}>
            {steps.map((item, idx) => (
              <article
                className={`sig-lp-workflow-card ${idx === active ? 'is-active' : ''}`}
                key={item.step}
              >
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
        </div>

        <div className="sig-lp-hscroll__progress" aria-hidden="true">
          <span className="sig-lp-hscroll__count">
            Langkah <b>{active + 1}</b> / {steps.length}
          </span>
          <span className="sig-lp-hscroll__bar">
            <i ref={barRef} />
          </span>
        </div>
      </div>
    </div>
  );
}

export function AuthGate({ children }) {
  const [state, setState] = useState('loading');
  const [selectedCity, setSelectedCity] = useState('Kota Tangerang');
  const landingRef = useRef(null);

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

    const root = landingRef.current;
    if (!root) return undefined;

    const targets = Array.from(root.querySelectorAll('[data-sig-reveal]'));
    if (!targets.length) return undefined;

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' },
    );

    for (const el of targets) {
      observer.observe(el);
    }

    return () => observer.disconnect();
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
    <div className="sig-lp" ref={landingRef}>
<header className="sig-lp-nav">
  <div className="sig-lp-nav__pill">
    <a href="#top" className="sig-lp-brand" aria-label="SIGMATA-LAKSA">
      <SigmataLogo size={30} />
      <span className="sig-lp-brand__text">
        <strong>SIGMATA</strong>
      </span>
    </a>

    <nav className="sig-lp-links" aria-label="Navigasi">
      <a href="#fitur">Fitur</a>
      <a href="#alur">Alur SLA</a>
      <a href="#regulasi">Regulasi</a>
    </nav>

    <div className="sig-lp-nav__actions">
      <ThemeToggleButton variant="icon" />
      <a
        className="sig-button sig-button--secondary sig-button--sm sig-lp-nav__register"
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
    </div>
  </div>
</header>

<main id="top">
  <section className="sig-lp-hero-wrap">
    <AnimatedCivicCity />

    <div className="sig-lp-hero">
      <div className="sig-lp-night-aura" aria-hidden="true">
        <span className="sig-lp-night-aura__moon" />
        <span className="sig-lp-night-aura__lamp" />
        <span className="sig-lp-night-aura__star is-s1"><StarSparkleSvg /></span>
        <span className="sig-lp-night-aura__star is-s2"><StarSparkleSvg /></span>
        <span className="sig-lp-night-aura__star is-s3"><StarSparkleSvg /></span>
        <span className="sig-lp-night-aura__star is-s4"><StarSparkleSvg /></span>
      </div>

      <div className="sig-lp-hero__copy">
        <span className="sig-lp-eyebrow">
          LAYANAN ADUAN PUBLIK
        </span>

        <h1 className="sig-lp-title">
          Ada masalah di sekitarmu?
          <br />
          <span>Laporkan. Pantau. Tuntaskan.</span>
        </h1>

        <p className="sig-lp-subtitle">
        Laporkan masalah fasilitas publik dan pantau penanganannya sampai selesai.
        </p>

        <AnimatedReportCommandBar
          startReportUrl={api.loginUrl()}
        />

        <div className="sig-lp-op-dock" role="region" aria-label="Akses Portal Petugas">
          <div className="sig-lp-op-dock__label">
            <ShieldCheckGlyph size={16} />
            <span>Petugas Pemerintah / OPD / Kasi?</span>
          </div>
          <a className="sig-lp-op-dock__btn" href={INTERNAL_PORTAL_URL}>
            <span>Portal Petugas</span>
            <ArrowRightIcon size={14} color="currentColor" />
          </a>
        </div>

  

        {state === 'error' && (
          <div className="sig-lp-error">
            <p className="sig-auth-error">
              Tidak dapat terhubung ke layanan.
              Silakan coba beberapa saat lagi.
            </p>
            <button
              type="button"
              className="sig-button sig-button--primary"
              onClick={() => window.location.reload()}
            >
              Coba lagi
            </button>
          </div>
        )}
      </div>
    </div>
  </section>

  <div className="sig-lp-below">
          <section id="fitur" className="sig-lp-section">
            <div className="sig-lp-head sig-lp-reveal" data-sig-reveal="">
              <span className="sig-lp-kicker">Mengapa SIGMATA?</span>
              <h2 className="reason">
                Laporanmu tidak berhenti sampai di <span>terkirim</span>
              </h2>
              <p className="reason-text">
                Dukungan warga membantu menentukan prioritas, sementara tenggat penanganan tetap
                berjalan untuk setiap laporan.
              </p>
            </div>

            <div className="sig-lp-features">
              {FEATURES.map((item, idx) => (
                <article
                  className="sig-lp-feature-card sig-lp-reveal"
                  data-sig-reveal=""
                  style={{ '--reveal-delay': `${idx * 75}ms` }}
                  key={item.title}
                >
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
            <WorkflowHorizontal
              steps={WORKFLOW_STEPS}
              head={
                <div className="sig-lp-head sig-lp-workflow-head">
                  <span className="sig-lp-kicker">Bagaimana cara kerja SIGMATA?</span>
                  <h2>
                    Empat langkah dari <br />
                    <span>Lapor</span> sampai <span>Beres</span>
                  </h2>
                </div>
              }
            />
          </section>
         

          {/* REGULASI */}
          <section id="regulasi" className="sig-lp-section sig-lp-regulation">
            <div className="sig-lp-head sig-lp-reveal" data-sig-reveal="">
              <span className="sig-lp-kicker">Dasar hukum</span>
              <h2>
                Berapa lama laporanmu <span>diproses?</span>
              </h2>
            </div>

            <div className="sig-lp-city-tabs sig-lp-reveal" data-sig-reveal="" role="tablist" aria-label="Pilih kota">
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

            <p className="sig-lp-regulation-law sig-lp-reveal" data-sig-reveal="">
              {REGULATIONS.find((reg) => reg.title === selectedCity)?.law}
            </p>
          </section>

          {/* CTA */}
          {showAuthCtas && (
            <section className="sig-lp-band-wrap">
              <div className="sig-lp-band sig-lp-reveal" data-sig-reveal="">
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
        </div>
      </main>

      {/* FOOTER */}
      <footer className="sig-lp-footer sig-lp-reveal" data-sig-reveal="">
        <div className="sig-lp-footer__brand">
          <SigmataLogo size={24} />
          <span>SIGMATA-LAKSA</span>
        </div>
        <p>
          Layanan aspirasi &amp; aduan publik. Perwali Tangerang dan Yogyakarta.
        </p>
      </footer>
    </div>
  );
}
