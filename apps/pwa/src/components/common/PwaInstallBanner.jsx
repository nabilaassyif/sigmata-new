import { useState, useEffect } from 'react';
import { SigmataLogo, CloseIcon } from '../icons/Icons';

export function PwaInstallBanner() {
  const [isVisible, setIsVisible] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [isPhoneViewport, setIsPhoneViewport] = useState(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(max-width: 640px)').matches;
    }
    return false;
  });
  const [isIOS] = useState(() => {
    if (typeof window !== 'undefined' && window.navigator) {
      return /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
    }
    return false;
  });
  const [activePlatform, setActivePlatform] = useState(() => {
    if (typeof window !== 'undefined' && window.navigator) {
      return /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase()) ? 'ios' : 'android';
    }
    return 'ios';
  });

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia('(max-width: 640px)');
    const handleMediaChange = (e) => {
      setIsPhoneViewport(e.matches);
      if (!e.matches) {
        setIsVisible(false);
        setShowGuideModal(false);
      }
    };
    mql.addEventListener('change', handleMediaChange);
    return () => mql.removeEventListener('change', handleMediaChange);
  }, []);

  useEffect(() => {
    if (!isPhoneViewport) {
      return undefined;
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    if (isStandalone) {
      return undefined;
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    const handleScroll = () => {
      const isDismissed = sessionStorage.getItem('sig_pwa_dismissed');
      if (isDismissed) return;

      if (window.scrollY > 40) {
        setIsVisible(true);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isPhoneViewport]);

  const handleDismiss = () => {
    setIsVisible(false);
    sessionStorage.setItem('sig_pwa_dismissed', 'true');
  };

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsVisible(false);
        sessionStorage.setItem('sig_pwa_dismissed', 'true');
      }
      setDeferredPrompt(null);
    } else {
      setShowGuideModal(true);
    }
  };

  if (!isPhoneViewport || !isVisible) {
    return null;
  }

  return (
    <>
      {/* Floating Banner hanya tampil saat modal panduan TIDAK dibuka (mencegah tabrakan tampilan) */}
      {!showGuideModal && (
        <div className="sig-pwa-banner-wrap" role="region" aria-label="Install Aplikasi Sigmata">
          <div className="sig-pwa-banner">
            <div className="sig-pwa-banner__header">
              <div className="sig-pwa-banner__icon-glow">
                <SigmataLogo size={36} />
              </div>

              <div className="sig-pwa-banner__title-wrap">
                <div className="sig-pwa-banner__title-row">
                  <span className="sig-pwa-banner__title">Install Aplikasi</span>
                  <span className="sig-pwa-banner__badge">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2l2.4 7.2h7.6l-6 4.8 2.4 7.2-6.4-4.8-6.4 4.8 2.4-7.2-6-4.8h7.6z" />
                    </svg>
                    PWA
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="sig-pwa-banner__close"
                onClick={handleDismiss}
                aria-label="Tutup banner install"
              >
                <CloseIcon size={16} color="#057676" />
              </button>
            </div>

            <p className="sig-pwa-banner__desc">
              Pasang di homescreen untuk akses cepat tanpa browser bar & mendukung mode offline.
            </p>

            <div className="sig-pwa-banner__actions">
              <button
                type="button"
                className="sig-pwa-banner__btn-install"
                onClick={handleInstallClick}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>{isIOS ? 'Cara Pasang di iPhone' : 'Cara Pasang di Ponsel'}</span>
              </button>

              <button
                type="button"
                className="sig-pwa-banner__btn-later"
                onClick={handleDismiss}
              >
                Nanti Saja
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Panduan Pasang PWA di iPhone & Android */}
      {showGuideModal && (
        <div className="sig-modal-backdrop sig-pwa-modal-backdrop" onClick={() => setShowGuideModal(false)}>
          <div className="sig-modal sig-pwa-guide-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 className="sig-modal__title" style={{ margin: 0 }}>
                Cara Pasang Aplikasi
              </h3>
              <button
                type="button"
                className="sig-pwa-banner__close"
                onClick={() => setShowGuideModal(false)}
                aria-label="Tutup"
              >
                <CloseIcon size={16} color="#057676" />
              </button>
            </div>

            {/* Platform Selector Tabs */}
            <div className="sig-pwa-platform-tabs">
              <button
                type="button"
                className={`sig-pwa-platform-tab ${activePlatform === 'ios' ? 'is-active' : ''}`}
                onClick={() => setActivePlatform('ios')}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.62-.75 1.04-1.8 0.92-2.85-.9.04-2 .6-2.65 1.35-.58.66-1.08 1.73-.95 2.76.99.08 2.05-.51 2.68-1.26z" />
                </svg>
                <span>iPhone (Safari)</span>
              </button>
              <button
                type="button"
                className={`sig-pwa-platform-tab ${activePlatform === 'android' ? 'is-active' : ''}`}
                onClick={() => setActivePlatform('android')}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.551 0 .9993.4482.9993.9993.0001.5511-.4483.9997-.9993.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993 0 .5511-.4482.9997-.9993.9997m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5902 8.4116 13.8533 8.1 12 8.1s-3.5902.3116-5.1367.8497L4.841 5.4467a.4161.4161 0 00-.5677-.1521.4157.4157 0 00-.152 5676l1.9972 3.4592C2.6889 11.1867.3432 14.6589 0 18.761h24c-.3432-4.1021-2.6889-7.5743-6.1185-9.4396" />
                </svg>
                <span>Android (Chrome)</span>
              </button>
            </div>

            <p style={{ fontSize: '13px', color: '#526b6b', textAlign: 'center', margin: '14px 0 16px', lineHeight: 1.5 }}>
              {activePlatform === 'ios'
                ? 'Ikuti langkah mudah ini untuk menambahkan Sigmata ke layar utama ponsel iPhone Anda:'
                : 'Ikuti langkah mudah ini untuk menambahkan Sigmata ke layar utama ponsel Android Anda:'}
            </p>

            {activePlatform === 'ios' ? (
              <div className="sig-pwa-guide-steps">
                <div className="sig-pwa-guide-step">
                  <span className="sig-pwa-guide-step__num">1</span>
                  <p>
                    Ketuk tombol <strong>Bagikan (Share)</strong> ikon kotak berpanah ke atas di bilah bawah Safari.
                  </p>
                </div>

                <div className="sig-pwa-guide-step">
                  <span className="sig-pwa-guide-step__num">2</span>
                  <p>
                    Gulir ke bawah dan pilih <strong>"Tambah ke Layar Utama" (Add to Home Screen)</strong>.
                  </p>
                </div>

                <div className="sig-pwa-guide-step">
                  <span className="sig-pwa-guide-step__num">3</span>
                  <p>
                    Ketuk tombol <strong>"Tambah"</strong> di pojok kanan atas. Ikon Sigmata akan muncul di layar ponsel Anda!
                  </p>
                </div>
              </div>
            ) : (
              <div className="sig-pwa-guide-steps">
                <div className="sig-pwa-guide-step">
                  <span className="sig-pwa-guide-step__num">1</span>
                  <p>
                    Ketuk ikon <strong>Titik Tiga (⋮)</strong> di sudut kanan atas peramban Google Chrome.
                  </p>
                </div>

                <div className="sig-pwa-guide-step">
                  <span className="sig-pwa-guide-step__num">2</span>
                  <p>
                    Gulir ke bawah dan pilih <strong>"Tambahkan ke Layar Utama" (Add to Home screen)</strong> atau <strong>"Install Aplikasi"</strong>.
                  </p>
                </div>

                <div className="sig-pwa-guide-step">
                  <span className="sig-pwa-guide-step__num">3</span>
                  <p>
                    Ketuk <strong>"Tambah" / "Install"</strong> untuk mengonfirmasi. Ikon Sigmata akan langsung muncul di beranda ponsel Anda!
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              className="sig-button sig-button--primary sig-button--full"
              style={{ marginTop: '20px' }}
              onClick={() => {
                setShowGuideModal(false);
                setIsVisible(false);
                sessionStorage.setItem('sig_pwa_dismissed', 'true');
              }}
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
