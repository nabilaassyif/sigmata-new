import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  BarChart2,
  BarChart3,
  ChevronDown,
  FileText,
  FolderKanban,
  History,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  Users,
  X,
} from 'lucide-react'
import type { GovernmentOperatorProfile, OperatorNotificationPreferences } from './api/operator'
import type { StaffActorScope } from './api/lifecycle'
import { ThemeToggleButton } from './lib/theme'

const AdminCatalogPanel = lazy(() =>
  import('./components/admin/AdminCatalogPanel').then((m) => ({ default: m.AdminCatalogPanel }))
)
const AdminKpiPanel = lazy(() =>
  import('./components/admin/AdminKpiPanel').then((m) => ({ default: m.AdminKpiPanel }))
)
const AdminStaffPanel = lazy(() =>
  import('./components/admin/AdminStaffPanel').then((m) => ({ default: m.AdminStaffPanel }))
)
const AdminPortalApp = lazy(() =>
  import('./components/admin/AdminPortalApp').then((m) => ({ default: m.AdminPortalApp }))
)
const KasiPortalApp = lazy(() =>
  import('./components/kasi/KasiPortalApp').then((m) => ({ default: m.KasiPortalApp }))
)
const ComplaintQueue = lazy(() =>
  import('./components/complaints/ComplaintQueue').then((m) => ({ default: m.ComplaintQueue }))
)
const ComplaintWorkbench = lazy(() =>
  import('./components/complaints/ComplaintWorkbench').then((m) => ({ default: m.ComplaintWorkbench }))
)
const DashboardOverview = lazy(() =>
  import('./components/dashboard/DashboardOverview').then((m) => ({ default: m.DashboardOverview }))
)
const OperationalTimeline = lazy(() =>
  import('./components/dashboard/OperationalTimeline').then((m) => ({ default: m.OperationalTimeline }))
)
const OperatorPortalApp = lazy(() =>
  import('./components/operator/OperatorPortalApp').then((m) => ({ default: m.OperatorPortalApp }))
)

type Session = {
  subject: string
  roles: string[] | null
  email?: string
  emailVerified?: boolean
  name?: string
  preferredUsername?: string
}
type SessionStatus = 'loading' | 'signedIn' | 'signedOut' | 'error'

type Agency = { id: string; label: string }
type Department = { id: string; agencyId: string; code: string; name: string }
type Municipality = { code: string; name: string; municipalityId: string }

type OperatorProfile = Omit<GovernmentOperatorProfile, 'agencyId' | 'isAvailable' | 'availabilityUpdatedAt' | 'notificationPreferences'> & {
  agencyId: string | null
  isAvailable?: boolean
  availabilityUpdatedAt?: string
  notificationPreferences?: OperatorNotificationPreferences
}

type OperatorStats = {
  awaitingReviewCount: number
  agencyAssignedCount: number
  decisionsMadeByOperator: number
  overdueSlaCount: number
}

type ProfileResponse = {
  onboarded: boolean
  identity: {
    subject: string
    email: string
    emailVerified: boolean
    name: string
    preferredUsername: string
    roles: string[] | null
  }
  profile: OperatorProfile | null
  statistics: OperatorStats
  sourceOfTruth: Record<string, string>
}

type NavTab = 'dashboard' | 'laporan' | 'timeline' | 'kpi' | 'staff' | 'catalog' | 'profile'

