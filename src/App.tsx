import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  Database,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Sliders,
  Table2,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { AdminCurriculumView } from './components/AdminCurriculumView';
import { AdminSettingsSheetsView } from './components/AdminSettingsSheetsView';
import { AdminStudentsView } from './components/AdminStudentsView';
import { AdminTeachersView } from './components/AdminTeachersView';
import { GradeInputView } from './components/GradeInputView';
import { HomeroomDashboardView } from './components/HomeroomDashboardView';
import { KktpSettingsView } from './components/KktpSettingsView';
import { LegerView } from './components/LegerView';
import { LoginPage } from './components/LoginPage';
import { ProfilePasswordView } from './components/ProfilePasswordView';
import { QuickStartModal } from './components/QuickStartModal';
import { TeacherDashboardView } from './components/TeacherDashboardView';
import { apiFetch, setAuthToken } from './lib/api';
import { connectRealtime, disconnectRealtime, subscribeRealtime } from './lib/realtime';
import {
  AcademicPeriod,
  AuthSession,
  SchoolClass,
  SheetConfig,
  Subject,
  SubjectAssignment,
  TeacherUser,
} from './types/sipena';

const SCHOOL_CREST_URL = '/src/assets/images/school_crest_amahai_1796515844724.jpg';
const INACTIVITY_LIMIT_MS = 30 * 60 * 1000; // 30 minutes inactivity auto-logout

type NavPage =
  | 'dashboard'
  | 'input-nilai'
  | 'rekap-nilai'
  | 'kktp'
  | 'wali-kelas'
  | 'leger'
  | 'admin-guru'
  | 'admin-siswa'
  | 'admin-kurikulum'
  | 'admin-periode'
  | 'admin-sheets'
  | 'admin-logs'
  | 'profil';

interface BootstrapData {
  user: TeacherUser;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod;
  classes: SchoolClass[];
  subjects: Subject[];
  assignments: SubjectAssignment[];
  sheetConfig: SheetConfig;
}

interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

