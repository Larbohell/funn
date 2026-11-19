import { render } from 'preact';
import { App } from '../../src/dashboard/App';
import '../../src/styles/ui.css';
import '../../src/styles/dashboard.css';

render(<App />, document.getElementById('app')!);
