import { render } from 'preact';
import { App } from '../../src/dashboard/App';
import '../../src/styles/ui.css';
import '../../src/styles/dashboard.css';
import '../../src/styles/gallery.css';
import '../../src/styles/tips.css';
import { installTips } from '../../src/ui/tips';

installTips(document);
render(<App />, document.getElementById('app')!);
