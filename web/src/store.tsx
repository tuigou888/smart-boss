import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, getToken, setToken } from './api';
import type { User } from './types';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  kind: 'info' | 'ai' | 'reminder';
  projectId?: string;
}

interface AppValue {
  user: User | null;
  loading: boolean;
  version: number;
  toasts: Toast[];
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  pushToast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
}

const AppContext = createContext<AppValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const pushToast = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 8000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!user || !token) return;

    let socket: WebSocket | null = null;
    let retry = 0;
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?token=${token}`);
      socket.onopen = () => {
        retry = 0;
      };
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === 'project_changed') setVersion((v) => v + 1);
        if (message.type === 'notification') {
          pushToast({
            kind: message.payload.kind === 'ai' ? 'ai' : 'info',
            title: message.payload.title,
            body: message.payload.body,
            projectId: message.payload.projectId,
          });
          setVersion((v) => v + 1);
        }
        if (message.type === 'reminder') {
          pushToast({ kind: 'reminder', title: '到点提醒', body: message.payload.message, projectId: message.payload.projectId });
          setVersion((v) => v + 1);
        }
      };
      socket.onclose = () => {
        if (closed) return;
        retry = Math.min(retry + 1, 6);
        timer = setTimeout(connect, 1000 * 2 ** retry);
      };
    };

    connect();
    const ping = setInterval(() => socket?.readyState === WebSocket.OPEN && socket.send('ping'), 25_000);

    return () => {
      closed = true;
      clearInterval(ping);
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }, [user, pushToast]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setToken(res.token);
    setUser(res.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await api.register({ name, email, password });
    setToken(res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo<AppValue>(
    () => ({ user, loading, version, toasts, login, register, logout, pushToast, dismissToast }),
    [user, loading, version, toasts, login, register, logout, pushToast, dismissToast],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
