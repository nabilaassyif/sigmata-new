import { useState } from 'react';
import { Navbar } from '../components/common/Navbar';
import { Button } from '../components/common/Button';
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  ChevronDownIcon,
} from '../components/icons/Icons';

const LEGAL_ARTICLES = [
  {
    id: 'pasal-361',
    badge: 'Pasal 361',
    title: 'Pelaporan Palsu',
    lead: 'Melaporkan suatu kejahatan padahal tahu bahwa kejadian itu tidak ada.',
    quote:
      '“Ketentuan ini merupakan Tindak Pidana yang dikenal sebagai pelaporan atau pengaduan palsu. Yang dilaporkan atau diadukan adalah terjadinya Tindak Pidana, bukan perbuatan yang tidak merupakan tindak pidana.”',
    note: 'Berlaku jika yang dilaporkan adalah tindak pidana. Laporan kerusakan fasilitas umum biasanya tidak termasuk.',
    officialUrl: 'https://peraturan.bpk.go.id/Details/234935/uu-no-1-tahun-2023',
  },
  {
    id: 'pasal-437',
    badge: 'Pasal 437',
    title: 'Pengaduan Fitnah',
    lead: 'Mengajukan pengaduan atau pemberitahuan palsu secara tertulis kepada pejabat yang berwenang tentang orang lain.',
    quote:
      '“Setiap Orang yang mengajukan pengaduan atau pemberitahuan palsu secara tertulis atau meminta orang lain menuliskan pengaduan atau pemberitahuan palsu kepada Pejabat yang berwenang tentang orang lain sehingga kehormatan atau nama baik orang tersebut diserang, dipidana karena melakukan pengaduan fitnah.”',
    note: 'Merupakan delik aduan dengan ancaman pidana penjara paling lama 3 tahun 6 bulan atau pidana denda paling banyak kategori IV.',
    officialUrl: 'https://peraturan.bpk.go.id/Details/234935/uu-no-1-tahun-2023',
  },
  {
    id: 'pasal-438',
    badge: 'Pasal 438',
    title: 'Persangkaan Palsu',
    lead: 'Dengan suatu perbuatan menimbulkan persangkaan palsu terhadap orang lain bahwa ia melakukan suatu tindak pidana.',
    quote:
      '“Setiap Orang yang dengan suatu perbuatan menimbulkan persangkaan palsu terhadap orang lain bahwa orang tersebut melakukan suatu Tindak Pidana, dipidana karena menimbulkan persangkaan palsu.”',
    note: 'Termasuk tindakan merekayasa bukti atau mengarahkan tuduhan palsu agar pihak lain disangka melakukan tindak pidana.',
    officialUrl: 'https://peraturan.bpk.go.id/Details/234935/uu-no-1-tahun-2023',
  },
];

export function AturanHukumPage({ onBack, onUnderstand }) {
  const [openArticleId, setOpenArticleId] = useState('pasal-361');
  const [showHelpModal, setShowHelpModal] = useState(false);

  const toggleArticle = (id) => {
    setOpenArticleId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="sig-page sig-rules-page">
      <Navbar
        type="form"
        title="Aturan dan Hukum"
        onCloseClick={onBack}
        onHelpClick={() => setShowHelpModal(true)}
      />

      <main className="sig-rules-content">
        <section className="sig-rules-intro">
          <h2 className="sig-rules-heading">Aturan tentang Laporan Palsu</h2>
          <p className="sig-rules-body">
            Di SIGMATA, laporan yang diduga sengaja dipalsukan akan diperiksa operator dan bisa ditolak. Ini tidak
            otomatis menjadi proses hukum. Namun, laporan yang jujur membantu petugas bekerja lebih cepat dan tepat.
            Pahami hukum dan ketentuan yang berlaku.
          </p>
        </section>

        <section className="sig-rules-section">
          <h3 className="sig-rules-subheading">Bagaimana jika laporan yang Anda berikan tidak sesuai?</h3>

          <div className="sig-rules-callout sig-rules-callout--safe">
            <div className="sig-rules-callout__header">
              <span className="sig-rules-callout__icon">
                <CheckCircleIcon size={18} />
              </span>
              <strong className="sig-rules-callout__title">Tidak menjadi masalah</strong>
            </div>
            <p className="sig-rules-callout__desc">
              Apabila Anda secara tidak sengaja salah melampirkan lokasi, kategori, atau kondisi yang sudah berubah,
              selama laporan dibuat dengan jujur.
            </p>
          </div>

          <div className="sig-rules-callout sig-rules-callout--warn">
            <div className="sig-rules-callout__header">
              <span className="sig-rules-callout__icon">
                <AlertTriangleIcon size={18} />
              </span>
              <strong className="sig-rules-callout__title">Dapat berkonsekuensi hukum</strong>
            </div>
            <p className="sig-rules-callout__desc">
              Jika Anda secara sengaja melaporkan hal yang diketahui tidak benar, menuduh orang tertentu tanpa dasar,
              atau merekayasa foto dan bukti.
            </p>
          </div>
        </section>

        <section className="sig-rules-section">
          <h3 className="sig-rules-subheading">Hukum dan Ketentuan Terkait</h3>
          <p className="sig-rules-law-subtitle">Undang-Undang No.1 Tahun 2023</p>

          <div className="sig-rules-accordion" role="list">
            {LEGAL_ARTICLES.map((item) => {
              const isOpen = openArticleId === item.id;
              return (
                <div key={item.id} className={`sig-rules-acc-item ${isOpen ? 'is-open' : ''}`} role="listitem">
                  <button
                    type="button"
                    className="sig-rules-acc-trigger"
                    aria-expanded={isOpen}
                    onClick={() => toggleArticle(item.id)}
                  >
                    <span className="sig-rules-acc-label">
                      <span className="sig-rules-pasal-badge">{item.badge}</span>
                      <span className="sig-rules-pasal-title">{item.title}</span>
                    </span>
                    <span className={`sig-rules-acc-chevron ${isOpen ? 'is-open' : ''}`}>
                      <ChevronDownIcon size={18} color="currentColor" />
                    </span>
                  </button>

                  {isOpen && (
                    <div className="sig-rules-acc-body">
                      <p className="sig-rules-acc-lead">{item.lead}</p>
                      <blockquote className="sig-rules-quote">{item.quote}</blockquote>
                      <p className="sig-rules-acc-note">{item.note}</p>
                      <a
                        href={item.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="sig-rules-official-link"
                      >
                        <span>Baca aturan resmi</span>
                        <ArrowUpRightIcon size={13} />
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <div className="sig-rules-sticky-cta">
        <Button
          variant="primary"
          size="md"
          onClick={onUnderstand || onBack}
          className="sig-rules-cta-btn"
        >
          Saya mengerti
        </Button>
      </div>

      {showHelpModal && (
        <div className="sig-modal-backdrop" onClick={() => setShowHelpModal(false)}>
          <div className="sig-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="sig-modal__title">Tentang Verifikasi Kejujuran Laporan</h3>
            <p className="sig-modal__body">
              Operator SIGMATA meninjau kejelasan informasi dan dokumentasi foto sebelum meneruskan laporan ke OPD
              terkait. Apabila ada kekeliruan data yang tidak disengaja, petugas dapat meminta klarifikasi melalui fitur
              Permintaan Informasi (RFI).
            </p>
            <Button variant="primary" size="md" fullWidth onClick={() => setShowHelpModal(false)}>
              Tutup
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
