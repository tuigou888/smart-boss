const TOKEN_KEY = 'smartboss.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string | null) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

export async function request<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(path, {
    method: opts.method ?? 'GET',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error ?? '请求失败');
  return data as T;
}

export const api = {
  register: (body: { email: string; name: string; password: string }) =>
    request<{ token: string; user: any }>('/api/auth/register', { method: 'POST', body }),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: any }>('/api/auth/login', { method: 'POST', body }),
  me: () => request<{ user: any }>('/api/auth/me'),

  projects: () => request<{ projects: any[]; private: any[]; shared: any[] }>('/api/projects'),
  decompose: (body: { goal: string; context?: string; deadline?: string }) =>
    request<{ plan: any }>('/api/projects/decompose', { method: 'POST', body }),
  createProject: (body: any) => request<{ id: string; plan: any; detail: any }>('/api/projects', { method: 'POST', body }),
  project: (id: string) => request<any>(`/api/projects/${id}`),
  updateProject: (id: string, body: any) => request<any>(`/api/projects/${id}`, { method: 'PATCH', body }),
  deleteProject: (id: string) => request<{ ok: true }>(`/api/projects/${id}`, { method: 'DELETE' }),

  addMember: (id: string, body: { email: string; role: string }) =>
    request<any>(`/api/projects/${id}/members`, { method: 'POST', body }),
  cancelInvite: (id: string, inviteId: string) =>
    request<{ ok: true }>(`/api/projects/${id}/invites/${inviteId}`, { method: 'DELETE' }),
  removeMember: (id: string, userId: string) =>
    request<{ ok: true }>(`/api/projects/${id}/members/${userId}`, { method: 'DELETE' }),

  addStage: (id: string, body: any) => request<any>(`/api/projects/${id}/stages`, { method: 'POST', body }),
  updateStage: (id: string, stageId: string, body: any) =>
    request<any>(`/api/projects/${id}/stages/${stageId}`, { method: 'PATCH', body }),
  deleteStage: (id: string, stageId: string) =>
    request<{ ok: true }>(`/api/projects/${id}/stages/${stageId}`, { method: 'DELETE' }),

  addTask: (id: string, stageId: string, body: any) =>
    request<any>(`/api/projects/${id}/stages/${stageId}/tasks`, { method: 'POST', body }),
  updateTask: (id: string, taskId: string, body: any) =>
    request<any>(`/api/projects/${id}/tasks/${taskId}`, { method: 'PATCH', body }),
  deleteTask: (id: string, taskId: string) =>
    request<{ ok: true }>(`/api/projects/${id}/tasks/${taskId}`, { method: 'DELETE' }),

  addNote: (id: string, body: any) => request<any>(`/api/projects/${id}/notes`, { method: 'POST', body }),

  replan: (id: string, instruction: string) =>
    request<{ summary: string; source: string; changes: string[]; detail: any }>(`/api/projects/${id}/ai/replan`, {
      method: 'POST',
      body: { instruction },
    }),
  advise: (id: string) => request<{ advice: any }>(`/api/projects/${id}/ai/advise`, { method: 'POST' }),

  nudge: (id: string, body: { toUserId: string; message: string }) =>
    request<{ ok: true }>(`/api/projects/${id}/nudges`, { method: 'POST', body }),
  handover: (id: string, body: any) =>
    request<{ ok: true }>(`/api/projects/${id}/handovers`, { method: 'POST', body }),

  inbox: () => request<any>('/api/inbox'),
  createReminder: (body: any) => request<{ id: string }>('/api/reminders', { method: 'POST', body }),
  updateReminder: (id: string, status: string) =>
    request<{ ok: true }>(`/api/reminders/${id}`, { method: 'PATCH', body: { status } }),
  ackNudge: (id: string) => request<{ ok: true }>(`/api/nudges/${id}/ack`, { method: 'POST' }),
  respondHandover: (id: string, accept: boolean) =>
    request<{ ok: true }>(`/api/handovers/${id}/respond`, { method: 'POST', body: { accept } }),

  voice: (text: string) => request<{ reply: string; action: any; result: any; source: string }>('/api/voice/command', {
    method: 'POST',
    body: { text },
  }),
};
