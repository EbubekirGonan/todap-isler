export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Sunucu yanıtındaki { error } alanını okur; yoksa genel bir mesaj kullanır.
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  if (response.status === 204) {
    return undefined as T;
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
        ? data.error
        : 'İstek tamamlanamadı. Tekrar deneyin.';
    throw new ApiError(response.status, message);
  }
  return data as T;
}

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
};

export type NewUser = {
  name: string;
  email: string;
  phone: string;
  city: string;
  isAdmin: boolean;
};

export function createUser(user: NewUser): Promise<{ id: string }> {
  return request('/api/users', { method: 'POST', body: JSON.stringify(user) });
}

export async function listMemberCities(): Promise<string[]> {
  const data = await request<{ cities: string[] }>('/api/users/cities');
  return data.cities;
}

export type Member = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
  active: boolean;
  isAdmin: boolean;
};

export type MemberListItem = Member & { teams: { id: string; name: string }[] };

export type MemberTeam = {
  id: number;
  name: string;
  roleTitle: string | null;
  startedAt: string;
  endedAt: string | null;
};

export type MemberUpdate = {
  name: string;
  email: string;
  phone: string;
  city: string;
  isAdmin: boolean;
  active: boolean;
};

export type Profile = {
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
};

export type ProfileUpdate = {
  name: string;
  phone: string;
  city: string;
};

export async function getProfile(): Promise<Profile> {
  const data = await request<{ profile: Profile }>('/api/users/me');
  return data.profile;
}

export async function updateProfile(update: ProfileUpdate): Promise<Profile> {
  const data = await request<{ profile: Profile }>('/api/users/me', { method: 'PATCH', body: JSON.stringify(update) });
  return data.profile;
}

export async function listMembers(): Promise<MemberListItem[]> {
  const data = await request<{ members: MemberListItem[] }>('/api/users/members');
  return data.members;
}

export async function getMember(id: string): Promise<Member & { teams: MemberTeam[] }> {
  const data = await request<{ member: Member & { teams: MemberTeam[] } }>(`/api/users/members/${id}`);
  return data.member;
}

export function updateMember(id: string, update: MemberUpdate): Promise<void> {
  return request(`/api/users/members/${id}`, { method: 'PATCH', body: JSON.stringify(update) });
}

export type Team = {
  id: string;
  name: string;
  description: string | null;
  type: 'term' | 'ongoing';
  term_start: string | null;
  term_end: string | null;
  role_title: string | null;
};

export function requestLoginCode(email: string): Promise<void> {
  return request('/api/auth/request', { method: 'POST', body: JSON.stringify({ email }) });
}

export function verifyLoginLink(token: string): Promise<void> {
  return request('/api/auth/verify-link', { method: 'POST', body: JSON.stringify({ token }) });
}

export function verifyLoginCode(email: string, code: string): Promise<void> {
  return request('/api/auth/verify-code', { method: 'POST', body: JSON.stringify({ email, code }) });
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  try {
    const data = await request<{ user: CurrentUser }>('/api/auth/me');
    return data.user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function logout(): Promise<void> {
  return request('/api/auth/logout', { method: 'POST' });
}

export type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  city: string | null;
  location: string | null;
  allDay: boolean;
  repeatWeekly: boolean;
  startAt: string;
  endAt: string;
  seriesStartAt: string;
  seriesEndAt: string;
  createdBy: string;
  isMine: boolean;
};

export type CalendarEventInput = {
  title: string;
  description: string | null;
  city: string | null;
  location: string | null;
  date: string;
  startTime: string | null;
  endTime: string | null;
  allDay: boolean;
  repeatWeekly: boolean;
};

export async function listCalendarEvents(from: string, to: string): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({ from, to });
  const data = await request<{ events: CalendarEvent[] }>(`/api/events?${params.toString()}`);
  return data.events;
}

export async function listEventCities(): Promise<string[]> {
  const data = await request<{ cities: string[] }>('/api/events/cities');
  return data.cities;
}

export function createCalendarEvent(input: CalendarEventInput): Promise<{ id: string }> {
  return request('/api/events', { method: 'POST', body: JSON.stringify(input) });
}

