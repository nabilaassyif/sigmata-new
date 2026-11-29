export function DesktopWarning() {
<<<<<<< HEAD
  const [isMobileSize, setIsMobileSize] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth <= 640;
    }
    return false;
  });
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      setIsMobileSize(window.innerWidth <= 640);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (isMobileSize || isDismissed) return null;

  return (
    <div
      className="sig-desktop-warning"
      role="alert"
      aria-live="assertive"
    >
      <div className="sig-desktop-warning__content">
        <div className="sig-desktop-warning__visual">
          <img
            src="/public/mascot-sad.webp"
            alt="Maskot Sigmata"
            className="sig-desktop-warning__mascot"
          />
        </div>

        <div className="sig-desktop-warning__text">

          <h1 className="sig-desktop-warning__title">
            Aplikasi ini dioptimalkan
            <br />
            <span>Untuk Perangkat Mobile</span>
          </h1>

          <p className="sig-desktop-warning__desc">
            Buka halaman ini menggunakan smartphone atau gunakan simulasi perangkat mobile untuk pengalaman optimal.
          </p>

          <button
            type="button"
            className="sig-button sig-button--primary"
            style={{ marginTop: 20, padding: '10px 24px', borderRadius: 999 }}
            onClick={() => setIsDismissed(true)}
          >
            Lanjutkan ke Tampilan Mobile
          </button>
        </div>
      </div>
    </div>
  );
=======
  return null;
>>>>>>> origin/main
}
