import { useTheme } from '../theme';

export function ThemeSwitch({ className = '' }: { className?: string }) {
  const { theme, toggle } = useTheme();
  return (
    <button
      onClick={toggle}
      role="switch"
      aria-checked={theme === 'dark'}
      aria-label="切换深浅色主题"
      title={theme === 'dark' ? '切到浅色（极地实验室）' : '切到深色（深空）'}
      className={`switch ${className}`}
    >
      <span className="switch-thumb" />
    </button>
  );
}
