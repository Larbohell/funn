import type { Settings } from '../lib/types';

/** Light, dark or the system's choice for the book page. */
export function applyBookTheme(theme: Settings['theme']) {
  const html = document.documentElement;
  html.classList.toggle('bb-theme-light', theme === 'light');
  html.classList.toggle('bb-theme-dark', theme === 'dark');
  try {
    localStorage.setItem('bb-theme', theme);
  } catch {
    /* private mode */
  }
}
