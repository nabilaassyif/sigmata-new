import React, { useState, useMemo, useEffect } from 'react'
import {
  CheckCircle2,
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Filter,
  Download,
  FileBarChart2,
  X,
  ClipboardList,
} from 'lucide-react'
import { OPDS_LIST } from '../data/mockData'
import type { ComplaintReport } from '../data/mockData'
import { ReportDetailModal } from './ReportDetailModal'

interface LaporanViewProps {
  reports: ComplaintReport[]
  onAssignReport: (reportId: string, opdId: string, opdName: string) => void
  onOpenInfographicModal: () => void
  clusterFilter?: string | null
  onClearClusterFilter?: () => void
}

export const LaporanView: React.FC<LaporanViewProps> = ({
  reports,
  onAssignReport,
  onOpenInfographicModal,
  clusterFilter,
  onClearClusterFilter,
}) => {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedPeriod, setSelectedPeriod] = useState('DD/MM/YYYY')
  const [showFilterDropdown, setShowFilterDropdown] = useState(false)

  const [filterConfidence, setFilterConfidence] = useState<
    'all' | 'uncertain' | 'confident'
  >('all')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')

  const [sortField, setSortField] = useState<
    'jumlahLaporanSerupa' | 'no' | 'tanggal'
  >('jumlahLaporanSerupa')
  const [sortAsc, setSortAsc] = useState(false)

  // Pagination (default 6 agar muat 1 layar)
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage] = useState(6)

  // Row Assignment
  const [rowSelectedAgency, setRowSelectedAgency] = useState<
    Record<string, string>
  >({})
  const [assigningRowId, setAssigningRowId] = useState<string | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // Detail Modal
  const [activeInspectReport, setActiveInspectReport] =
    useState<ComplaintReport | null>(null)

  const handleRowAgencyChange = (reportId: string, agencyId: string) => {
    setRowSelectedAgency((prev) => ({ ...prev, [reportId]: agencyId }))
  }

  const handleRowAssign = (report: ComplaintReport) => {
    const selectedAgencyId =
      rowSelectedAgency[report.id] || report.assignedAgencyId

    if (!selectedAgencyId) {
      alert(
        'Silakan pilih Lembaga / OPD terlebih dahulu pada dropdown sebelum melakukan penugasan.'
      )
      return
    }

    const opd = OPDS_LIST.find((o) => o.id === selectedAgencyId)
    if (!opd) return

    setAssigningRowId(report.id)

    setTimeout(() => {
      onAssignReport(report.id, opd.id, opd.nama)
      setAssigningRowId(null)
      setToastMessage(
        `Disposisi Berhasil: Laporan ${report.id} ditugaskan ke ${opd.nama}. Notifikasi WhatsApp dikirimkan ke ${opd.whatsappNumber} & masuk ke Dashboard OPD.`
      )
      setTimeout(() => setToastMessage(null), 5000)
    }, 500)
  }

  const filteredReports = useMemo(() => {
    return reports
      .filter((r) => {
        const q = searchQuery.toLowerCase()

        const matchesQuery =
          !q ||
          r.isuHal.toLowerCase().includes(q) ||
          r.lokasi.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q) ||
          r.kategori.toLowerCase().includes(q)

        const matchesCluster = clusterFilter
          ? r.lokasi.toLowerCase().includes(clusterFilter.toLowerCase()) ||
            r.isuHal.toLowerCase().includes(clusterFilter.toLowerCase()) ||
            r.kecamatan.toLowerCase().includes(clusterFilter.toLowerCase())
          : true

        const matchesConfidence =
          filterConfidence === 'all'
            ? true
            : filterConfidence === 'uncertain'
              ? r.confidenceScore < 70
              : r.confidenceScore >= 70

        const matchesCategory =
          filterCategory === 'all' ? true : r.kategori === filterCategory

        const matchesStatus =
          filterStatus === 'all' ? true : r.status === filterStatus

        return (
          matchesQuery &&
          matchesCluster &&
          matchesConfidence &&
          matchesCategory &&
          matchesStatus
        )
      })
      .sort((a, b) => {
        if (sortField === 'jumlahLaporanSerupa') {
          return sortAsc
            ? a.jumlahLaporanSerupa - b.jumlahLaporanSerupa
            : b.jumlahLaporanSerupa - a.jumlahLaporanSerupa
        }
        if (sortField === 'no') {
          return sortAsc ? a.no - b.no : b.no - a.no
        }
        return 0
      })
  }, [
    reports,
    searchQuery,
    clusterFilter,
    filterConfidence,
    filterCategory,
    filterStatus,
    sortField,
    sortAsc,
  ])

  const totalPages = Math.max(
    1,
    Math.ceil(filteredReports.length / itemsPerPage)
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [
    searchQuery,
    filterConfidence,
    filterCategory,
    filterStatus,
    clusterFilter,
    itemsPerPage,
  ])

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const paginatedReports = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage
    return filteredReports.slice(startIndex, startIndex + itemsPerPage)
  }, [filteredReports, currentPage, itemsPerPage])

  const startItem =
    filteredReports.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1
  const endItem = Math.min(currentPage * itemsPerPage, filteredReports.length)

  const changePage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)))
  }

  const handleDownloadCsv = () => {
    const headers = [
      'No',
      'ID Laporan',
      'Tanggal',
      'Lokasi',
      'Isu / Hal',
      'Kategori',
      'Sifat',
      'Jumlah Laporan Serupa',
      'Status',
      'OPD Ditugaskan',
      'Keyakinan Model AI',
      'Notifikasi WhatsApp',
    ]

    const escapeCsv = (value: unknown) =>
      `"${String(value ?? '').replace(/"/g, '""')}"`

    const rows = filteredReports.map((r) =>
      [
        r.no,
        r.id,
        r.tanggal,
        r.lokasi,
        r.isuHal,
        r.kategori,
        r.isPublic ? 'Publik' : 'Pribadi',
        r.jumlahLaporanSerupa,
        r.status,
        r.assignedAgencyName || 'Belum Ditugaskan',
        `${r.confidenceScore}%`,
        r.whatsappNotificationStatus || 'Belum',
      ].map(escapeCsv)
    )

    const csvContent = [
      headers.map(escapeCsv).join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n')

    const blob = new Blob(['\uFEFF' + csvContent], {
      type: 'text/csv;charset=utf-8;',
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute(
      'download',
      `Laporan_Masuk_Sigmata_${new Date().toISOString().slice(0, 10)}.csv`
    )
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const getStatusStyle = (status: string) => {
    const value = status.toLowerCase()
    if (value.includes('ditugaskan'))
      return 'bg-blue-50 text-blue-700 border-blue-200'
    if (value.includes('selesai'))
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    if (value.includes('proses'))
      return 'bg-amber-50 text-amber-700 border-amber-200'
    return 'bg-neutral-100 text-neutral-600 border-neutral-200'
  }

  // Pagination: tampilkan maksimal 5 nomor halaman di sekitar halaman aktif
  const pageNumbers = useMemo(() => {
    const maxVisible = 5
    let start = Math.max(1, currentPage - Math.floor(maxVisible / 2))
    const end = Math.min(totalPages, start + maxVisible - 1)
    start = Math.max(1, end - maxVisible + 1)
    return Array.from({ length: end - start + 1 }, (_, i) => start + i)
  }, [currentPage, totalPages])

  return (
  <div className="flex flex-col h-[calc(100dvh-10rem)] gap-3 overflow-hidden">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-[100] max-w-sm bg-[#045959] text-white px-3.5 py-3 rounded-lg shadow-xl border border-teal-400/30 flex items-start gap-2.5 text-[11px]">
          <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0" />
          <div className="flex-1 space-y-0.5">
            <p className="font-semibold text-teal-200">
              Disposisi & Integrasi Sukses
            </p>
            <p className="leading-snug">{toastMessage}</p>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-teal-200 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Cluster Filter Notice */}
      {clusterFilter && (
        <div className="shrink-0 flex items-center justify-between gap-2 bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-lg text-xs text-teal-800">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
            <span>
              Filter Hotspot / Word Cloud:
              <strong className="ml-1">{clusterFilter}</strong>
            </span>
          </div>
          <button
            onClick={onClearClusterFilter}
            className="font-semibold text-teal-700 hover:text-teal-900"
          >
            Hapus Filter
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="shrink-0 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-neutral-900 leading-tight">
            Laporan Masuk
          </h1>
          <p className="text-[11px] text-neutral-500">
            Kelola, tinjau, dan distribusikan laporan masyarakat.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 transition-all shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>

          <button
            onClick={onOpenInfographicModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#087f80] hover:bg-[#066b6c] text-xs font-medium text-white transition-all shadow-sm"
          >
            <FileBarChart2 className="w-3.5 h-3.5" />
            Generate Infografis
          </button>
        </div>
      </div>

      {/* Search and Filter */}
      <div className="shrink-0 bg-white border border-neutral-200 rounded-lg px-3 py-2 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          {/* Search */}
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-400" />
            <input
              type="text"
              placeholder="Cari ID, isu, lokasi, atau kategori..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-neutral-50 border border-neutral-200 rounded-md pl-8 pr-3 py-1.5 text-xs text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition-all"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {/* Period */}
            <div className="flex items-center gap-1.5 bg-neutral-50 border border-neutral-200 rounded-md px-2.5 py-1.5">
              <span className="text-[11px] font-medium text-neutral-500">
                Periode
              </span>
              <input
                type="text"
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="bg-transparent w-20 text-[11px] text-neutral-800 focus:outline-none"
              />
            </div>

            {/* Filter Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowFilterDropdown(!showFilterDropdown)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-all ${
                  showFilterDropdown
                    ? 'bg-teal-50 border-teal-300 text-teal-700'
                    : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                Filter
                <ChevronDown className="w-3 h-3" />
              </button>

              {showFilterDropdown && (
                <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-lg shadow-xl border border-neutral-200 p-3 z-40 space-y-3">
                  <div className="flex justify-between items-center border-b border-neutral-100 pb-2">
                    <span className="font-semibold text-xs text-neutral-800">
                      Filter Laporan
                    </span>
                    <button
                      onClick={() => {
                        setFilterConfidence('all')
                        setFilterCategory('all')
                        setFilterStatus('all')
                        setSearchQuery('')
                        setSortAsc(false)
                      }}
                      className="text-[11px] font-medium text-teal-700 hover:underline"
                    >
                      Reset Filter
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                      Keyakinan Model AI
                    </label>
                    <select
                      value={filterConfidence}
                      onChange={(e) =>
                        setFilterConfidence(
                          e.target.value as 'all' | 'uncertain' | 'confident'
                        )
                      }
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-md px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-teal-500"
                    >
                      <option value="all">Semua Derajat Keyakinan</option>
                      <option value="uncertain">Ragu-ragu (&lt; 70%)</option>
                      <option value="confident">Yakin (≥ 70%)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                      Kategori
                    </label>
                    <select
                      value={filterCategory}
                      onChange={(e) => setFilterCategory(e.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-md px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-teal-500"
                    >
                      <option value="all">Semua Kategori</option>
                      {[...new Set(reports.map((r) => r.kategori))].map(
                        (category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                      Status Laporan
                    </label>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-md px-2.5 py-1.5 text-[11px] focus:outline-none focus:border-teal-500"
                    >
                      <option value="all">Semua Status</option>
                      {[...new Set(reports.map((r) => r.status))].map(
                        (status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <button
                    onClick={() => setShowFilterDropdown(false)}
                    className="w-full py-1.5 rounded-md bg-[#087f80] hover:bg-[#066b6c] text-white text-[11px] font-semibold transition-colors"
                  >
                    Terapkan Filter
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Table Information */}
      <div className="shrink-0 flex items-center gap-2">
        <ClipboardList className="w-3.5 h-3.5 text-teal-700" />
        <span className="text-xs font-semibold text-neutral-800">
          Daftar Laporan
        </span>
        <span className="bg-teal-50 text-teal-700 border border-teal-100 rounded-full px-2 py-0.5 text-[10px] font-semibold">
          {filteredReports.length} Laporan
        </span>
      </div>

      {/* Main Table Container (mengisi sisa tinggi layar) */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-lg border border-neutral-200 shadow-sm overflow-hidden">
        <div className="flex-1 min-h-0 overflow-hidden">
          <table className="w-full table-fixed text-left border-separate border-spacing-0">
            <thead>
              <tr className="bg-[#e8f3f3] text-neutral-700">
                <th className="w-[4%] bg-[#e8f3f3] px-2 py-2 text-center text-[11px] font-semibold border-b border-teal-100">
                  No
                </th>
                <th className="w-[16%] bg-[#e8f3f3] px-2 py-2 text-[11px] font-semibold border-b border-teal-100">
                  Tanggal & Lokasi
                </th>
                <th className="w-[24%] bg-[#e8f3f3] px-2 py-2 text-[11px] font-semibold border-b border-teal-100">
                  Isu / Hal & Kategori
                </th>
                <th className="w-[8%] bg-[#e8f3f3] px-2 py-2 text-[11px] font-semibold border-b border-teal-100">
                  Sifat
                </th>
                <th className="w-[10%] bg-[#e8f3f3] px-2 py-2 text-[11px] font-semibold border-b border-teal-100">
                  <button
                    onClick={() => {
                      setSortField('jumlahLaporanSerupa')
                      setSortAsc(!sortAsc)
                    }}
                    className="inline-flex items-center gap-1 hover:text-teal-700 transition-colors"
                  >
                    Jumlah
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="w-[12%] bg-[#e8f3f3] px-2 py-2 text-[11px] font-semibold border-b border-teal-100">
                  Status
                </th>
                <th className="w-[16%] bg-[#e8f3f3] px-2 py-2 text-[11px] font-semibold border-b border-teal-100">
                  Lembaga / Petugas
                </th>
                <th className="w-[10%] bg-[#e8f3f3] px-2 py-2 text-[11px] font-semibold border-b border-teal-100 text-center">
                  Aksi
                </th>
              </tr>
            </thead>

            <tbody>
              {paginatedReports.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center">
                    <div className="flex flex-col items-center gap-1.5">
                      <Search className="w-6 h-6 text-neutral-300" />
                      <p className="text-xs font-medium text-neutral-600">
                        Tidak ada laporan ditemukan
                      </p>
                      <p className="text-[11px] text-neutral-400">
                        Coba ubah kata kunci atau filter pencarian.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedReports.map((report, idx) => {
                  const isAssigned = report.status === 'Ditugaskan ke OPD'

                  const currentSelectedAgency =
                    rowSelectedAgency[report.id] ||
                    report.assignedAgencyId ||
                    ''

                  return (
                    <tr
                      key={report.id}
                      className={`group transition-colors ${
                        idx % 2 === 0 ? 'bg-white' : 'bg-neutral-50/70'
                      } hover:bg-teal-50/70`}
                    >
                      <td className="px-2 py-2 text-center text-[11px] text-neutral-500 border-b border-neutral-100">
                        {report.no}
                      </td>

                      <td className="px-2 py-2 border-b border-neutral-100 align-top">
                        <p className="text-[11px] font-semibold text-neutral-800">
                          {report.tanggal}
                        </p>
                        <p className="text-[11px] text-neutral-500 mt-0.5 leading-snug line-clamp-2">
                          {report.lokasi}
                        </p>
                      </td>

                      <td className="px-2 py-2 border-b border-neutral-100 align-top">
                        <p className="text-[11px] font-semibold text-neutral-800 leading-snug line-clamp-2">
                          {report.isuHal}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="inline-block text-[10px] text-neutral-500 bg-neutral-100 px-1.5 py-0.5 rounded">
                            {report.kategori}
                          </span>
                          {report.confidenceScore < 70 && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              AI Review ({report.confidenceScore}%)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-2 py-2 border-b border-neutral-100">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium border ${
                            report.isPublic
                              ? 'bg-blue-50 text-blue-700 border-blue-100'
                              : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                          }`}
                        >
                          {report.isPublic ? 'Publik' : 'Pribadi'}
                        </span>
                      </td>

                      <td className="px-2 py-2 border-b border-neutral-100">
                        <span className="text-sm font-semibold text-neutral-800 tabular-nums">
                          {report.jumlahLaporanSerupa}
                        </span>
                        <p className="text-[10px] text-neutral-400 leading-tight">
                          serupa
                        </p>
                      </td>

                      <td className="px-2 py-2 border-b border-neutral-100">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium ${getStatusStyle(report.status)}`}
                        >
                          <span className="w-1 h-1 rounded-full bg-current" />
                          {report.status}
                        </span>
                      </td>

                      <td className="px-2 py-2 border-b border-neutral-100">
                        {isAssigned ? (
                          <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-100 rounded-md px-2 py-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span className="text-[11px] font-medium text-blue-800 truncate">
                              {report.assignedAgencyName}
                            </span>
                          </div>
                        ) : (
                          <div className="relative">
                            <select
                              value={currentSelectedAgency}
                              onChange={(e) =>
                                handleRowAgencyChange(report.id, e.target.value)
                              }
                              className="w-full appearance-none bg-white border border-neutral-200 rounded-md px-2 py-1 pr-6 text-[11px] text-neutral-700 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition-all cursor-pointer"
                            >
                              <option value="">Pilih Lembaga / OPD</option>
                              {OPDS_LIST.map((opd) => (
                                <option key={opd.id} value={opd.id}>
                                  {opd.nama}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3 h-3 text-neutral-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                        )}
                      </td>

                      <td className="px-2 py-2 border-b border-neutral-100">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleRowAssign(report)}
                            disabled={isAssigned || assigningRowId === report.id}
                            className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-all ${
                              isAssigned
                                ? 'bg-neutral-100 text-neutral-400 border border-neutral-200 cursor-not-allowed'
                                : 'bg-[#087f80] hover:bg-[#066b6c] text-white shadow-sm active:scale-95'
                            }`}
                            title="Tugaskan ke OPD terpilih"
                          >
                            {assigningRowId === report.id
                              ? '...'
                              : isAssigned
                                ? 'Assigned'
                                : 'Assign'}
                          </button>

                          <button
                            onClick={() => setActiveInspectReport(report)}
                            className="px-2 py-1 rounded-md text-[10px] font-semibold text-neutral-600 border border-neutral-200 hover:border-teal-300 hover:text-teal-700 hover:bg-teal-50 transition-all"
                            title="Lihat detail laporan"
                          >
                            View
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer: ringkasan di kiri, pagination kecil di pojok kanan */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-3 py-2 bg-neutral-50 border-t border-neutral-100">
          <p className="text-[11px] text-neutral-500">
            Menampilkan{' '}
            <span className="font-semibold text-neutral-700">
              {startItem}-{endItem}
            </span>{' '}
            dari{' '}
            <span className="font-semibold text-neutral-700">
              {filteredReports.length}
            </span>{' '}
            laporan
          </p>

          <div className="flex items-center gap-1">
            <button
              onClick={() => changePage(currentPage - 1)}
              disabled={currentPage === 1}
              className="w-7 h-7 flex items-center justify-center rounded-md bg-neutral-100 text-neutral-600 hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            {pageNumbers.map((p) => (
              <button
                key={p}
                onClick={() => changePage(p)}
                className={`w-7 h-7 flex items-center justify-center rounded-md text-[11px] font-medium transition-all ${
                  p === currentPage
                    ? 'bg-[#555653] text-white'
                    : 'border border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                {p}
              </button>
            ))}

            <button
              onClick={() => changePage(currentPage + 1)}
              disabled={currentPage >= totalPages || filteredReports.length === 0}
              className="w-7 h-7 flex items-center justify-center rounded-md bg-neutral-100 text-neutral-600 hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <span className="ml-1.5 text-[11px] text-neutral-400 whitespace-nowrap">
              {currentPage} / {totalPages}
            </span>
          </div>
        </div>
      </div>

      {/* Report Detail Modal */}
      <ReportDetailModal
        report={activeInspectReport}
        isOpen={Boolean(activeInspectReport)}
        onClose={() => setActiveInspectReport(null)}
        onAssign={onAssignReport}
      />
    </div>
  )
}

export default LaporanView