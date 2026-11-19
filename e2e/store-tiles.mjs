// Renders the store promo tiles (440x280 small tile, 1400x560 marquee) in nb and en
// into store/promo/. Usage: node e2e/store-tiles.mjs
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const icon = readFileSync('assets/icon.svg', 'utf8');
mkdirSync('store/promo', { recursive: true });
const text = {
  nb: { line: ['Din private', 'notatbok', 'for boligjakten'], sub: 'Notater, merkelapper og månedskostnad på finn.no' },
  en: { line: ['Your private', 'notebook', 'for the home hunt'], sub: 'Notes, tags and monthly cost on finn.no' },
};
const page = (w, h, t) => `<!doctype html><html><head><style>
  html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden}
  body{background:#fbf8f2;color:#1f2a2e;font-family:'Iowan Old Style',Charter,'Bitstream Charter',Cambria,Georgia,serif;
    background-image:repeating-linear-gradient(to bottom,transparent 0,transparent ${h / 7 - 1}px,#e6dfd0 ${h / 7 - 1}px,#e6dfd0 ${h / 7}px);
    display:flex;align-items:center;gap:${w * 0.05}px;padding:0 ${w * 0.08}px;box-sizing:border-box}
  svg{width:${h * 0.42}px;height:${h * 0.42}px;flex:none}
  .name{font-weight:700;font-size:${h * 0.2}px;letter-spacing:-.01em;line-height:1}
  .line{font-size:${h * 0.085}px;margin-top:${h * 0.05}px;line-height:1.3}
  mark{background:linear-gradient(100deg,transparent 2%,#bfe0b8 4%,#bfe0b8 95%,transparent 98%);background-size:100% 46%;background-position:0 85%;background-repeat:no-repeat;color:inherit;padding:0 .08em}
  .sub{font-family:system-ui,'Segoe UI',Roboto,Arial,sans-serif;font-size:${h * 0.05}px;color:#56625f;margin-top:${h * 0.05}px}
  .small .sub{display:none}
</style></head><body class="${w < 600 ? 'small' : ''}">${icon}<div><div class="name">Boligbok</div>
  <div class="line">${t.line[0]} <mark>${t.line[1]}</mark> ${t.line[2]}</div><div class="sub">${t.sub}</div></div></body></html>`;
const b = await chromium.launch();
for (const [lang, t] of Object.entries(text)) {
  for (const [w, h, name] of [[440, 280, 'small-tile'], [1400, 560, 'marquee']]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.setContent(page(w, h, t));
    await p.screenshot({ path: `store/promo/${name}-${lang}.png` });
    await p.close();
  }
}
await b.close();