export function updateCalendarEvent(id: string, input: CalendarEventInput): Promise<void> {
  return request(`/api/events/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteCalendarEvent(id: string): Promise<void> {
  return request(`/api/events/${id}`, { method: 'DELETE' });
}

export type SurveyQuestionType = 'single_choice' | 'multiple_choice' | 'short_text' | 'long_text' | 'rating';

export type SurveyQuestionInput = {
  prompt: string;
  type: SurveyQuestionType;
  options: string[];
};

export type NewSurvey = {
  title: string;
  description: string | null;
  isAnonymous: boolean;
  closesAt: string | null;
  questions: SurveyQuestionInput[];
};

export type SurveyListItem = {
  id: string;
  title: string;
  description: string | null;
  isAnonymous: boolean;
  createdAt: string;
  closesAt: string | null;
  createdBy: string;
  isMine: boolean;
  isClosed: boolean;
  hasResponded: boolean;
  responseCount: number | null;
};

export type SurveyQuestion = {
  id: string;
  prompt: string;
  type: SurveyQuestionType;
  options: Array<{ id: string; label: string }>;
};

export type SurveyAnswerInput = {
  questionId: string;
  selectedOptionIds?: string[];
  textValue?: string | null;
  ratingValue?: number | null;
};

export type SurveyAnswer = {
  questionId: string;
  textValue: string | null;
  ratingValue: number | null;
  selectedOptionIds: string[];
};

export type SurveyDetail = SurveyListItem & {
  createdById: string;
  canManage: boolean;
  canViewResults: boolean;
  questions: SurveyQuestion[];
  myAnswers: SurveyAnswer[];
};

export type SurveyResults = {
  responseCount: number;
  questions: Array<{
    id: string;
    prompt: string;
    type: SurveyQuestionType;
    options: Array<{ id: string; label: string; count: number }>;
    ratingAverage: number | null;
    ratingCounts: Array<{ value: number; count: number }>;
    textResponses: string[];
  }>;
  canSeeIndividualResponses: boolean;
  individualResponses: Array<{
    respondentName: string | null;
    answers: Array<{
      questionId: string;
      prompt: string;
      textValue: string | null;
      ratingValue: number | null;
      optionLabels: string[];
    }>;
  }>;
};

export async function listSurveys(): Promise<SurveyListItem[]> {
  const data = await request<{ surveys: SurveyListItem[] }>('/api/surveys');
  return data.surveys;
}

export async function getSurvey(id: string): Promise<SurveyDetail> {
  const data = await request<{ survey: SurveyDetail }>(`/api/surveys/${id}`);
  return data.survey;
}

export function createSurvey(input: NewSurvey): Promise<{ id: string }> {
  return request('/api/surveys', { method: 'POST', body: JSON.stringify(input) });
}

export function submitSurveyResponse(id: string, answers: SurveyAnswerInput[]): Promise<void> {
  return request(`/api/surveys/${id}/responses`, { method: 'POST', body: JSON.stringify({ answers }) });
}

export function closeSurvey(id: string): Promise<void> {
  return request(`/api/surveys/${id}/close`, { method: 'POST' });
}

export async function getSurveyResults(id: string): Promise<SurveyResults> {
  const data = await request<{ results: SurveyResults }>(`/api/surveys/${id}/results`);
  return data.results;
}

export type AnnouncementInput = {
  title: string;
  body: string;
  endsOn: string | null;
  isPinned: boolean;
};

export type AnnouncementSummary = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  endsOn: string | null;
  isPinned: boolean;
  archivedAt: string | null;
  isExpired: boolean;
  isArchived: boolean;
  createdBy: string;
  commentCount: number;
};

export type AnnouncementComment = {
  id: string;
  body: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
};

export type Announcement = AnnouncementSummary & {
  canComment: boolean;
  comments: AnnouncementComment[];
};

export async function listAnnouncements(archive = false): Promise<AnnouncementSummary[]> {
  const data = await request<{ announcements: AnnouncementSummary[] }>(
    archive ? '/api/announcements/archive' : '/api/announcements',
  );
  return data.announcements;
}

export async function getAnnouncement(id: string): Promise<Announcement> {
  const data = await request<{ announcement: Announcement }>(`/api/announcements/${id}`);
  return data.announcement;
}

export function createAnnouncement(input: AnnouncementInput): Promise<{ id: string }> {
  return request('/api/announcements', { method: 'POST', body: JSON.stringify(input) });
}

export function updateAnnouncement(id: string, input: AnnouncementInput): Promise<void> {
  return request(`/api/announcements/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function archiveAnnouncement(id: string): Promise<void> {
  return request(`/api/announcements/${id}/archive`, { method: 'POST' });
}

export function restoreAnnouncement(id: string): Promise<void> {
  return request(`/api/announcements/${id}/archive`, { method: 'DELETE' });
}

export function deleteAnnouncement(id: string): Promise<void> {
  return request(`/api/announcements/${id}`, { method: 'DELETE' });
}

export function createAnnouncementComment(id: string, body: string): Promise<{ id: string }> {
  return request(`/api/announcements/${id}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
}

export function updateAnnouncementComment(id: string, body: string): Promise<void> {
  return request(`/api/announcements/comments/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) });
}