const authPath = '/api/auth/internal'

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<SessionStatus>('loading')
  const [profileRes, setProfileRes] = useState<ProfileResponse | null>(null)
  const [agencies, setAgencies] = useState<Agency[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [municipalities, setMunicipalities] = useState<Municipality[]>([
    { code: '36.71', name: 'Kota Tangerang', municipalityId: '00000000-0000-0000-0000-000000000001' },
    { code: '34.71', name: 'Kota Yogyakarta', municipalityId: '00000000-0000-0000-0000-000000000002' },
  ])

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [employeeNumber, setEmployeeNumber] = useState('')
  const [municipalityCode, setMunicipalityCode] = useState('36.71')
  const [agencyId, setAgencyId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [position, setPosition] = useState('')
  const [officialPhoneNumber, setOfficialPhoneNumber] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard')
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('authError')
  )
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement | null>(null)
  const workbenchWrapperRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.has('authError')) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  const loadOperatorContext = useCallback(async (signal?: AbortSignal) => {
    const [profResp, orgResp] = await Promise.all([
      fetch('/api/internal/profile', { credentials: 'same-origin', cache: 'no-store', signal }),
      fetch('/api/internal/organizations', { credentials: 'same-origin', cache: 'no-store', signal }),
    ])
    if (orgResp.ok) {
      const orgData = await orgResp.json()
      setAgencies(orgData.agencies || [])
      setDepartments(orgData.departments || [])
      if (orgData.municipalities?.length) setMunicipalities(orgData.municipalities)
      if (orgData.agencies?.length) {
        setAgencyId((prev) => prev || orgData.agencies[0].id)
      }
    }
    if (profResp.ok) {
      const data: ProfileResponse = await profResp.json()
      setProfileRes(data)
      const p = data.profile
      setFullName(p?.fullName || data.identity.name || '')
      setEmail(p?.email || data.identity.email || '')
      setEmployeeNumber(p?.employeeNumber || '')
      setMunicipalityCode(p?.municipalityCode || '36.71')
      if (p?.agencyId) setAgencyId(p.agencyId)
      setDepartmentId(p?.departmentId || '')
      setPosition(p?.position || '')
      setOfficialPhoneNumber(p?.officialPhoneNumber || '')
      setAvatarUrl(p?.avatarUrl || '')
    }
  }, [])

  const checkSession = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`${authPath}/session`, { credentials: 'same-origin', cache: 'no-store', signal })
      if (response.status === 401) {
        setSession(null)
        setStatus('signedOut')
        return
      }
      if (response.status === 403) {
        setSession(null)
        setAuthError('forbidden_role')
        setStatus('signedOut')
        return
      }
      if (!response.ok) throw new Error('Session request failed')
      const data: Session = await response.json()
      const isStaff = Boolean(
        data.roles?.some((r) => r === 'operator' || r === 'opdStaff' || r === 'sectionHead' || r === 'admin')
      )
      if (!isStaff) {
        setSession(null)
        setAuthError('forbidden_role')
        setStatus('signedOut')
        return
      }
      await loadOperatorContext(signal)
      setAuthError(null)
      setSession(data)
      setStatus('signedIn')
    } catch {
      if (signal?.aborted) return
      setSession(null)
      setStatus('error')
    }
  }, [loadOperatorContext])

  useEffect(() => {
    const controller = new AbortController()
    void checkSession(controller.signal)
    return () => controller.abort()
  }, [checkSession])

  useEffect(() => {
    if (status === 'signedOut' && !authError) {
      window.location.replace(`${authPath}/login`)
    }
  }, [status, authError])

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(ev.target as Node)) {
        setProfileMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  const filteredDepartments = useMemo(
    () => departments.filter((d) => d.agencyId === agencyId),
    [departments, agencyId]
  )

  const requiresEmployeeNumber = Boolean(
    session?.roles?.some((r) => r === 'operator' || r === 'opdStaff' || r === 'sectionHead')
  )

  const activeMunicipalityName = useMemo(() => {
    const code = profileRes?.profile?.municipalityCode || municipalityCode
    return municipalities.find((m) => m.code === code)?.name || 'Kota Tangerang'
  }, [municipalities, profileRes?.profile?.municipalityCode, municipalityCode])

  const actorScope: StaffActorScope = useMemo(() => {
    const roles = session?.roles || []
    const primaryRole = roles.includes('admin')
      ? 'admin'
      : roles.includes('sectionHead')
        ? 'sectionHead'
        : roles.includes('operator')
          ? 'operator'
          : 'opdStaff'
    const matchedMun = municipalities.find((m) => m.code === (profileRes?.profile?.municipalityCode || municipalityCode))
    return {
      primaryRole,
      roles,
      agencyId: profileRes?.profile?.agencyId || agencyId,
      agencyLabel: profileRes?.profile?.agencyLabel || '',
      municipalityCode: profileRes?.profile?.municipalityCode || municipalityCode,
      municipalityId: matchedMun?.municipalityId || '00000000-0000-0000-0000-000000000001',
    }
  }, [session?.roles, profileRes?.profile, municipalities, municipalityCode, agencyId])

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadingAvatar(true)
    setFeedback(null)
    try {
      const formData = new FormData()
      formData.append('avatar', file)
      const resp = await fetch('/api/internal/profile/avatar', {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
      })
      if (!resp.ok) {
        const msg = (await resp.text()).trim()
        throw new Error(msg || 'Gagal mengunggah avatar')
      }
      const data = await resp.json()
      if (data.avatarUrl) setAvatarUrl(data.avatarUrl)
      setFeedback({ type: 'ok', text: 'Foto avatar berhasil diunggah.' })
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mengunggah avatar' })
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setFeedback(null)
    try {
      const resp = await fetch('/api/internal/profile', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          employeeNumber: requiresEmployeeNumber ? employeeNumber.trim() || null : employeeNumber.trim() || null,
          agencyId: actorScope.primaryRole === 'opdStaff' ? agencyId : '',
          municipalityCode,
          departmentId: actorScope.primaryRole === 'opdStaff' ? departmentId || null : null,
          position: position.trim() || null,
          officialPhoneNumber: officialPhoneNumber.trim() || null,
          avatarUrl: avatarUrl.trim() || null,
          accountStatus: 'active',
        }),
      })
      if (!resp.ok) {
        const msg = (await resp.text()).trim()
        throw new Error(msg || 'Gagal menyimpan profil petugas')
      }
      const saved: ProfileResponse = await resp.json()
      setProfileRes(saved)
      setFeedback({ type: 'ok', text: 'Profil petugas pemerintah berhasil disimpan.' })
      if (saved.onboarded && activeTab === 'profile') {
        setActiveTab('dashboard')
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan profil' })
    } finally {
      setSaving(false)
    }
  }

  const openComplaint = (complaintId: string) => {
    setSelectedComplaintId(complaintId)
    setActiveTab('laporan')
  }

  useEffect(() => {
    document.documentElement.lang = 'id'
    if (status === 'loading') {
      document.title = 'Memeriksa Sesi — SIGMATA-LAKSA'
      return
    }
    if (status !== 'signedIn' || !session) {
      document.title = 'Masuk Portal Petugas — SIGMATA-LAKSA'
      return
    }
    if (profileRes && !profileRes.onboarded) {
      document.title = 'Onboarding Profil Petugas — SIGMATA-LAKSA'
      return
    }
    switch (actorScope.primaryRole) {
      case 'admin':
        document.title = 'Portal Administrator — SIGMATA-LAKSA'
        break
      case 'sectionHead':
        document.title = 'Portal Kepala Seksi (Kasi) — SIGMATA-LAKSA'
        break
      case 'operator':
        document.title = 'Portal Operator Pusat — SIGMATA-LAKSA'
        break
      default: {
        const viewLabel = selectedComplaintId
          ? 'Meja Kerja Pengaduan'
          : activeTab === 'laporan'
            ? 'Laporan'
            : activeTab === 'timeline'
              ? 'Timeline'
              : activeTab === 'profile'
                ? 'Profil & Instansi'
                : 'Dashboard'
        document.title = `${viewLabel} — Portal Staf OPD | SIGMATA-LAKSA`
      }
    }
  }, [status, session, profileRes, actorScope.primaryRole, activeTab, selectedComplaintId])

  useEffect(() => {
    if (!selectedComplaintId || activeTab !== 'laporan') return
    const root = workbenchWrapperRef.current
    if (!root) return
    const makeScrollableRegionsAccessible = () => {
      const regions = root.querySelectorAll<HTMLElement>('.max-h-56')
      regions.forEach((el) => {
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0')
        if (!el.hasAttribute('role')) el.setAttribute('role', 'region')
        if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', 'Linimasa Audit Pengaduan')
      })
    }
    makeScrollableRegionsAccessible()
    const observer = new MutationObserver(makeScrollableRegionsAccessible)
    observer.observe(root, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [selectedComplaintId, activeTab])

  // Clean minimal splash while verifying session (prevents landing/onboarding flash)
  if (status === 'loading' || (status === 'signedOut' && !authError)) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--canvas)] px-4 text-[var(--ink)]">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[var(--primary)] text-base font-bold text-[var(--primary-foreground)]">
          S
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
          <span className="h-2 w-2 animate-pulse-subtle rounded bg-[var(--primary)]" />
          <span>{status === 'loading' ? 'Memeriksa sesi...' : 'Mengalihkan ke halaman masuk...'}</span>
        </div>
      </main>
    )
  }

  // Signed-out / Error Landing Shell
  if (status !== 'signedIn' || !session) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--canvas)] px-4 py-10 text-[var(--ink)]">
        <div className="w-full max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded bg-[var(--primary)] text-base font-bold text-[var(--primary-foreground)]">
                S
              </div>
              <div>
                <h1 className="text-base font-semibold tracking-tight text-[var(--ink)]">
                  SIGMATA-LAKSA
                </h1>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Portal Operasional Pemerintah Daerah
                </p>
              </div>
            </div>
            <ThemeToggleButton compact />
          </div>

          {status === 'signedOut' && (
            <div className="mt-5 space-y-4">
              {authError === 'forbidden_role' && (
                <div
                  role="alert"
                  className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-3.5 text-xs leading-relaxed text-[var(--danger)]"
                >
                  <p className="font-semibold">Akses Ditolak — Bukan Akun Petugas</p>
                  <p className="mt-1">
                    Akun yang digunakan tidak memiliki peran staf (<code className="font-data">operator</code>,{' '}
                    <code className="font-data">sectionHead</code>, <code className="font-data">opdStaff</code>, atau{' '}
                    <code className="font-data">admin</code>). Portal web ini khusus petugas pemerintah.
                    Silakan klik <strong>Masuk ke Portal</strong> untuk login menggunakan akun petugas.
                  </p>
                </div>
              )}

              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                <h2 className="text-[13px] font-semibold text-[var(--ink)]">Autentikasi Diperlukan</h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Masuk menggunakan akun petugas (peran <code className="font-data">operator</code>,{' '}
                  <code className="font-data">sectionHead</code>, <code className="font-data">opdStaff</code>, atau{' '}
                  <code className="font-data">admin</code>) untuk mengakses dasbor pemantauan laporan, disposisi OPD, RFI, dan percakapan warga.
                </p>
              </div>

              <div className="flex justify-end">
                <a
                  href={`${authPath}/login`}
                  className="inline-flex h-9 items-center rounded bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)]"
                >
                  Masuk ke Portal
                </a>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div
              role="alert"
              className="mt-5 rounded-md border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-3.5 text-xs text-[var(--danger)]"
            >
              Tidak dapat terhubung ke layanan autentikasi. Silakan coba beberapa saat lagi.
            </div>
          )}
        </div>
      </main>
    )
  }

  const staffDisplayName = profileRes?.profile?.fullName || session.name || session.preferredUsername || 'Petugas'
  const staffBadgeCode = profileRes?.profile?.employeeNumber || actorScope.primaryRole.toUpperCase()
  const needsOnboarding = Boolean(profileRes && !profileRes.onboarded)

  const isAdmin = actorScope.primaryRole === 'admin'
  const isSectionHead = actorScope.primaryRole === 'sectionHead'

  const normalizeStaffProfile = (): GovernmentOperatorProfile | null =>
    profileRes?.profile
      ? {
          id: profileRes.profile.id,
          identitySubject: profileRes.profile.identitySubject,
          fullName: profileRes.profile.fullName,
          email: profileRes.profile.email,
          employeeNumber: profileRes.profile.employeeNumber,
          staffRole: profileRes.profile.staffRole || actorScope.primaryRole,
          agencyId: profileRes.profile.agencyId,
          agencyLabel: profileRes.profile.agencyLabel,
          municipalityCode: profileRes.profile.municipalityCode,
          departmentId: profileRes.profile.departmentId,
          departmentName: profileRes.profile.departmentName,
          position: profileRes.profile.position,
          officialPhoneNumber: profileRes.profile.officialPhoneNumber,
          avatarUrl: profileRes.profile.avatarUrl,
          accountStatus: (profileRes.profile.accountStatus as GovernmentOperatorProfile['accountStatus']) || 'active',
          isAvailable: profileRes.profile.isAvailable ?? true,
          availabilityUpdatedAt: profileRes.profile.availabilityUpdatedAt || profileRes.profile.updatedAt,
          notificationPreferences: profileRes.profile.notificationPreferences || {
            inApp: true,
            slaAlerts: true,
            rfiAlerts: true,
            chatAlerts: true,
            opdReturnAlerts: true,
          },
          createdAt: profileRes.profile.createdAt,
          updatedAt: profileRes.profile.updatedAt,
        }
      : null

  const portalFallback = (
    <div className="min-h-screen bg-[var(--canvas)] p-5">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="h-12 animate-pulse-subtle rounded-md bg-[var(--surface-hover)]" />
        <div className="h-64 animate-pulse-subtle rounded-md bg-[var(--surface-hover)]" />
      </div>
    </div>
  )

  // Dedicated Administrator (ADM) portal when onboarded with primaryRole === 'admin'
  if (!needsOnboarding && actorScope.primaryRole === 'admin' && profileRes) {
    return (
      <Suspense fallback={portalFallback}>
        <AdminPortalApp
          actorScope={actorScope}
          profile={normalizeStaffProfile()}
          identity={{
            subject: profileRes.identity.subject,
            email: profileRes.identity.email,
            emailVerified: profileRes.identity.emailVerified,
            name: profileRes.identity.name,
            preferredUsername: profileRes.identity.preferredUsername,
            roles: profileRes.identity.roles,
          }}
          municipalityName={activeMunicipalityName}
          onRefreshContext={() => loadOperatorContext()}
        />
      </Suspense>
    )
  }

  // Dedicated Section Head (Kasi) tactical supervision portal when onboarded with primaryRole === 'sectionHead'
  if (!needsOnboarding && actorScope.primaryRole === 'sectionHead' && profileRes) {
    return (
      <Suspense fallback={portalFallback}>
        <KasiPortalApp
          actorScope={actorScope}
          profile={normalizeStaffProfile()}
          identity={{
            subject: profileRes.identity.subject,
            email: profileRes.identity.email,
            emailVerified: profileRes.identity.emailVerified,
            name: profileRes.identity.name,
            preferredUsername: profileRes.identity.preferredUsername,
            roles: profileRes.identity.roles,
          }}
          municipalityName={activeMunicipalityName}
          onRefreshContext={() => loadOperatorContext()}
        />
      </Suspense>
    )
  }

  // Dedicated Operator (OPR) operational portal when onboarded with primaryRole === 'operator'
  if (!needsOnboarding && actorScope.primaryRole === 'operator' && profileRes) {
    return (
      <Suspense fallback={portalFallback}>
        <OperatorPortalApp
          actorScope={actorScope}
          profile={normalizeStaffProfile()}
          identity={{
            subject: profileRes.identity.subject,
            email: profileRes.identity.email,
            emailVerified: profileRes.identity.emailVerified,
            name: profileRes.identity.name,
            preferredUsername: profileRes.identity.preferredUsername,
            roles: profileRes.identity.roles,
          }}
          statistics={profileRes.statistics}
          municipalityName={activeMunicipalityName}
          municipalities={municipalities}
          onRefreshContext={() => loadOperatorContext()}
        />
      </Suspense>
    )
  }

  const pageTitle = needsOnboarding
    ? 'Onboarding Profil Petugas'
    : selectedComplaintId
      ? 'Meja Kerja Pengaduan'
      : activeTab === 'dashboard'
        ? 'Dashboard'
        : activeTab === 'laporan'
          ? 'Laporan'
          : activeTab === 'timeline'
            ? 'Timeline'
            : activeTab === 'kpi' && (isAdmin || isSectionHead)
              ? 'KPI & SLA/SLO'
              : activeTab === 'staff' && isAdmin
                ? 'Akun Petugas'
                : activeTab === 'catalog' && isAdmin
                  ? 'Kategori & OPD'
                  : 'Profil & Instansi'

  const HeaderIcon =
    activeTab === 'laporan'
      ? FileText
      : activeTab === 'timeline'
        ? History
        : activeTab === 'kpi'
          ? BarChart3
          : activeTab === 'staff'
            ? Users
            : activeTab === 'catalog'
              ? FolderKanban
              : activeTab === 'profile'
                ? User
                : BarChart2

  const navItems: Array<{ key: NavTab; label: string; Icon: typeof BarChart2 }> = [
    { key: 'dashboard', label: 'Dashboard', Icon: BarChart2 },
    { key: 'laporan', label: 'Laporan', Icon: FileText },
    { key: 'timeline', label: 'Timeline', Icon: History },
  ]

  const adminNavItems: Array<{ key: NavTab; label: string; Icon: typeof BarChart2 }> = isAdmin
    ? [
        { key: 'kpi', label: 'KPI & SLA/SLO', Icon: BarChart3 },
        { key: 'staff', label: 'Akun Petugas', Icon: Users },
        { key: 'catalog', label: 'Kategori & OPD', Icon: FolderKanban },
      ]
    : isSectionHead
      ? [{ key: 'kpi', label: 'KPI & SLA/SLO', Icon: BarChart3 }]
      : []

  return (
    <div className="flex min-h-screen bg-[var(--canvas)] text-[var(--ink)]">
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-subtle)] transition-all duration-150 lg:sticky lg:top-0 lg:z-20 lg:h-screen lg:translate-x-0 ${
          mobileSidebarOpen ? 'translate-x-0 shadow-lg' : '-translate-x-full'
        } ${sidebarCollapsed ? 'w-14' : 'w-[232px]'}`}
      >
        {/* Brand Row */}
        <div className="flex h-[48px] items-center justify-between border-b border-[var(--border)] px-3">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[var(--primary)] text-xs font-bold text-[var(--primary-foreground)]">
              S
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-[13px] font-bold tracking-tight text-[var(--ink)]">
                  SIGMATA-LAKSA
                </span>
                <span className="block truncate text-[11px] font-medium text-[var(--ink-secondary)]">
                  Portal Instansi / OPD
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              className="hidden rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] lg:inline-flex"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Tutup menu navigasi"
              className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 px-2 py-2.5">
          {!sidebarCollapsed && (
            <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Dasbor
            </div>
          )}

          <nav aria-label="Menu utama petugas" className="space-y-0.5">
            {navItems.map(({ key, label, Icon }) => {
              const active = !needsOnboarding && activeTab === key
              return (
                <button
                  key={key}
                  type="button"
                  disabled={needsOnboarding}
                  onClick={() => {
                    setSelectedComplaintId(null)
                    setActiveTab(key)
                    setMobileSidebarOpen(false)
                  }}
                  title={sidebarCollapsed ? label : undefined}
                  className={`flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-50 ${
                    active
                      ? 'bg-[var(--primary-subtle)] font-semibold text-[var(--primary)]'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]'
                  } ${sidebarCollapsed ? 'justify-center px-1.5' : ''}`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[var(--primary)]' : 'text-[var(--ink-muted)]'
                    }`}
                  />
                  {!sidebarCollapsed && <span>{label}</span>}
                </button>
              )
            })}
          </nav>

          {adminNavItems.length > 0 && (
            <div className="mt-4">
              {!sidebarCollapsed && (
                <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Administrasi
                </div>
              )}
              <nav aria-label="Menu administrasi" className="space-y-0.5">
                {adminNavItems.map(({ key, label, Icon }) => {
                  const active = !needsOnboarding && activeTab === key
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={needsOnboarding}
                      onClick={() => {
                        setSelectedComplaintId(null)
                        setActiveTab(key)
                      }}
                      title={sidebarCollapsed ? label : undefined}
                      className={`flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-50 ${
                        active
                          ? 'bg-[var(--primary-subtle)] font-semibold text-[var(--primary)]'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]'
                      } ${sidebarCollapsed ? 'justify-center px-1.5' : ''}`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[var(--primary)]' : 'text-[var(--ink-muted)]'
                        }`}
                      />
                      {!sidebarCollapsed && <span>{label}</span>}
                    </button>
                  )
                })}
              </nav>
            </div>
          )}
        </div>

        {/* Footer Scope */}
        {!sidebarCollapsed && (
          <div className="border-t border-[var(--border)] px-3 py-2.5 text-xs">
            <div className="truncate font-semibold text-[var(--ink)]">
              {actorScope.primaryRole === 'admin'
                ? 'Administrator Sistem'
                : actorScope.primaryRole === 'sectionHead'
                  ? 'Kepala Seksi (Kasi)'
                  : actorScope.primaryRole === 'operator'
                    ? 'Operator Pusat'
                    : actorScope.agencyLabel || 'Staf OPD'}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--ink-secondary)]">
              Peran:{' '}
              {actorScope.primaryRole === 'admin'
                ? 'Admin'
                : actorScope.primaryRole === 'sectionHead'
                  ? 'Kasi (Section Head)'
                  : actorScope.primaryRole === 'operator'
                    ? 'Operator'
                    : 'Staf OPD'}
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (48px matching unified StaffHeader) */}
        <header className="sticky top-0 z-20 flex h-[48px] items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Buka menu navigasi"
              className="rounded p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <HeaderIcon className="h-4 w-4 text-[var(--ink-secondary)]" />
            <h1 className="text-sm font-semibold tracking-[-0.01em] text-[var(--ink)]">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggleButton compact />

            {/* Right Staff Profile Chip + Dropdown */}
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex h-8 items-center gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
              >
                <div className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded bg-[var(--primary)] text-[var(--primary-foreground)]">
                  {avatarUrl ? (
                    <img src={avatarUrl} alt={staffDisplayName} className="h-full w-full object-cover" />
                  ) : (
                    <User className="h-3.5 w-3.5" />
                  )}
                </div>
                <div className="hidden min-w-0 sm:block">
                  <div className="max-w-[180px] truncate text-xs font-medium text-[var(--ink)]">
                    {staffDisplayName}{' '}
                    <span className="font-data text-[11px] font-semibold text-[var(--primary)]">
                      [{staffBadgeCode}]
                    </span>
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 z-30 mt-1.5 w-56 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1 text-xs shadow-md">
                  <div className="border-b border-[var(--border)] px-2.5 py-1.5">
                    <div className="truncate font-semibold text-[var(--ink)]">{staffDisplayName}</div>
                    <div className="truncate text-[11px] text-[var(--ink-muted)]">{activeMunicipalityName}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false)
                      setSelectedComplaintId(null)
                      setActiveTab('profile')
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded px-2.5 py-1.5 font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                  >
                    <User className="h-3.5 w-3.5 text-[var(--primary)]" />
                    Profil &amp; Afiliasi OPD
                  </button>
                  <form action={`${authPath}/logout`} method="post">
                    <button
                      type="submit"
                      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 font-medium text-[var(--danger)] hover:bg-[var(--danger-subtle)]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Keluar
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Page Canvas */}
        <main className="flex-1 p-3.5 lg:p-4">
          <Suspense fallback={<div className="h-48 animate-pulse-subtle rounded-md bg-[var(--surface-hover)]" />}>
            {!needsOnboarding && activeTab === 'dashboard' && (
              <DashboardOverview
                actorScope={actorScope}
                municipalityName={activeMunicipalityName}
                onSelectComplaint={openComplaint}
                onNavigateTab={(tab) => {
                  setSelectedComplaintId(null)
                  setActiveTab(tab)
                }}
              />
            )}

            {!needsOnboarding && activeTab === 'laporan' && (
              selectedComplaintId ? (
                <div ref={workbenchWrapperRef}>
                  <ComplaintWorkbench
                    complaintId={selectedComplaintId}
                    actorScope={actorScope}
                    onBack={() => setSelectedComplaintId(null)}
                  />
                </div>
              ) : (
                <ComplaintQueue onSelectComplaint={(cid) => setSelectedComplaintId(cid)} />
              )
            )}

            {!needsOnboarding && activeTab === 'timeline' && (
              <OperationalTimeline onSelectComplaint={openComplaint} />
            )}

            {!needsOnboarding && (isAdmin || isSectionHead) && activeTab === 'kpi' && <AdminKpiPanel />}

            {!needsOnboarding && isAdmin && activeTab === 'staff' && (
              <AdminStaffPanel currentUserId={session.subject} />
            )}

            {!needsOnboarding && isAdmin && activeTab === 'catalog' && <AdminCatalogPanel />}
          </Suspense>

          {(needsOnboarding || activeTab === 'profile') && (
            <div className="grid gap-6 md:grid-cols-3">
              <div className="space-y-4 md:col-span-2">
                {needsOnboarding && (
                  <div className="rounded-md border border-[var(--warning-border)] bg-[var(--warning-subtle)] p-3.5 text-[13px] text-[var(--warning)]">
                    <div className="mb-1 inline-block rounded border border-[var(--warning-border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning)]">
                      {actorScope.primaryRole === 'admin'
                        ? 'Onboarding Administrator Sistem'
                        : actorScope.primaryRole === 'sectionHead'
                          ? 'Onboarding Kepala Seksi (Kasi)'
                          : actorScope.primaryRole === 'operator'
                            ? 'Onboarding Operator Pusat'
                            : 'Onboarding Staf OPD'}
                    </div>
                    <p>
                      {actorScope.primaryRole === 'admin'
                        ? 'Lengkapi nama lengkap dan wilayah pemerintah daerah Anda untuk mulai mengelola akun petugas, katalog kategori & OPD, serta metrik KPI/SLO.'
                        : actorScope.primaryRole === 'sectionHead'
                          ? 'Lengkapi NIP / ID pegawai dan wilayah manajemen taktis Anda untuk memantau kinerja OPD/operator, kepatuhan SLA, dan penyeimbangan beban tiket.'
                          : actorScope.primaryRole === 'operator'
                            ? 'Lengkapi NIP / ID pegawai dan wilayah tugas Anda untuk memverifikasi pengaduan, menerbitkan RFI, dan mengelola tiket lintas OPD.'
                            : 'Lengkapi NIP / ID pegawai serta afiliasi OPD/instansi Anda agar tiket pengaduan untuk dinas Anda dapat ditindaklanjuti.'}
                    </p>
                  </div>
                )}

                <form onSubmit={handleSave} className="space-y-4 rounded-md border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                    <h2 className="text-sm font-semibold text-[var(--ink)]">
                      {actorScope.primaryRole === 'admin'
                        ? 'Profil Administrator Sistem'
                        : actorScope.primaryRole === 'sectionHead'
                          ? 'Profil Kepala Seksi (Kasi)'
                          : actorScope.primaryRole === 'operator'
                            ? 'Profil Operator Pusat'
                            : 'Profil Staf Instansi / OPD'}
                    </h2>
                    <span className="rounded border border-[var(--primary-border)] bg-[var(--primary-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                      {actorScope.primaryRole === 'admin'
                        ? 'Admin'
                        : actorScope.primaryRole === 'sectionHead'
                          ? 'Kasi (Section Head)'
                          : actorScope.primaryRole === 'operator'
                            ? 'Operator'
                            : 'Staf OPD'}
                    </span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-neutral-700">
                      Nama Lengkap *
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                        placeholder="Nama beserta gelar"
                      />
                    </label>

                    <label className="block text-xs font-semibold text-neutral-700">
                      Email Dinas * {session.emailVerified && <span className="ml-1 text-emerald-700">(Terverifikasi)</span>}
                      <input
                        type="email"
                        required
                        value={email}
                        readOnly={Boolean(session.email)}
                        onChange={(e) => setEmail(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm"
                        placeholder="petugas@pemda.go.id"
                      />
                    </label>

                    {actorScope.primaryRole !== 'admin' && (
                      <label className="block text-xs font-semibold text-neutral-700">
                        NIP / ID Pegawai *
                        <input
                          type="text"
                          required
                          value={employeeNumber}
                          onChange={(e) => setEmployeeNumber(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                          placeholder="Contoh: 199001012020121001"
                        />
                      </label>
                    )}

                    <label className="block text-xs font-semibold text-neutral-700">
                      Kode Wilayah Pemerintah Daerah *
                      <select
                        value={municipalityCode}
                        onChange={(e) => setMunicipalityCode(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                      >
                        {municipalities.map((m) => (
                          <option key={m.code} value={m.code}>
                            {m.code} — {m.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    {actorScope.primaryRole === 'opdStaff' && (
                      <>
                        <label className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                          Instansi / Perangkat Daerah (OPD) *
                          <select
                            required
                            value={agencyId}
                            onChange={(e) => {
                              setAgencyId(e.target.value)
                              setDepartmentId('')
                            }}
                            className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                          >
                            <option value="">-- Pilih OPD --</option>
                            {agencies.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="block text-xs font-semibold text-neutral-700">
                          Bidang / Unit Kerja (Opsional)
                          <select
                            value={departmentId}
                            onChange={(e) => setDepartmentId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                          >
                            <option value="">-- Umum / Tidak Ditentukan --</option>
                            {filteredDepartments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({d.code})
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}

                    <label className="block text-xs font-semibold text-neutral-700">
                      Jabatan (Opsional)
                      <input
                        type="text"
                        value={position}
                        onChange={(e) => setPosition(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                        placeholder={
                          actorScope.primaryRole === 'admin'
                            ? 'Contoh: Administrator Sistem'
                            : actorScope.primaryRole === 'sectionHead'
                              ? 'Contoh: Kepala Seksi Layanan Publik'
                              : actorScope.primaryRole === 'operator'
                                ? 'Contoh: Operator Verifikator'
                                : 'Contoh: Pejabat Penghubung OPD'
                        }
                      />
                    </label>

                    <label className="block text-xs font-semibold text-neutral-700">
                      Telepon Resmi Dinas (Opsional)
                      <input
                        type="tel"
                        value={officialPhoneNumber}
                        onChange={(e) => setOfficialPhoneNumber(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                        placeholder="(021) 555-xxxx"
                      />
                    </label>

                    <div className="block text-xs font-semibold text-neutral-700 sm:col-span-2">
                      <label htmlFor="staff-profile-avatar-upload" className="block">
                        Foto Avatar (JPG/PNG, maks 5 MB)
                      </label>
                      <div className="mt-2 flex items-center gap-4">
                        <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-neutral-300 bg-neutral-100 text-xs font-bold text-neutral-500">
                          {avatarUrl ? (
                            <img src={avatarUrl} alt="Avatar petugas" className="h-full w-full object-cover" />
                          ) : (
                            'OPD'
                          )}
                        </div>
                        <input
                          id="staff-profile-avatar-upload"
                          type="file"
                          accept="image/png, image/jpeg, image/jpg"
                          disabled={uploadingAvatar}
                          onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                          className="text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-teal-700 hover:file:bg-teal-100"
                        />
                        {uploadingAvatar && <span className="text-xs text-teal-700">Mengunggah...</span>}
                      </div>
                    </div>
                  </div>

                  {feedback && (
                    <p className={`text-sm font-medium ${feedback.type === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>
                      {feedback.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 rounded bg-[var(--primary)] px-4 text-[13px] font-medium text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)] disabled:opacity-50"
                  >
                    {saving ? 'Menyimpan...' : profileRes?.onboarded ? 'Simpan Perubahan Profil' : 'Selesaikan Onboarding'}
                  </button>
                </form>
              </div>

              <aside className="space-y-3.5">
                <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <h2 className="text-xs font-semibold text-[var(--ink-secondary)]">Statistik Pengaduan</h2>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 text-center">
                    <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                      <div className="font-data text-lg font-semibold text-[var(--primary)]">{profileRes?.statistics?.awaitingReviewCount ?? 0}</div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">Antrean Tinjauan</div>
                    </div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                      <div className="font-data text-lg font-semibold text-[var(--primary)]">{profileRes?.statistics?.agencyAssignedCount ?? 0}</div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">Laporan OPD</div>
                    </div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5">
                      <div className="font-data text-lg font-semibold text-[var(--primary)]">{profileRes?.statistics?.decisionsMadeByOperator ?? 0}</div>
                      <div className="text-[11px] text-[var(--ink-secondary)]">Disposisi Saya</div>
                    </div>
                    <div className="rounded border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-2.5">
                      <div className="font-data text-lg font-semibold text-[var(--danger)]">{profileRes?.statistics?.overdueSlaCount ?? 0}</div>
                      <div className="text-[11px] text-[var(--danger)]">SLA Terlewat</div>
                    </div>
                  </div>
                </section>

                <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 text-xs text-[var(--ink-secondary)]">
                  <h2 className="text-xs font-semibold text-[var(--ink)]">Informasi Akun</h2>
                  <dl className="mt-2.5 space-y-1.5">
                    <div className="flex justify-between gap-2"><dt>ID Akun</dt><dd className="font-data truncate text-[var(--ink)]">{session.subject}</dd></div>
                    <div className="flex justify-between gap-2"><dt>Peran</dt><dd className="font-semibold text-[var(--ink)]">{session.roles?.join(', ') || '-'}</dd></div>
                    <div className="flex justify-between gap-2"><dt>Status Akun</dt><dd className="font-semibold text-[var(--ink)]">{profileRes?.profile?.accountStatus || 'pending_onboarding'}</dd></div>
                    <div className="flex justify-between gap-2"><dt>Wilayah Kerja</dt><dd className="font-semibold text-[var(--ink)]">{activeMunicipalityName}</dd></div>
                  </dl>
                </section>
              </aside>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default App
