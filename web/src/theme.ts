import { useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

const KEY = 'sb-theme';

const systemTheme = (): Theme => (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

export function readTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  return saved === 'dark' || saved === 'light' ? saved : systemTheme();
}

function apply(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.add('switching');
  setTimeout(() => root.classList.remove('switching'), 450);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#05070d' : '#f4f7fc');
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    apply(theme);
  }, [theme]);

  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: light)');
    const onSystemChange = () => {
      if (!localStorage.getItem(KEY)) setTheme(systemTheme());
    };
    query.addEventListener('change', onSystemChange);
    return () => query.removeEventListener('change', onSystemChange);
  }, []);

  const toggle = () =>
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      localStorage.setItem(KEY, next);
      return next;
    });

  return { theme, toggle };
}