export function deleteAnnouncementComment(id: string): Promise<void> {
  return request(`/api/announcements/comments/${id}`, { method: 'DELETE' });
}

export type ForumEntrySort = 'newest' | 'stars';

export type ForumTopicSummary = {
  id: string;
  title: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  entryCount: number;
  isMine: boolean;
  canManage: boolean;
};

export type ForumEntry = {
  id: string;
  body: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  starCount: number;
  isMine: boolean;
  isStarredByMe: boolean;
  canEdit: boolean;
  canDelete: boolean;
};

export type ForumTopic = Omit<ForumTopicSummary, 'entryCount'> & {
  sort: ForumEntrySort;
  entries: ForumEntry[];
};

export type StarredForumEntry = ForumEntry & {
  topicId: string;
  topicTitle: string;
};

export async function listForumTopics(): Promise<ForumTopicSummary[]> {
  const data = await request<{ topics: ForumTopicSummary[] }>('/api/forum/topics');
  return data.topics;
}

export async function getForumTopic(id: string, sort: ForumEntrySort): Promise<ForumTopic> {
  const params = new URLSearchParams({ sort });
  const data = await request<{ topic: ForumTopic }>(`/api/forum/topics/${id}?${params.toString()}`);
  return data.topic;
}

export async function listStarredForumEntries(): Promise<StarredForumEntry[]> {
  const data = await request<{ entries: StarredForumEntry[] }>('/api/forum/starred');
  return data.entries;
}

export function createForumTopic(title: string): Promise<{ id: string }> {
  return request('/api/forum/topics', { method: 'POST', body: JSON.stringify({ title }) });
}

export function updateForumTopic(id: string, title: string): Promise<void> {
  return request(`/api/forum/topics/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) });
}

export function deleteForumTopic(id: string): Promise<void> {
  return request(`/api/forum/topics/${id}`, { method: 'DELETE' });
}

export function createForumEntry(topicId: string, body: string): Promise<{ id: string }> {
  return request(`/api/forum/topics/${topicId}/entries`, { method: 'POST', body: JSON.stringify({ body }) });
}

export function updateForumEntry(id: string, body: string): Promise<void> {
  return request(`/api/forum/entries/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) });
}

export function deleteForumEntry(id: string): Promise<void> {
  return request(`/api/forum/entries/${id}`, { method: 'DELETE' });
}

export function starForumEntry(id: string): Promise<void> {
  return request(`/api/forum/entries/${id}/star`, { method: 'PUT' });
}

export function unstarForumEntry(id: string): Promise<void> {
  return request(`/api/forum/entries/${id}/star`, { method: 'DELETE' });
}

export function sendFeedback(message: string): Promise<{ message: string }> {
  return request('/api/feedback', { method: 'POST', body: JSON.stringify({ message }) });
}

export async function getMyTeams(): Promise<Team[]> {
  const data = await request<{ teams: Team[] }>('/api/teams/mine');
  return data.teams;
}

export type TeamMember = {
  userId: string;
  name: string;
  roleTitle: string | null;
  startedAt: string;
};

export type TeamProjectSummary = {
  id: string;
  name: string;
  status: string;
  dueDate: string | null;
};

