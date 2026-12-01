import { useState } from 'react'
import { Sidebar } from './components/Sidebar'
import type { TabType } from './components/Sidebar'
import { Header } from './components/Header'
import { DashboardView } from './components/DashboardView'
import { LaporanView } from './components/LaporanView'
import { TimelineView } from './components/TimelineView'
import { ProfileView } from './components/ProfileView'
import { InfographicModal } from './components/InfographicModal'
import {
  INITIAL_COMPLAINTS,
  INITIAL_ASSIGNMENT_LOGS,
  OPDS_LIST,
} from './data/mockData'
import type { ComplaintReport, AssignmentLog } from './data/mockData'

export function App() {
  const [activeTab, setActiveTab] = useState<TabType>('dashboard')
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [reports, setReports] = useState<ComplaintReport[]>(INITIAL_COMPLAINTS)
  const [logs, setLogs] = useState<AssignmentLog[]>(INITIAL_ASSIGNMENT_LOGS)
  const [isInfographicModalOpen, setIsInfographicModalOpen] = useState(false)
  const [clusterFilter, setClusterFilter] = useState<string | null>(null)

  // Navigate to Laporan with cluster filter
  const handleNavigateToLaporanWithFilter = (filterKeyword?: string) => {
    if (filterKeyword) {
      setClusterFilter(filterKeyword)
    }
    setActiveTab('laporan')
  }

  // Handle manual assignment (Human-in-the-Loop)
  const handleAssignReport = (reportId: string, opdId: string, opdName: string) => {
    const opd = OPDS_LIST.find((o) => o.id === opdId)
    const now = new Date()
    const timeFormatted = now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }) + `, ${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB`

    setReports((prev) =>
      prev.map((r) => {
        if (r.id === reportId) {
          return {
            ...r,
            status: 'Ditugaskan ke OPD',
            assignedAgencyId: opdId,
            assignedAgencyName: opdName,
            assignedAt: timeFormatted,
            whatsappNotificationStatus: 'Terkirim',
            whatsappRecipient: opd?.whatsappNumber || '+62 812-xxxx-xxxx',
          }
        }
        return r
      })
    )

    const targetReport = reports.find((r) => r.id === reportId)
    if (targetReport) {
      const newLog: AssignmentLog = {
        id: `LOG-${Date.now()}`,
        complaintId: reportId,
        isuHal: targetReport.isuHal,
        lokasi: targetReport.lokasi,
        assignedToOpd: opdName,
        operatorName: 'Nama - OPR12345 [Jakarta Barat]',
        timestamp: timeFormatted,
        whatsappStatus: 'Terkirim',
        whatsappRecipient: `${opd?.whatsappNumber || ''} (${opd?.liaisonOfficer || 'Liaison'})`,
        note: `Disposisi manual dialirkan langsung ke Dashboard ${opdName} & pesan notifikasi WhatsApp resmi terkirim (tanpa email).`,
      }
      setLogs((prev) => [newLog, ...prev])
    }
  }

  const pendingReviewCount = reports.filter(
    (r) => r.confidenceScore < 70 && r.status !== 'Ditugaskan ke OPD' && r.status !== 'Selesai'
  ).length

  return (
    <div className="min-h-screen bg-[#f4f8f8] flex font-sans text-neutral-800 antialiased selection:bg-[#b2dede]">
      {/* Sidebar matching Image 1 */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab)
          if (tab !== 'laporan') {
            setClusterFilter(null)
          }
        }}
        pendingReviewCount={pendingReviewCount}
        isMobileOpen={isMobileMenuOpen}
        onToggleMobile={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-x-hidden">
        {/* Header matching Image 1 */}
        <Header
          activeTab={activeTab}
          onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          operatorName="Nama"
          operatorCode="OPR12345"
          daerah="Jakarta Barat"
          onSelectTab={setActiveTab}
        />

        {/* Views */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              onNavigateToLaporan={handleNavigateToLaporanWithFilter}
              onOpenInfographicModal={() => setIsInfographicModalOpen(true)}
            />
          )}

          {activeTab === 'laporan' && (
            <LaporanView
              reports={reports}
              onAssignReport={handleAssignReport}
              onOpenInfographicModal={() => setIsInfographicModalOpen(true)}
              clusterFilter={clusterFilter}
              onClearClusterFilter={() => setClusterFilter(null)}
            />
          )}

          {activeTab === 'timeline' && <TimelineView logs={logs} />}

          {activeTab === 'profile' && <ProfileView />}
        </main>
      </div>

      {/* 1-Click Monthly Infographic Generator Modal */}
      <InfographicModal
        isOpen={isInfographicModalOpen}
        onClose={() => setIsInfographicModalOpen(false)}
        currentMonth="November 2026"
        wilayah="Jakarta Barat"
      />
    </div>
  )
}

export default App
