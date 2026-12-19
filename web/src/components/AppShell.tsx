import { useCallback, useEffect, useRef, useState } from 'react';
import { runBackHandler } from '../backNavigation';
import { getMyTeams, listProjects, listTeams, logout, type CurrentUser, type Project, type Team, type TeamSummary } from '../api';
import { AllTasksScreen } from './AllTasksScreen';
import { AdminScreen } from './AdminScreen';
import { AnnouncementsScreen } from './AnnouncementsScreen';
import { AssociationScreen } from './AssociationScreen';
import { CalendarScreen } from './CalendarScreen';
import { FeedScreen } from './FeedScreen';
import { FeedbackDialog } from './FeedbackDialog';
import { ForumScreen } from './ForumScreen';
import { MyTasksScreen } from './MyTasksScreen';
import { PoolScreen } from './PoolScreen';
import { Profile } from './Profile';
import { ProjectsScreen } from './ProjectsScreen';
import { SurveyScreen } from './SurveyScreen';
import { TabBar, type TabItem } from './TabBar';
import { TaskDetail } from './TaskDetail';
import { TaskForm } from './TaskForm';
import { TeamWorkspace } from './TeamWorkspace';
import { TeamsScreen } from './TeamsScreen';
import { useConfirm } from './useConfirm';


type Props = {
  user: CurrentUser;
  onUserUpdated: (user: CurrentUser) => void;
  onSignedOut: () => void;
};

const FIXED_TABS: TabItem[] = [
  { key: 'mine', label: 'İşlerim' },
  { key: 'pool', label: 'Havuz' },
  { key: 'projects', label: 'Faaliyetler' },
  { key: 'tasks', label: 'Tüm İşler' },
  { key: 'teams', label: 'Ekipler' },
];

type AppSection = 'launcher' | 'work' | 'calendar' | 'survey' | 'forum' | 'announcements' | 'activity' | 'association' | 'admin';

function WorkAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M8 3h8v4H8zM8 12h8M8 16h5" />
    </svg>
  );
}

function CalendarAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" />
    </svg>
  );
}

function SurveyAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 9h10M7 13h3M7 17h.01M14 13l1.5 1.5L18 12" />
    </svg>
  );
}

function AdminAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6m3-3h-6" />
    </svg>
  );
}

function ForumAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-5.5A7.5 7.5 0 1 1 20 11.5ZM8 10h8M8 14h5" />
    </svg>
  );
}

function AnnouncementsAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 11v2a2 2 0 0 0 2 2h2l9 5V4l-9 5H5a2 2 0 0 0-2 2ZM7 15l1.5 5H12l-2-4.17M16 9a4 4 0 0 1 0 6" />
    </svg>
  );
}

function AssociationAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M8 10h.01M16 10h.01" />
    </svg>
  );
}

function ActivityAppIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 19V5m0 14h16M7 15l4-4 3 2 5-6" />
      <circle cx="7" cy="15" r="1" />
      <circle cx="11" cy="11" r="1" />
      <circle cx="14" cy="13" r="1" />
      <circle cx="19" cy="7" r="1" />
    </svg>
  );
}

const APP_ITEMS = [
  { key: 'work', label: 'İşler', Icon: WorkAppIcon, iconStyle: 'bg-teal-700 text-white' },
  { key: 'calendar', label: 'Takvim', Icon: CalendarAppIcon, iconStyle: 'bg-amber-500 text-white' },
  { key: 'survey', label: 'Anket', Icon: SurveyAppIcon, iconStyle: 'bg-violet-600 text-white' },
  { key: 'forum', label: 'Forum', Icon: ForumAppIcon, iconStyle: 'bg-indigo-700 text-white' },
  { key: 'announcements', label: 'Duyurular', Icon: AnnouncementsAppIcon, iconStyle: 'bg-rose-600 text-white' },
  { key: 'activity', label: 'Akış', Icon: ActivityAppIcon, iconStyle: 'bg-sky-700 text-white' },
  { key: 'association', label: 'Dernek', Icon: AssociationAppIcon, iconStyle: 'bg-cyan-700 text-white' },
] as const;

