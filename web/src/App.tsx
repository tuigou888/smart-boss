import { useEffect, useState } from 'react';
import { Bell, LayoutGrid, LogOut, Plus, Sparkles } from 'lucide-react';
import { api } from './api';
import { VoiceButton } from './components/VoiceButton';
import { AuthPage } from './pages/AuthPage';
import { Dashboard } from './pages/Dashboard';
import { Inbox } from './pages/Inbox';
import { NewProject } from './pages/NewProject';
import { ProjectDetail } from './pages/ProjectDetail';
import { AppProvider, useApp } from './store';

type View = { name: 'dashboard' } | { name: 'new' } | { name: 'inbox' } | { name: 'project'; id: string };

function Shell() {
  const { user, loading, version, toasts, dismissToast, logout } = useApp();
  const [view, setView] = useState<View>({ name: 'dashboard' });
  const [unread, setUnread] = useState(0);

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
      <header className="sticky top-0 z-30 backdrop-blur bg-ink/80 border-b hairline">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-4">
          <button onClick={() => setView({ name: 'dashboard' })} className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-cyan/15 border border-cyan/40 grid place-items-center">
              <Sparkles className="h-4 w-4 text-cyan" />
            </div>
            <span className="font-semibold tracking-wide text-sm hidden sm:inline">SMART BOSS</span>
          </button>

          <nav className="hidden md:flex items-center gap-1 ml-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view.name === item.view.name;
              return (
                <button
                  key={item.view.name}
                  onClick={() => setView(item.view)}
                  className={`relative inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition ${
                    active ? 'bg-cyan/15 text-cyan' : 'text-muted hover:text-ink-text'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                  {item.badge ? (
                    <span className="num text-[10px] px-1.5 py-0.5 rounded-full bg-cyan text-ink font-medium">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex-1" />

          <button
            onClick={() => setView({ name: 'new' })}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border hairline text-sm text-muted hover:text-cyan hover:border-cyan/40"
          >
            <Plus className="h-4 w-4" /> 新建
          </button>

          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-cyan/15 border border-cyan/30 grid place-items-center text-xs text-cyan">
              {user.name.slice(0, 1)}
            </div>
            <span className="text-sm hidden sm:inline">{user.name}</span>
            <button onClick={logout} className="p-2 rounded-lg text-muted hover:text-amber" title="退出登录">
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

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-ink/90 backdrop-blur border-t hairline">
        <div className="grid grid-cols-3 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view.name === item.view.name;
            return (
              <button
                key={item.view.name}
                onClick={() => setView(item.view)}
                className={`relative flex flex-col items-center justify-center gap-1 text-xs ${
                  active ? 'text-cyan' : 'text-muted'
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.label}
                {item.badge ? (
                  <span className="num absolute top-2 right-8 text-[10px] px-1.5 rounded-full bg-cyan text-ink">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
          <button
            onClick={() => setView({ name: 'new' })}
            className={`flex flex-col items-center justify-center gap-1 text-xs ${
              view.name === 'new' ? 'text-cyan' : 'text-muted'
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
            className={`panel p-3 cursor-pointer border ${
              toast.kind === 'reminder' ? 'border-amber/40' : toast.kind === 'ai' ? 'border-cyan/40' : 'hairline'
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
      <Shell />
    </AppProvider>
  );
}
