import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useApp } from '../store';

export function AuthPage() {
  const { login, register } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(email, password);
      else await register(name, email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-3 mb-8">
          <div className="h-11 w-11 rounded-xl bg-cyan/15 border border-cyan/40 grid place-items-center glow">
            <Sparkles className="h-5 w-5 text-cyan" />
          </div>
          <div>
            <div className="text-lg font-semibold tracking-wide">SMART BOSS</div>
            <div className="text-sm text-muted">你的 AI 管家 · 盯事、拆流程、推进度</div>
          </div>
        </div>

        <form onSubmit={submit} className="panel p-6 space-y-4">
          <div className="flex gap-2 p-1 rounded-lg bg-ink/60 border hairline">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`flex-1 py-2 text-sm rounded-md transition ${
                  mode === m ? 'bg-cyan/15 text-cyan border border-cyan/40' : 'text-muted hover:text-ink-text'
                }`}
              >
                {m === 'login' ? '登录' : '注册'}
              </button>
            ))}
          </div>

          {mode === 'register' && (
            <label className="block">
              <span className="text-xs text-muted">怎么称呼你</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="比如：老王"
                className="mt-1 w-full rounded-lg bg-ink/70 border hairline px-3 py-2.5 text-sm outline-none focus:border-cyan/60"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs text-muted">邮箱</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@example.com"
              className="mt-1 w-full rounded-lg bg-ink/70 border hairline px-3 py-2.5 text-sm outline-none focus:border-cyan/60"
            />
          </label>

          <label className="block">
            <span className="text-xs text-muted">密码</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              placeholder="至少 6 位"
              className="mt-1 w-full rounded-lg bg-ink/70 border hairline px-3 py-2.5 text-sm outline-none focus:border-cyan/60"
            />
          </label>

          {error && <div className="text-sm text-amber">{error}</div>}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-cyan text-ink font-medium text-sm hover:brightness-110 disabled:opacity-50"
          >
            {busy ? '请稍候…' : mode === 'login' ? '进入' : '创建账号'}
          </button>
        </form>

        <p className="mt-4 text-xs text-muted leading-relaxed">
          私人项目只有你自己看得到；共享项目只有参与人看得到。参与人之间可以互相提醒、交接工作。
        </p>
      </div>
    </div>
  );
}
