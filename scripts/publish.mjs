// Uploads an already built version to the stores. Only for UPDATES: the first
// version of each listing is submitted by hand (see store/PUBLISHING.md).
//
//   npm run zip && npm run zip:firefox
//   node scripts/publish.mjs chrome|firefox|both [--staged] [--dry-run]
//
// Chrome needs CWS_PUBLISHER_ID, CWS_EXTENSION_ID and either
// CWS_SERVICE_ACCOUNT_JSON (the key file's contents) or CWS_CLIENT_ID +
// CWS_CLIENT_SECRET + CWS_REFRESH_TOKEN.
// Firefox needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET (AMO API keys).
// Release notes come from store/release-notes.json for the version in package.json.
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { createSign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--')) ?? '';
const staged = args.includes('--staged');
const dryRun = args.includes('--dry-run');
if (!['chrome', 'firefox', 'both'].includes(target)) {
  console.error('usage: node scripts/publish.mjs chrome|firefox|both [--staged] [--dry-run]');
  process.exit(2);
}

const { version, name } = JSON.parse(readFileSync('package.json', 'utf8'));
const need = (key) => {
  const v = process.env[key];
  if (!v) throw new Error(`Missing ${key}`);
  return v;
};
const file = (p) => {
  if (!existsSync(p)) throw new Error(`Missing ${p}: build it first (npm run zip / npm run zip:firefox)`);
  return p;
};

async function googleToken() {
  const sa = process.env.CWS_SERVICE_ACCOUNT_JSON;
  let body;
  if (sa) {
    const key = JSON.parse(sa);
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
      iss: key.client_email,
      scope: 'https://www.googleapis.com/auth/chromewebstore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })}`;
    const sig = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
    body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` });
  } else {
    body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: need('CWS_CLIENT_ID'),
      client_secret: need('CWS_CLIENT_SECRET'),
      refresh_token: need('CWS_REFRESH_TOKEN'),
    });
  }
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body });
  const json = await res.json();
  if (!json.access_token) throw new Error(`Google token failed: ${JSON.stringify(json)}`);
  return json.access_token;
}

async function chrome() {
  const zip = file(`.output/${name}-${version}-chrome.zip`);
  console.log(`Chrome: upload ${zip}, then ${staged ? 'staged publish' : 'publish after review'}`);
  if (dryRun) return;
  const base = `https://chromewebstore.googleapis.com/v2/publishers/${need('CWS_PUBLISHER_ID')}/items/${need('CWS_EXTENSION_ID')}`;
  const upload = base.replace('/v2/', '/upload/v2/') + ':upload';
  const token = await googleToken();
  const auth = { Authorization: `Bearer ${token}` };
  const call = async (url, init = {}) => {
    const res = await fetch(url, { ...init, headers: { ...auth, ...init.headers } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${url}: ${res.status} ${JSON.stringify(json)}`);
    return json;
  };
  let up = await call(upload, { method: 'POST', body: readFileSync(zip), headers: { 'Content-Type': 'application/zip' } });
  const busy = (s) => s === 'IN_PROGRESS' || s === 'UPLOAD_IN_PROGRESS';
  for (let i = 0; busy(up.uploadState) && i < 30; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const st = await call(`${base}:fetchStatus`);
    up = { ...st, uploadState: st.lastAsyncUploadState ?? 'IN_PROGRESS' };
  }
  if (up.uploadState && up.uploadState !== 'SUCCEEDED') throw new Error(`Chrome upload: ${JSON.stringify(up)}`);
  const pub = await call(`${base}:publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(staged ? { publishType: 'STAGED_PUBLISH' } : {}),
  });
  console.log('Chrome: submitted for review', JSON.stringify(pub));
}

function firefox() {
  file('.output/firefox-mv3/manifest.json');
  const sources = file(`.output/${name}-${version}-sources.zip`);
  const notes = existsSync('store/release-notes.json') ? JSON.parse(readFileSync('store/release-notes.json', 'utf8'))[version] : null;
  const dir = mkdtempSync(join(tmpdir(), 'amo-'));
  const meta = join(dir, 'amo-metadata.json');
  writeFileSync(
    meta,
    JSON.stringify({
      version: {
        ...(notes ? { release_notes: notes } : {}),
        approval_notes: readFileSync('store/amo-reviewer-notes.txt', 'utf8'),
      },
    }),
  );
  const cmd = [
    '--yes', 'web-ext@8', 'sign', '--channel', 'listed',
    '--source-dir', '.output/firefox-mv3', '--artifacts-dir', '.output/amo',
    '--upload-source-code', sources, '--amo-metadata', meta, '--approval-timeout', '0',
  ];
  console.log(`Firefox: npx ${cmd.join(' ')}`);
  if (dryRun) return;
  need('WEB_EXT_API_KEY');
  need('WEB_EXT_API_SECRET');
  execFileSync('npx', cmd, { stdio: 'inherit' });
}

try {
  if (target !== 'firefox') await chrome();
  if (target !== 'chrome') firefox();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
