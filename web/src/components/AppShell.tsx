import { useCallback, useEffect, useRef, useState } from 'react';
import { getMyTeams, listProjects, listTeams, logout, type CurrentUser, type Project, type Team, type TeamSummary } from '../api';
import { AllTasksScreen } from './AllTasksScreen';
import { AdminScreen } from './AdminScreen';
import { AssociationScreen } from './AssociationScreen';
import { FeedScreen } from './FeedScreen';
import { FeedbackScreen } from './FeedbackScreen';
import { MyTasksScreen } from './MyTasksScreen';
import { PoolScreen } from './PoolScreen';
import { Profile } from './Profile';
import { ProjectsScreen } from './ProjectsScreen';
import { TabBar, type TabItem } from './TabBar';
import { TaskDetail } from './TaskDetail';
import { TaskForm } from './TaskForm';
import { TeamWorkspace } from './TeamWorkspace';
import { TeamsScreen } from './TeamsScreen';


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
  { key: 'feed', label: 'Akış' },
  { key: 'association', label: 'Dernek' },
];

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
  const [reloadKey, setReloadKey] = useState(0);
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [taskHistory, setTaskHistory] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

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
  const tabs = [...FIXED_TABS, ...(user.isAdmin ? [{ key: 'admin', label: 'Yönetim' }] : []), ...teamTabs, { key: 'feedback', label: 'Geri bildirim' }];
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
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col bg-slate-50">
      <header className="flex items-center justify-between bg-teal-700 px-4 py-3 text-white">
        <span className="text-lg font-bold">Todap</span>
        <div className="flex items-center gap-3 text-sm">
          <span className="max-w-[10rem] truncate">{user.name}</span>
          <div ref={accountMenuRef} className="relative">
            <button type="button" aria-label="Hesap menüsü" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((open) => !open)} className="rounded-md bg-white/15 px-3 py-1 text-xl leading-none font-medium">
              ⋮
            </button>
            {accountMenuOpen && (
              <div role="menu" className="absolute right-0 z-30 mt-1 w-40 rounded-md bg-white py-1 text-slate-800 shadow-lg ring-1 ring-slate-200">
                <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); setProfileOpen(true); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Profil</button>
                <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); void handleLogout(); }} className="block w-full px-3 py-2 text-left hover:bg-slate-100">Çıkış yap</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <TabBar tabs={tabs} activeKey={activeKey} onSelect={setActiveKey} />
      {teamsError && (
        <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-800">
          {teamsError}
        </p>
      )}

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
        {activeKey === 'feed' && (
          <FeedScreen key={reloadKey} reloadKey={reloadKey} onOpenTask={openTaskFromList} />
        )}
        {activeKey === 'association' && <AssociationScreen isAdmin={user.isAdmin} />}
        {activeKey === 'admin' && user.isAdmin && <AdminScreen />}
        {activeKey === 'feedback' && <FeedbackScreen />}
        {activeTeam && (
          <TeamWorkspace
            key={activeTeam.id}
            team={activeTeam}
            reloadKey={reloadKey}
            onOpenTask={openTaskFromList}
          />
        )}
      </main>

      {showsTaskActions && (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="fixed right-[max(1rem,calc((100vw-48rem)/2+1rem))] bottom-[max(1.25rem,env(safe-area-inset-bottom))] rounded-full bg-teal-700 px-5 py-3 font-semibold text-white shadow-lg"
        >
          + İş ekle
        </button>
      )}

      {openTask && (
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

      {creating && (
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
    </div>
  );
}