// Yönetici tüm ekiplerin sayfasını salt okuma açabilir; sekme için bu liste Team biçimine çevrilir.
function summaryToTeam(team: TeamSummary): Team {
  return {
    id: team.id,
    name: team.name,
    description: team.description,
    type: team.type,
    term_start: team.termStart,
    term_end: team.termEnd,
    role_title: null,
  };
}

export function AppShell({ user, onUserUpdated, onSignedOut }: Props) {
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [allTeams, setAllTeams] = useState<Team[] | null>(null);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState('mine');
  const [appSection, setAppSection] = useState<AppSection>('launcher');
  const [reloadKey, setReloadKey] = useState(0);
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [taskHistory, setTaskHistory] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [exitHint, setExitHint] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const navigationStateRef = useRef({ appSection, accountMenuOpen });
  const exitPromptOpenRef = useRef(false);
  const exitConfirmedRef = useRef(false);
  const { confirm, confirmDialog } = useConfirm();
  navigationStateRef.current = { appSection, accountMenuOpen };

  useEffect(() => {
    const pushBackEntry = () => window.history.pushState({ todapBackEntry: true }, '', window.location.href);
    pushBackEntry();

    function handlePopState() {
      if (exitConfirmedRef.current) return;
      if (runBackHandler()) {
        pushBackEntry();
        return;
      }

      const currentNavigation = navigationStateRef.current;
      if (currentNavigation.accountMenuOpen) {
        setAccountMenuOpen(false);
      } else if (currentNavigation.appSection !== 'launcher') {
        setAppSection('launcher');
      } else if (!exitPromptOpenRef.current) {
        exitPromptOpenRef.current = true;
        pushBackEntry();
        void confirm({
          title: 'Uygulamadan çıkılsın mı?',
          message: 'Todap uygulamasından çıkmak istiyor musunuz?',
          confirmLabel: 'Çık',
          cancelLabel: 'Uygulamada kal',
          danger: true,
        }).then((confirmed) => {
          exitPromptOpenRef.current = false;
          if (!confirmed) return;

          exitConfirmedRef.current = true;
          if (window.history.length > 2) {
            window.history.go(-2);
          } else {
            window.history.back();
            setExitHint(true);
          }
        });
        return;
      }

      pushBackEntry();
    }

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [confirm]);

  function resumeBackHandling() {
    if (!exitConfirmedRef.current) return;
    exitConfirmedRef.current = false;
    setExitHint(false);
    window.history.pushState({ todapBackEntry: true }, '', window.location.href);
  }

  useEffect(() => {
    if (!accountMenuOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) setAccountMenuOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
        event.stopPropagation();
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [accountMenuOpen]);

  // Ekip sekmeleri üyeliğe göre oluşur; yönetici için tüm ekipler listelenir. Tüm ekipler faaliyete ekip bağlamada da kullanılır.
  const loadTeams = useCallback(() => {
    getMyTeams()
      .then((list) => {
        setTeams(list);
        setTeamsError(null);
      })
      .catch(() => setTeamsError('Ekipler yüklenemedi.'));
    listTeams()
      .then((list) => setAllTeams(list.map(summaryToTeam)))
      .catch(() => setTeamsError('Ekipler yüklenemedi.'));
  }, []);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  // Yeni iş formundaki faaliyet seçici için; faaliyet değişince yeniden okunur.
  useEffect(() => {
    listProjects()
      .then(setProjects)
      .catch(() => setProjects([]));
  }, [reloadKey]);

  const tabTeams = user.isAdmin ? allTeams : teams;
  // Görev ve faaliyet formlarında yönetici tüm ekipleri, diğer kullanıcılar yalnızca üye olduğu ekipleri görür.
  const formTeams = (user.isAdmin ? allTeams : teams) ?? [];
  const teamTabs: TabItem[] = (tabTeams ?? []).map((team) => ({ key: `team:${team.id}`, label: team.name }));
  const tabs = [...FIXED_TABS, ...teamTabs];
  const appItems = user.isAdmin
    ? [...APP_ITEMS, { key: 'admin' as const, label: 'Yönetim', Icon: AdminAppIcon, iconStyle: 'bg-slate-700 text-white' }]
    : APP_ITEMS;
  const activeTeam = tabTeams?.find((team) => `team:${team.id}` === activeKey) ?? null;
  const showsTaskActions = activeKey === 'mine' || activeKey === 'pool';

  function refreshLists() {
    setReloadKey((value) => value + 1);
    loadTeams();
  }

  function openTaskFromList(taskId: string) {
    setTaskHistory([]);
    setOpenTask(taskId);
  }

  function openTaskFromFeed(taskId: string) {
    setAppSection('work');
    setActiveKey('tasks');
    openTaskFromList(taskId);
  }

  function openSubtask(taskId: string) {
    if (openTask) setTaskHistory((history) => [...history, openTask]);
    setOpenTask(taskId);
  }

  function goBackToPreviousTask() {
    const previousTaskId = taskHistory.at(-1);
    if (!previousTaskId) return;
    setTaskHistory((history) => history.slice(0, -1));
    setOpenTask(previousTaskId);
  }

  function closeTaskDetails() {
    setOpenTask(null);
    setTaskHistory([]);
  }

  async function handleLogout() {
    try {
      await logout();
    } finally {
      onSignedOut();
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col bg-slate-50" onClickCapture={resumeBackHandling}>
      <header className="flex items-center justify-between bg-teal-700 px-4 py-3 text-white">
        <div className="flex min-w-0 items-center gap-3">
          {appSection === 'launcher' ? (
            <span className="text-lg font-bold">Todap</span>
          ) : (
            <>
              <button
                type="button"
                aria-label="Uygulamalara dön"
                onClick={() => setAppSection('launcher')}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="size-6">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <span className="truncate text-lg font-bold">
                {appSection === 'work'
                  ? 'İşler'
                  : appSection === 'calendar'
                    ? 'Takvim'
                    : appSection === 'survey'
                      ? 'Anket'
                      : appSection === 'forum'
                        ? 'Forum'
                        : appSection === 'announcements'
                          ? 'Duyurular'
                        : appSection === 'activity'
                          ? 'Akış'
                          : appSection === 'association'
                            ? 'Dernek'
                        : 'Yönetim'}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center text-sm">
          <div ref={accountMenuRef} className="relative">
            <button type="button" aria-label="Hesap ve diğer işlemler menüsü" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((open) => !open)} className="rounded-md bg-white/15 px-3 py-1 text-xl leading-none font-medium">
              ⋮
            </button>
            {accountMenuOpen && (
              <div role="menu" className="absolute right-0 z-30 mt-1 w-40 rounded-md bg-white py-1 text-slate-800 shadow-lg ring-1 ring-slate-200">
                <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); setProfileOpen(true); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Profil</button>
                <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); setFeedbackOpen(true); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Geri bildirim gönder</button>
                <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); void handleLogout(); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Çıkış yap</button>
              </div>
            )}
          </div>
        </div>
      </header>

      {appSection === 'work' && <TabBar tabs={tabs} activeKey={activeKey} onSelect={setActiveKey} />}
      {appSection === 'work' && teamsError && (
        <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-800">
          {teamsError}
        </p>
      )}

      {appSection === 'launcher' ? (
        <main className="flex-1 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
          <div className="grid grid-cols-3 gap-3 sm:gap-4" aria-label="Uygulama listesi">
            {appItems.map(({ key, label, Icon, iconStyle }) => (
              <button
                key={key}
                type="button"
                onClick={() => setAppSection(key)}
                className="flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                <span className={`grid size-16 place-items-center rounded-2xl shadow-sm ${iconStyle}`}>
                  <Icon />
                </span>
                <span className="text-sm font-semibold text-slate-800">{label}</span>
              </button>
            ))}
          </div>
        </main>
      ) : appSection === 'admin' && user.isAdmin ? (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          <AdminScreen />
        </main>
      ) : appSection === 'survey' ? (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          <SurveyScreen />
        </main>
      ) : appSection === 'forum' ? (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          <ForumScreen />
        </main>
      ) : appSection === 'announcements' ? (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          <AnnouncementsScreen isAdmin={user.isAdmin} />
        </main>
      ) : appSection === 'activity' ? (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          <FeedScreen key={reloadKey} reloadKey={reloadKey} onOpenTask={openTaskFromFeed} />
        </main>
      ) : appSection === 'association' ? (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          <AssociationScreen isAdmin={user.isAdmin} />
        </main>
      ) : appSection === 'calendar' ? (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          <CalendarScreen isAdmin={user.isAdmin} cityReloadKey={reloadKey} />
        </main>
      ) : (
        <main className="flex-1 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5">
          {activeKey === 'mine' && (
            <MyTasksScreen reloadKey={reloadKey} onOpenTask={openTaskFromList} />
          )}
          {activeKey === 'pool' && (
            <PoolScreen
              reloadKey={reloadKey}
              onOpenTask={openTaskFromList}
              onChanged={refreshLists}
            />
          )}
          {activeKey === 'projects' && (
            <ProjectsScreen
              reloadKey={reloadKey}
              teams={formTeams}
              allTeams={formTeams}
              onOpenTask={openTaskFromList}
              onChanged={refreshLists}
            />
          )}
          {activeKey === 'tasks' && (
            <AllTasksScreen reloadKey={reloadKey} onOpenTask={openTaskFromList} />
          )}
          {activeKey === 'teams' && (
            <TeamsScreen reloadKey={reloadKey} isAdmin={user.isAdmin} onChanged={refreshLists} />
          )}
          {activeTeam && (
            <TeamWorkspace
              key={activeTeam.id}
              team={activeTeam}
              reloadKey={reloadKey}
              onOpenTask={openTaskFromList}
            />
          )}
        </main>
      )}

      {appSection === 'work' && showsTaskActions && (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="fixed right-[max(1rem,calc((100vw-48rem)/2+1rem))] bottom-[max(1.25rem,env(safe-area-inset-bottom))] rounded-full bg-teal-700 px-5 py-3 font-semibold text-white shadow-lg"
        >
          + İş ekle
        </button>
      )}

      {appSection === 'work' && openTask && (
        <TaskDetail
          key={openTask}
          taskId={openTask}
          currentUserId={user.id}
          isAdmin={user.isAdmin}
          teams={formTeams}
          projects={projects}
          onClose={closeTaskDetails}
          canGoBack={taskHistory.length > 0}
          onBack={goBackToPreviousTask}
          onOpenTask={openSubtask}
          onChanged={refreshLists}
        />
      )}

      {appSection === 'work' && creating && (
        <TaskForm
          teams={formTeams}
          projects={projects}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            refreshLists();
          }}
        />
      )}
      {profileOpen && (
        <Profile
          onClose={() => setProfileOpen(false)}
          onSaved={(profile) => {
            onUserUpdated({ ...user, name: profile.name, email: profile.email });
            refreshLists();
          }}
        />
      )}
      {feedbackOpen && <FeedbackDialog onClose={() => setFeedbackOpen(false)} />}
      {exitHint && (
        <p role="status" className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm rounded-lg bg-slate-900 px-4 py-3 text-center text-sm text-white shadow-lg">
          Uygulamayı kapatmak için geri tuşuna tekrar basın.
        </p>
      )}
      {confirmDialog}
    </div>
  );
}