// Ekip listesi ve detayı: kontenjan bilgisi ve katılım durumu dahil.
export type TeamSummary = {
  id: string;
  name: string;
  description: string | null;
  type: 'term' | 'ongoing';
  termStart: string | null;
  termEnd: string | null;
  requiredPeople: number;
  activeCount: number;
  openSlots: number;
  isMember: boolean;
  canJoin: boolean;
};

export type TeamDetail = TeamSummary & {
  members: TeamMember[];
  projects: TeamProjectSummary[];
};

export async function listTeams(): Promise<TeamSummary[]> {
  const data = await request<{ teams: TeamSummary[] }>('/api/teams');
  return data.teams;
}

export async function getTeam(teamId: string): Promise<TeamDetail> {
  const data = await request<{ team: TeamDetail }>(`/api/teams/${teamId}`);
  return data.team;
}

export function joinTeam(teamId: string): Promise<void> {
  return request(`/api/teams/${teamId}/join`, { method: 'POST' });
}

export function leaveTeam(teamId: string): Promise<void> {
  return request(`/api/teams/${teamId}/leave`, { method: 'POST' });
}

export type NewTeam = {
  name: string;
  description: string | null;
  type: 'term' | 'ongoing';
  termStart: string | null;
  termEnd: string | null;
  requiredPeople: number;
};

export function createTeam(input: NewTeam): Promise<{ id: string }> {
  return request('/api/teams', { method: 'POST', body: JSON.stringify(input) });
}

// Gönderilmeyen alanlar değişmez; yalnızca gönderilenler güncellenir.
export type TeamEdit = {
  name?: string;
  description?: string | null;
  requiredPeople?: number;
};

export async function updateTeam(teamId: string, edit: TeamEdit): Promise<TeamDetail> {
  const data = await request<{ team: TeamDetail }>(`/api/teams/${teamId}`, {
    method: 'PATCH',
    body: JSON.stringify(edit),
  });
  return data.team;
}

export function removeTeamMember(teamId: string, userId: string): Promise<void> {
  return request(`/api/teams/${teamId}/members/${userId}`, { method: 'DELETE' });
}

export type TeamMessage = {
  id: string;
  body: string;
  authorName: string;
  isMine: boolean;
  createdAt: string;
  updatedAt: string | null;
};

export type TeamMessagePage = {
  messages: TeamMessage[];
  hasMore: boolean;
};

// Mesajlar en yeni sayfadan başlar; `before` verilirse ondan daha eski mesajlar gelir.
export function listTeamMessages(teamId: string, before?: string): Promise<TeamMessagePage> {
  const params = before ? `?before=${before}` : '';
  return request<TeamMessagePage>(`/api/teams/${teamId}/messages${params}`);
}

export function postTeamMessage(teamId: string, body: string): Promise<{ id: string }> {
  return request(`/api/teams/${teamId}/messages`, { method: 'POST', body: JSON.stringify({ body }) });
}