const PAGE_LABELS: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  'input-nilai': 'Input Nilai',
  'rekap-nilai': 'Rekap Nilai',
  kktp: 'Pengaturan KKTP',
  'wali-kelas': 'Dashboard Wali Kelas',
  leger: 'Leger Nilai',
  'admin-guru': 'Akun Guru',
  'admin-siswa': 'Data Siswa',
  'admin-kurikulum': 'Kelas, Mapel & Pembagian',
  'admin-periode': 'Tahun Pelajaran & Semester',
  'admin-sheets': 'Google Spreadsheet',
  'admin-logs': 'Backup & Log Aktivitas',
  profil: 'Profil & Password',
};

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [loadingBootstrap, setLoadingBootstrap] = useState(false);

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [crestError, setCrestError] = useState(false);

  // Contextual navigation targets (e.g. clicking a subject from dashboard)
  const [gradeTarget, setGradeTarget] = useState<{ classId?: string; subjectId?: string }>({});
  const [kktpTarget, setKktpTarget] = useState<{ classId?: string; subjectId?: string }>({});
  const [legerClassTarget, setLegerClassTarget] = useState<string | undefined>(undefined);

  // Quick Start onboarding modal state
  const [quickStartOpen, setQuickStartOpen] = useState(false);
  const [quickStartFirstTime, setQuickStartFirstTime] = useState(false);
  const quickStartCheckedUserRef = useRef<string | null>(null);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const handleLogout = useCallback((reason?: string) => {
    disconnectRealtime();
    setAuthToken(null);
    setSession(null);
    setBootstrap(null);
    setQuickStartOpen(false);
    setQuickStartFirstTime(false);
    quickStartCheckedUserRef.current = null;
    setActivePage('dashboard');
    setMobileMenuOpen(false);
    setSessionMessage(reason || null);
  }, []);

  // Auto-logout after 30 minutes of inactivity
  useEffect(() => {
    if (!session) return;
    let timer = window.setTimeout(() => {
      handleLogout('Sesi Anda berakhir otomatis karena tidak ada aktivitas selama 30 menit.');
    }, INACTIVITY_LIMIT_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        handleLogout('Sesi Anda berakhir otomatis karena tidak ada aktivitas selama 30 menit.');
      }, INACTIVITY_LIMIT_MS);
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [session, handleLogout]);

  const loadBootstrap = useCallback(async () => {
    setLoadingBootstrap(true);
    try {
      const data = await apiFetch<BootstrapData>('/api/bootstrap');
      setBootstrap(data);
      setSession((prev) => (prev ? { ...prev, user: data.user } : prev));
      setSelectedPeriodId((prevId) => {
        if (prevId && data.periods.some((p) => p.id === prevId)) return prevId;
        return data.activePeriod.id;
      });
    } catch (err: any) {
      if (err.status === 401 || err.status === 403) {
        handleLogout('Sesi telah berakhir. Silakan masuk kembali.');
      } else {
        notify('error', err.message || 'Gagal memuat data sekolah.');
      }
    } finally {
      setLoadingBootstrap(false);
    }
  }, [handleLogout, notify]);

  useEffect(() => {
    if (session && !session.user.mustChangePassword) {
      loadBootstrap();
    }
  }, [session?.token, session?.user.mustChangePassword, loadBootstrap]);

  // Real-time WebSocket lifecycle & global period update listener
  useEffect(() => {
    if (!session || session.user.mustChangePassword) {
      disconnectRealtime();
      return;
    }
    connectRealtime(session.token);
    const unsub = subscribeRealtime((event) => {
      if (event.type === 'period:updated') {
        loadBootstrap();
        notify(
          'info',
          `Status periode diperbarui oleh ${event.updatedByName}: Penginputan ${event.statusPenginputan === 'DIBUKA' ? 'Dibuka' : 'Ditutup'}.`
        );
      }
    });
    return () => {
      unsub();
    };
  }, [session?.token, session?.user.mustChangePassword, loadBootstrap, notify]);

  // Auto-open Quick Start guide once for teachers logging in for the first time
  useEffect(() => {
    if (!bootstrap || !session || session.user.mustChangePassword) return;
    const currentUser = bootstrap.user;
    if (quickStartCheckedUserRef.current === currentUser.id) return;
    quickStartCheckedUserRef.current = currentUser.id;

    if (currentUser.role !== 'ADMIN' && !currentUser.hasSeenQuickStart) {
      setQuickStartFirstTime(true);
      setQuickStartOpen(true);
    }
  }, [bootstrap, session]);

  const handleCloseQuickStart = useCallback(
    async (markAsSeen: boolean) => {
      setQuickStartOpen(false);
      setQuickStartFirstTime(false);
      const currentUser = bootstrap?.user || session?.user;
      if (markAsSeen && currentUser && !currentUser.hasSeenQuickStart) {
        try {
          const res = await apiFetch<{ user: TeacherUser }>('/api/auth/quick-start-seen', {
            method: 'POST',
          });
          setSession((prev) => (prev ? { ...prev, user: res.user } : prev));
          setBootstrap((prev) => (prev ? { ...prev, user: res.user } : prev));
        } catch {
          // Non-blocking: UI already dismissed
        }
      }
    },
    [bootstrap?.user, session?.user]
  );

  // Guard: Unauthenticated -> LoginPage
  if (!session) {
    return (
      <LoginPage
        sessionMessage={sessionMessage}
        onLoginSuccess={(newSession) => {
          setSessionMessage(null);
          setSession(newSession);
          setActivePage('dashboard');
        }}
      />
    );
  }

  // Guard: First-login mandatory password change
  if (session.user.mustChangePassword) {
    return (
      <ProfilePasswordView
        user={session.user}
        forced
        onUserUpdated={(updatedUser) => {
          setSession((prev) => (prev ? { ...prev, user: updatedUser } : prev));
        }}
        onNotify={notify}
      />
    );
  }

  const user = bootstrap?.user || session.user;
  const isAdmin = user.role === 'ADMIN';
  const isWaliKelas = user.waliKelasIds.length > 0;
  const currentPeriod =
    bootstrap?.periods.find((p) => p.id === selectedPeriodId) || bootstrap?.activePeriod;

  // Navigation structure based strictly on user role
  const mainNav: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'input-nilai', label: 'Input Nilai', icon: ClipboardList },
    { id: 'kktp', label: 'Pengaturan KKTP', icon: Sliders },
    { id: 'rekap-nilai', label: 'Rekap Nilai', icon: BookOpen },
  ];

  const homeroomNav: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> =
    isAdmin || isWaliKelas
      ? [
          { id: 'wali-kelas', label: 'Dashboard Wali Kelas', icon: UserCheck },
          { id: 'leger', label: 'Leger Nilai', icon: Table2 },
        ]
      : [];

  const adminNav: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> =
    isAdmin
      ? [
          { id: 'admin-guru', label: 'Akun Guru', icon: Users },
          { id: 'admin-siswa', label: 'Data Siswa', icon: GraduationCap },
          { id: 'admin-kurikulum', label: 'Kelas & Pembagian Mapel', icon: BookOpen },
          { id: 'admin-periode', label: 'Tahun & Semester', icon: Settings },
          { id: 'admin-sheets', label: 'Google Spreadsheet', icon: FileSpreadsheet },
          { id: 'admin-logs', label: 'Backup & Log', icon: Database },
        ]
      : [];

  const handleNavigate = (page: NavPage) => {
    // Client-side route protection mirroring server RBAC
    if (page.startsWith('admin-') && !isAdmin) return;
    if ((page === 'wali-kelas' || page === 'leger') && !isAdmin && !isWaliKelas) return;
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0F2547] text-slate-100">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
            {!crestError ? (
              <img
                src={SCHOOL_CREST_URL}
                alt="Lambang SMAS Kristen Amahai"
                referrerPolicy="no-referrer"
                onError={() => setCrestError(true)}
                className="h-full w-full object-contain"
              />
            ) : (
              <ShieldCheck className="h-5 w-5 text-[#0F2547]" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold tracking-tight text-white truncate">SIPENA</p>
            <p className="text-[11px] font-medium text-[#E7C873] truncate">SMAS Kristen Amahai</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-md p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div>
          <p className="mb-1.5 px-3 text-[11px] font-medium text-slate-400">Penilaian Akademik</p>
          <div className="space-y-0.5">
            {mainNav.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white/15 text-white'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#E7C873]' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {homeroomNav.length > 0 && (
          <div>
            <p className="mb-1.5 px-3 text-[11px] font-medium text-slate-400">Perwalian & Leger</p>
            <div className="space-y-0.5">
              {homeroomNav.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#E7C873]' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {adminNav.length > 0 && (
          <div>
            <p className="mb-1.5 px-3 text-[11px] font-medium text-slate-400">Administrasi Sekolah</p>
            <div className="space-y-0.5">
              {adminNav.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#E7C873]' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Bottom Quick Start, Profile & Logout */}
      <div className="border-t border-white/10 p-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            setQuickStartFirstTime(false);
            setQuickStartOpen(true);
            setMobileMenuOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/8 hover:text-white"
        >
          <HelpCircle className="h-4 w-4 shrink-0 text-[#E7C873]" />
          <span className="truncate">Panduan Cepat</span>
        </button>
        <button
          type="button"
          onClick={() => handleNavigate('profil')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
            activePage === 'profil'
              ? 'bg-white/15 text-white'
              : 'text-slate-300 hover:bg-white/8 hover:text-white'
          }`}
        >
          <UserCircle className="h-4 w-4 shrink-0 text-slate-400" />
          <span className="truncate">Profil</span>
        </button>
        <button
          type="button"
          onClick={() => handleLogout()}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-200 transition-colors hover:bg-red-500/15 hover:text-white"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Keluar (Logout)</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 max-w-[82vw] shadow-xl">{renderSidebarContent()}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden font-semibold text-slate-400 sm:inline whitespace-nowrap">
                SIPENA
              </span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {PAGE_LABELS[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {bootstrap && currentPeriod && (
              <select
                aria-label="Pilih Tahun Pelajaran dan Semester"
                value={currentPeriod.id}
                onChange={(e) => setSelectedPeriodId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#0F2547] focus:outline-none"
              >
                {bootstrap.periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.tahunPelajaran} · {p.semester}
                  </option>
                ))}
              </select>
            )}
            <div className="hidden text-right md:block">
              <p className="text-xs font-semibold text-slate-900 leading-tight">{user.name}</p>
              <p className="text-[11px] text-slate-500 leading-tight">
                {isAdmin ? 'Administrator' : isWaliKelas ? `Wali Kelas ${user.waliKelasNames.join(', ')}` : 'Guru Mapel'}
              </p>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {loadingBootstrap || !bootstrap || !currentPeriod ? (
            <div className="space-y-4 py-12 text-center text-sm text-slate-500">
              Memuat data akademik SMAS Kristen Amahai...
            </div>
          ) : (
            <>
              {activePage === 'dashboard' && (
                <TeacherDashboardView
                  user={user}
                  selectedPeriod={currentPeriod}
                  onOpenGradeInput={(classId, subjectId) => {
                    setGradeTarget({ classId, subjectId });
                    setActivePage('input-nilai');
                  }}
                  onOpenKktp={(classId, subjectId) => {
                    setKktpTarget({ classId, subjectId });
                    setActivePage('kktp');
                  }}
                  onOpenHomeroom={isWaliKelas || isAdmin ? () => setActivePage('wali-kelas') : undefined}
                />
              )}

              {activePage === 'input-nilai' && (
                <GradeInputView
                  user={user}
                  selectedPeriod={currentPeriod}
                  assignments={bootstrap.assignments}
                  initialClassId={gradeTarget.classId}
                  initialSubjectId={gradeTarget.subjectId}
                  mode="input"
                  onNotify={notify}
                />
              )}

              {activePage === 'rekap-nilai' && (
                <GradeInputView
                  user={user}
                  selectedPeriod={currentPeriod}
                  assignments={bootstrap.assignments}
                  initialClassId={gradeTarget.classId}
                  initialSubjectId={gradeTarget.subjectId}
                  mode="rekap"
                  onNotify={notify}
                />
              )}

              {activePage === 'kktp' && (
                <KktpSettingsView
                  user={user}
                  initialClassId={kktpTarget.classId}
                  initialSubjectId={kktpTarget.subjectId}
                  onNotify={notify}
                />
              )}

              {activePage === 'wali-kelas' && (isAdmin || isWaliKelas) && (
                <HomeroomDashboardView
                  user={user}
                  selectedPeriod={currentPeriod}
                  classes={bootstrap.classes}
                  onOpenLeger={(classId) => {
                    setLegerClassTarget(classId);
                    setActivePage('leger');
                  }}
                  onNotify={notify}
                />
              )}

              {activePage === 'leger' && (isAdmin || isWaliKelas) && (
                <LegerView
                  user={user}
                  periods={bootstrap.periods}
                  activePeriod={currentPeriod}
                  classes={bootstrap.classes}
                  initialClassId={legerClassTarget}
                  onNotify={notify}
                />
              )}

              {activePage === 'admin-guru' && isAdmin && (
                <AdminTeachersView
                  kepalaSekolah={bootstrap.activePeriod.kepalaSekolah}
                  nipKepalaSekolah={bootstrap.activePeriod.nipKepalaSekolah}
                  onDataChanged={loadBootstrap}
                  onNotify={notify}
                />
              )}

              {activePage === 'admin-siswa' && isAdmin && (
                <AdminStudentsView
                  classes={bootstrap.classes}
                  onDataChanged={loadBootstrap}
                  onNotify={notify}
                />
              )}

              {activePage === 'admin-kurikulum' && isAdmin && (
                <AdminCurriculumView
                  classes={bootstrap.classes}
                  subjects={bootstrap.subjects}
                  assignments={bootstrap.assignments}
                  onDataChanged={loadBootstrap}
                  onNotify={notify}
                />
              )}

              {(activePage === 'admin-periode' ||
                activePage === 'admin-sheets' ||
                activePage === 'admin-logs') &&
                isAdmin && (
                  <AdminSettingsSheetsView
                    periods={bootstrap.periods}
                    activePeriod={bootstrap.activePeriod}
                    sheetConfig={bootstrap.sheetConfig}
                    initialSection={
                      activePage === 'admin-sheets'
                        ? 'SPREADSHEET'
                        : activePage === 'admin-logs'
                          ? 'LOG'
                          : 'PERIODE'
                    }
                    onDataChanged={loadBootstrap}
                    onNotify={notify}
                  />
                )}

              {activePage === 'profil' && (
                <ProfilePasswordView
                  user={user}
                  onUserUpdated={(updated) => {
                    setSession((prev) => (prev ? { ...prev, user: updated } : prev));
                    loadBootstrap();
                  }}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* First-Login & On-Demand Quick Start Guide Modal */}
      <QuickStartModal
        open={quickStartOpen}
        user={user}
        isFirstTime={quickStartFirstTime}
        onClose={handleCloseQuickStart}
        onNavigateToInput={
          (user.assignments?.length ?? 0) > 0 || isAdmin
            ? () => {
                const firstAssign = user.assignments?.[0];
                if (firstAssign) {
                  setGradeTarget({
                    classId: firstAssign.classId,
                    subjectId: firstAssign.subjectId,
                  });
                }
                setActivePage('input-nilai');
              }
            : undefined
        }
      />

      {/* Toast Notifications */}
      <div className="no-print fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`rounded-lg border px-4 py-3 text-xs font-medium shadow-lg ${
              t.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : t.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-slate-200 bg-white text-slate-800'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
