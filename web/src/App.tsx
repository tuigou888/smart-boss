import { useEffect, useState } from 'react';
import { Bell, LayoutGrid, LogOut, Plus, Sparkles } from 'lucide-react';
import { api } from './api';
import { Backdrop } from './components/Backdrop';
import { ThemeSwitch } from './components/ThemeSwitch';
import { VoiceButton } from './components/VoiceButton';
import { AuthPage } from './pages/AuthPage';
import { Dashboard } from './pages/Dashboard';
import { Inbox } from './pages/Inbox';
import { NewProject } from './pages/NewProject';
import { ProjectDetail } from './pages/ProjectDetail';
import { AppProvider, useApp } from './store';

type View = { name: 'dashboard' } | { name: 'new' } | { name: 'inbox' } | { name: 'project'; id: string };

function useClock() {
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }));
  useEffect(() => {
    const timer = setInterval(
      () => setClock(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })),
      30_000,
    );
    return () => clearInterval(timer);
  }, []);
  return clock;
}

function Shell() {
  const { user, loading, version, toasts, dismissToast, logout } = useApp();
  const [view, setView] = useState<View>({ name: 'dashboard' });
  const [unread, setUnread] = useState(0);
  const clock = useClock();

  useEffect(() => {
    if (!user) return;
    api
      .inbox()
      .then((res) => setUnread(res.unread))
      .catch(() => {});
  }, [user, version]);

  if (loading) return <div className="p-8 text-sm text-muted">加载中…</div>;
  if (!user) return <AuthPage />;

  const openProject = (id: string) => setView({ name: 'project', id });
  const navItems: { view: View; label: string; icon: typeof LayoutGrid; badge?: number }[] = [
    { view: { name: 'dashboard' }, label: '事项', icon: LayoutGrid },
    { view: { name: 'inbox' }, label: '收件箱', icon: Bell, badge: unread },
  ];

  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-30 topbar border-b">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-4">
          <button onClick={() => setView({ name: 'dashboard' })} className="flex items-center gap-2">
            <div className="core h-8 w-8">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="display font-semibold text-sm hidden sm:inline">SMART BOSS</span>
          </button>

          <nav className="hidden md:flex items-center gap-1 ml-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view.name === item.view.name;
              return (
                <button
                  key={item.view.name}
                  onClick={() => setView(item.view)}
                  className={`relative inline-flex items-center gap-2 px-3 py-1.5 text-sm ${
                    active ? 'btn-tonal' : 'btn-ghost'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                  {item.badge ? (
                    <span className="num text-[10px] px-1.5 py-0.5 badge font-medium">{item.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex-1" />

          <div className="hidden lg:flex items-center gap-2 text-[11px] text-muted">
            <span className="live-dot" />
            <span>管家在线</span>
            <span className="display text-ink-text">{clock}</span>
          </div>

          <button
            onClick={() => setView({ name: 'new' })}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-sm btn-line"
          >
            <Plus className="h-4 w-4" /> 新建
          </button>

          <ThemeSwitch />

          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-vivid/15 border border-vivid/30 grid place-items-center text-xs text-accent">
              {user.name.slice(0, 1)}
            </div>
            <span className="text-sm hidden sm:inline">{user.name}</span>
            <button onClick={logout} className="p-2 btn-line btn-warn" title="退出登录">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6 pb-24 md:pb-10">
        {view.name === 'dashboard' && <Dashboard onOpen={openProject} onNew={() => setView({ name: 'new' })} />}
        {view.name === 'new' && (
          <NewProject onBack={() => setView({ name: 'dashboard' })} onDone={openProject} />
        )}
        {view.name === 'inbox' && <Inbox onOpen={openProject} />}
        {view.name === 'project' && (
          <ProjectDetail
            id={view.id}
            onBack={() => setView({ name: 'dashboard' })}
            onDeleted={() => setView({ name: 'dashboard' })}
          />
        )}
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 tabbar border-t">
        <div className="grid grid-cols-3 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view.name === item.view.name;
            return (
              <button
                key={item.view.name}
                onClick={() => setView(item.view)}
                className={`relative flex flex-col items-center justify-center gap-1 text-xs ${
                  active ? 'text-accent' : 'text-muted'
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.label}
                {item.badge ? (
                  <span className="num absolute top-2 right-8 text-[10px] px-1.5 badge">{item.badge}</span>
                ) : null}
              </button>
            );
          })}
          <button
            onClick={() => setView({ name: 'new' })}
            className={`flex flex-col items-center justify-center gap-1 text-xs ${
              view.name === 'new' ? 'text-accent' : 'text-muted'
            }`}
          >
            <Plus className="h-5 w-5" />
            新建
          </button>
        </div>
      </nav>

      <div className="fixed top-16 right-4 z-40 space-y-2 w-80 max-w-[calc(100vw-2rem)]">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            onClick={() => {
              if (toast.projectId) openProject(toast.projectId);
              dismissToast(toast.id);
            }}
            className={`panel holo p-3 cursor-pointer border ${
              toast.kind === 'reminder' ? 'border-amber/40' : toast.kind === 'ai' ? 'border-vivid/40' : 'hairline'
            }`}
          >
            <div className="text-sm font-medium">{toast.title}</div>
            {toast.body && <div className="text-xs text-muted mt-0.5 line-clamp-2">{toast.body}</div>}
          </div>
        ))}
      </div>

      <VoiceButton onOpenProject={openProject} />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Backdrop />
      <Shell />
    </AppProvider>
  );
}