export function updateTeamMessage(teamId: string, messageId: string, body: string): Promise<void> {
  return request(`/api/teams/${teamId}/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify({ body }) });
}

export function deleteTeamMessage(teamId: string, messageId: string): Promise<void> {
  return request(`/api/teams/${teamId}/messages/${messageId}`, { method: 'DELETE' });
}

export function removeTaskAssignment(taskId: string, userId: string): Promise<void> {
  return request(`/api/tasks/${taskId}/assignments/${userId}`, { method: 'DELETE' });
}

// Akış kaydı: görevler, faaliyetler, ekipler ve diğer uygulamalardaki içerik hareketleri.
export type FeedEntry = {
  kind:
    | 'task'
    | 'project'
    | 'team'
    | 'association_tile'
    | 'event'
    | 'survey'
    | 'forum_topic'
    | 'forum_entry'
    | 'announcement'
    | 'announcement_comment';
  entityId: string;
  entityName: string;
  action: string | null;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  userId: string;
  userName: string;
  createdAt: string;
};

export async function listFeed(before?: string): Promise<FeedEntry[]> {
  const params = new URLSearchParams({ limit: '50' });
  if (before) params.set('before', before);
  const data = await request<{ entries: FeedEntry[] }>(`/api/feed?${params.toString()}`);
  return data.entries;
}

export type TaskStatus = 'planning' | 'in_progress' | 'nearly_done' | 'done';

export type Assignment = {
  userId: string;
  name: string;
  role: 'owner' | 'support';
  source: string;
};

export type Task = {
  id: string;
  projectId: string | null;
  projectName: string | null;
  teamId: string | null;
  teamName: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  dueDate: string | null;
  targetDate: string | null;
  estimatedPeople: number;
  parentTaskId: string | null;
  parentTitle: string | null;
  teamOnly: boolean;
  city: string | null;
  // Ekip ve şehir kısıtlarına uygun kişiler katılabilir.
  canJoin: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
  assignments: Assignment[];
};

export type TaskComment = {
  id: string;
  body: string;
  created_at: string;
  author_name: string;
};

export type TaskHistoryEntry = {
  field: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  actor_name: string;
};

export type SubtaskSummary = {
  id: string;
  title: string;
  status: TaskStatus;
};

export type TaskDetail = Task & {
  comments: TaskComment[];
  history: TaskHistoryEntry[];
  subtasks: SubtaskSummary[];
};

export type UserOption = {
  id: string;
  name: string;
};

export type PoolScope = 'public' | 'mine-team';

export type NewTask = {
  title: string;
  description: string | null;
  projectId: string | null;
  teamId: string | null;
  teamOnly: boolean;
  city: string | null;
  estimatedPeople: number | null;
  dueDate: string | null;
  parentTaskId?: string | null;
};

export async function listMyTasks(): Promise<Task[]> {
  const data = await request<{ tasks: Task[] }>('/api/tasks/mine');
  return data.tasks;
}

export async function listPoolTasks(scope: PoolScope, search = ''): Promise<Task[]> {
  const params = new URLSearchParams({ scope });
  if (search.trim()) params.set('search', search.trim());
  const data = await request<{ tasks: Task[] }>(`/api/tasks/pool?${params.toString()}`);
  return data.tasks;
}

export async function getTask(taskId: string): Promise<TaskDetail> {
  const data = await request<{ task: TaskDetail }>(`/api/tasks/${taskId}`);
  return data.task;
}

export function createTask(input: NewTask): Promise<{ id: string }> {
  return request('/api/tasks', { method: 'POST', body: JSON.stringify(input) });
}

export function claimTask(taskId: string): Promise<void> {
  return request(`/api/tasks/${taskId}/claim`, { method: 'POST' });
}

export function supportTask(taskId: string): Promise<void> {
  return request(`/api/tasks/${taskId}/support`, { method: 'POST' });
}

export function releaseTask(taskId: string): Promise<void> {
  return request(`/api/tasks/${taskId}/release`, { method: 'POST' });
}

export type TaskPatch = {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  dueDate?: string | null;
  targetDate?: string | null;
  estimatedPeople?: number;
  projectId?: string | null;
  teamId?: string | null;
  teamOnly?: boolean;
  city?: string | null;
  parentTaskId?: string | null;
  completeSubtasks?: boolean;
};

export function updateTask(taskId: string, patch: TaskPatch): Promise<void> {
  return request(`/api/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function deleteTask(taskId: string): Promise<void> {
  return request(`/api/tasks/${taskId}`, { method: 'DELETE' });
}

export function assignTask(taskId: string, userId: string): Promise<void> {
  return request(`/api/tasks/${taskId}/assign`, { method: 'POST', body: JSON.stringify({ userId }) });
}

export function addTaskComment(taskId: string, body: string): Promise<void> {
  return request(`/api/tasks/${taskId}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
}

export async function listUsers(): Promise<UserOption[]> {
  const data = await request<{ users: UserOption[] }>('/api/users');
  return data.users;
}

export type TaskListScope = 'all' | 'public' | 'mine-team';

export type TaskListFilters = {
  scope: TaskListScope;
  includeDone: boolean;
  seeking: boolean;
  sort?: 'due' | 'changed';
  overdue?: boolean;
  search?: string;
};

export async function listAllTasks(filters: TaskListFilters): Promise<Task[]> {
  const params = new URLSearchParams({ scope: filters.scope });
  if (filters.includeDone) params.set('includeDone', 'true');
  if (filters.seeking) params.set('seeking', 'true');
  if (filters.sort === 'changed') params.set('sort', 'changed');
  if (filters.overdue) params.set('overdue', 'true');
  if (filters.search?.trim()) params.set('search', filters.search.trim());
  const data = await request<{ tasks: Task[] }>(`/api/tasks?${params.toString()}`);
  return data.tasks;
}

// Dernek kutucuğu: yönetici tanımlar; ekiplerden bağımsız bir başlık ve açıklama taşır.
export type AssociationTile = {
  id: string;
  title: string;
  description: string | null;
};

export type AssociationTileInput = {
  title: string;
  description: string | null;
};

export async function listAssociationTiles(): Promise<AssociationTile[]> {
  const data = await request<{ tiles: AssociationTile[] }>('/api/association/tiles');
  return data.tiles;
}

export function createAssociationTile(input: AssociationTileInput): Promise<void> {
  return request('/api/association/tiles', { method: 'POST', body: JSON.stringify(input) });
}

export function updateAssociationTile(tileId: string, input: AssociationTileInput): Promise<void> {
  return request(`/api/association/tiles/${tileId}`, { method: 'PATCH', body: JSON.stringify(input) });
}

// Ekip görevleri yalnızca üyelere açıktır; üye olmayan istekte sunucu 403 döner.
export async function listTeamTasks(teamId: string, includeDone: boolean): Promise<Task[]> {
  const params = includeDone ? '?includeDone=true' : '';
  const data = await request<{ tasks: Task[] }>(`/api/teams/${teamId}/tasks${params}`);
  return data.tasks;
}

export type NewAdminUser = {
  name: string;
  email: string;
  phone: string | null;
};

export function createAdminUser(input: NewAdminUser): Promise<{ id: string }> {
  return request('/api/admin/users', { method: 'POST', body: JSON.stringify(input) });
}

export type NewAdminTeam = {
  name: string;
  description: string | null;
  type: 'term' | 'ongoing';
  termStart: string | null;
  termEnd: string | null;
  requiredPeople: number;
};

export function createAdminTeam(input: NewAdminTeam): Promise<{ id: string }> {
  return request('/api/admin/teams', { method: 'POST', body: JSON.stringify(input) });
}

export function addAdminTeamMember(teamId: string, userId: string, roleTitle: string | null): Promise<void> {
  return request(`/api/admin/teams/${teamId}/members`, {
    method: 'POST',
    body: JSON.stringify({ userId, roleTitle }),
  });
}

export function removeAdminTeamMember(teamId: string, userId: string): Promise<void> {
  return request(`/api/admin/teams/${teamId}/members/${userId}`, { method: 'DELETE' });
}

export type ProjectProgress = {
  total: number;
  done: number;
  percent: number;
  openCount: number;
};

// Faaliyet (sunucuda proje olarak tutulur).
export type Project = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  startDate: string | null;
  dueDate: string | null;
  teams: { id: string; name: string }[];
  progress: ProjectProgress;
};

export type NewProject = {
  name: string;
  description: string | null;
  startDate: string | null;
  dueDate: string | null;
  teamIds: string[];
};

export async function listProjects(): Promise<Project[]> {
  const data = await request<{ projects: Project[] }>('/api/projects');
  return data.projects;
}

export async function listProjectTasks(projectId: string): Promise<Task[]> {
  const data = await request<{ tasks: Task[] }>(`/api/projects/${projectId}/tasks`);
  return data.tasks;
}

export function createProject(input: NewProject): Promise<{ id: string }> {
  return request('/api/projects', { method: 'POST', body: JSON.stringify(input) });
}

export function updateProject(projectId: string, input: { name: string; description: string | null }): Promise<void> {
  return request(`/api/projects/${projectId}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function linkProjectTeam(projectId: string, teamId: string): Promise<void> {
  return request(`/api/projects/${projectId}/teams`, { method: 'POST', body: JSON.stringify({ teamId }) });
}

export function unlinkProjectTeam(projectId: string, teamId: string): Promise<void> {
  return request(`/api/projects/${projectId}/teams/${teamId}`, { method: 'DELETE' });
}
