import { render } from 'preact';
import { App } from '../../src/dashboard/App';
import '../../src/styles/ui.css';
import '../../src/styles/dashboard.css';
import '../../src/styles/gallery.css';
import '../../src/styles/tips.css';
import { installTips } from '../../src/ui/tips';
import { applyBookTheme } from '../../src/dashboard/theme';

// The last theme the book used, before settings have loaded, so a forced
// light or dark book doesn't flash the other paper first.
try {
  const t = localStorage.getItem('bb-theme');
  if (t === 'light' || t === 'dark') applyBookTheme(t);
} catch {
  /* storage blocked: the settings apply it a moment later */
}
installTips(document);
render(<App />, document.getElementById('app')!);
