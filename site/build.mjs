// Builds the public pages the stores link to (privacy policy and support)
// from PRIVACY.md into site/out/. Serve site/out/ with GitHub Pages or any
// static host; the pages live under /funn/ (planned: larshellesy.lt/funn). Usage: SUPPORT_EMAIL=... node site/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'site', 'out', 'funn');
mkdirSync(out, { recursive: true });

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/(https:\/\/[^\s<)]+[^\s<).,;])/g, '<a href="$1">$1</a>');

function md(text) {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((b) => {
      if (b === '---') return '<hr>';
      const h = b.match(/^(#{1,3}) (.*)$/);
      if (h) {
        const id = /norsk|personvern/i.test(h[2]) ? ' id="nb"' : h[1] === '#' ? ' id="en"' : '';
        return `<h${h[1].length}${id}>${inline(h[2])}</h${h[1].length}>`;
      }
      return `<p>${inline(b.replace(/\n/g, ' '))}</p>`;
    })
    .join('\n');
}

const css = `:root{--bg:#fbf8f1;--ink:#1f2a27;--muted:#5b6662;--line:#e4ded0;--accent:#2f5d50}
@media (prefers-color-scheme:dark){:root{--bg:#171b1a;--ink:#e8e4da;--muted:#a3aaa6;--line:#2e3532;--accent:#8cc2ad}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 Georgia,'Source Serif 4',serif}
main{max-width:46rem;margin:0 auto;padding:2.5rem 16px 4rem}h1{font-size:2rem;line-height:1.2;margin:0 0 .5rem}
h1#nb{margin-top:3rem}p{margin:0 0 1rem}a{color:var(--accent)}code{font:.85em ui-monospace,Menlo,monospace;background:var(--line);padding:.05em .3em;border-radius:3px;overflow-wrap:anywhere}
hr{border:0;border-top:1px solid var(--line);margin:3rem 0}nav{font:15px/1.4 system-ui,sans-serif;color:var(--muted);margin-bottom:2rem}nav a{margin-right:1rem}`;

const page = (title, lang, body) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>${css}</style></head>
<body><main><nav><a href="/funn">Funn</a><a href="/funn/privacy">Privacy / Personvern</a></nav>
${body}
</main></body></html>
`;

const privacy = readFileSync(join(root, 'PRIVACY.md'), 'utf8');
mkdirSync(join(out, 'privacy'), { recursive: true });
writeFileSync(join(out, 'privacy', 'index.html'), page('Funn: privacy policy / personvernerklæring', 'en', md(privacy)));

const email = process.env.SUPPORT_EMAIL || 'funn@larshellesy.lt';
const support = readFileSync(join(root, 'site', 'support.md'), 'utf8').replaceAll('{{SUPPORT_EMAIL}}', email);
writeFileSync(join(out, 'index.html'), page('Funn', 'nb', md(support)));
writeFileSync(join(root, 'site', 'out', '.nojekyll'), '');
// A root page too, so uploaders that strip a single top folder keep /funn/.
writeFileSync(join(root, 'site', 'out', 'index.html'), page('Lars Hellesylt', 'nb', '<h1>Lars Hellesylt</h1>\n<p><a href="/funn">Funn</a>: en privat notatbok for boligjakten på finn.no.</p>'));
console.log('site/out/funn/index.html, site/out/funn/privacy/index.html');
