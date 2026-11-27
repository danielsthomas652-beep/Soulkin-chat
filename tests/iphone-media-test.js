'use strict';
/* Sveiki Chat — iPhone media test suite.
 *
 * Why this exists: iPhones hand over photos as HEIC and videos as
 * MOV (QuickTime). The server used to accept both, and the file
 * pickers asked for them — but no Android/Chrome browser can open
 * HEIC or play MOV, so an iPhone user's photo or video post looked
 * broken to everyone else. The fix is two-sided:
 *   1. every photo/video picker lists only formats every phone can
 *      open (JPEG/PNG/GIF/WebP photos, MP4/WebM video), so iOS
 *      Photos transcodes HEIC -> JPEG and MOV -> MP4 on pick;
 *   2. the server refuses HEIC/HEIF/MOV outright with a
 *      plain-language reason, so a bad file can never be stored.
 * Plus dvh fallbacks so the video stages stop jumping under
 * iOS Safari's collapsing toolbar (vh counts the toolbar area).
 *
 * Real HTTP against a real running server, copied to a throwaway
 * temp dir (node_modules symlinked) so the shipped data/solkin.db
 * is never touched — same pattern as the other suites.
 *
 * Usage:
 *   node tests/iphone-media-test.js                # local engine
 *   node tests/iphone-media-test.js --engine=libsql # Turso facade on a file: DB
 *
 * NOT covered here (needs a real iPhone): tapping the picker on
 * iOS Safari and confirming Photos really transcodes, and the
 * Add-to-Home-Screen flow on that phone.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ENGINE = (process.argv.find((a) => a.startsWith('--engine=')) || '--engine=local').split('=')[1];
const APP_SRC = path.join(__dirname, '..');
const PORT = 3700 + Math.floor(Math.random() * 400);
const BASE = `http://127.0.0.1:${PORT}`;
const RUN = Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ✅ ' + name); }
  else { failed++; console.log('  ❌ ' + name + (extra ? ' — ' + extra : '')); }
}

class Client {
  constructor() { this.cookies = new Map(); }
  async req(method, p, body) {
    const headers = {};
    if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(BASE + p, { method, headers, body: body !== undefined ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const pair = sc.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const k = pair.slice(0, eq).trim(), v = pair.slice(eq + 1).trim();
        if (v) this.cookies.set(k, v); else this.cookies.delete(k);
      }
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty body */ }
    return { status: res.status, data };
  }
  get(p) { return this.req('GET', p); }
  post(p, b) { return this.req('POST', p, b || {}); }
  postForm(p, fd) { return this.req('POST', p, fd); }
}

function startServer(appDir, env) {
  const child = spawn('node', ['server/index.js'], {
    cwd: appDir,
    env: { ...process.env, PORT: String(PORT), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.getOut = () => out;
  return child;
}
async function waitReady(child) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error('server exited early:\n' + child.getOut());
    try { const r = await fetch(BASE + '/api/people'); if (r.ok) return; } catch (e) { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('server did not become ready:\n' + child.getOut());
}
async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([new Promise((r) => child.once('exit', r)), sleep(3000)]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function main() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'solkin-iphone-test-'));
  const appDir = path.join(tmpRoot, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  for (const item of ['server', 'public']) fs.cpSync(path.join(APP_SRC, item), path.join(appDir, item), { recursive: true });
  fs.copyFileSync(path.join(APP_SRC, 'package.json'), path.join(appDir, 'package.json'));
  fs.symlinkSync(path.join(APP_SRC, 'node_modules'), path.join(appDir, 'node_modules'), 'dir');

  const env = ENGINE === 'libsql'
    ? { TURSO_DATABASE_URL: 'file:' + path.join(tmpRoot, 'test.db') }
    : {};
  console.log(`iPhone media test suite — engine: ${ENGINE}, port: ${PORT}, app copy: ${appDir}`);

  const child = startServer(appDir, env);
  try {
    await waitReady(child);
    console.log('Server up. Running checks…');

    // --- served HTML: pickers list only cross-phone formats ---
    const html = await (await fetch(BASE + '/')).text();
    const accepts = [...html.matchAll(/accept="([^"]*)"/g)].map((m) => m[1]);
    check('page has photo + video pickers', accepts.length >= 4, `found ${accepts.length}`);
    check('no picker asks for image/* (lets iOS hand over HEIC)', !accepts.some((a) => a.includes('image/*')), accepts.join(' | '));
    check('no picker asks for video/* (lets iOS hand over MOV)', !accepts.some((a) => a.includes('video/*')), accepts.join(' | '));
    check('no picker lists video/quicktime', !accepts.some((a) => a.includes('quicktime')), accepts.join(' | '));
    check('photo pickers list JPEG/PNG/GIF/WebP only',
      accepts.filter((a) => a.includes('image/')).every((a) => a === 'image/jpeg,image/png,image/gif,image/webp'),
      accepts.filter((a) => a.includes('image/')).join(' | '));
    check('video pickers list MP4/WebM only',
      accepts.filter((a) => a.includes('video/')).every((a) => a === 'video/mp4,video/webm'),
      accepts.filter((a) => a.includes('video/')).join(' | '));

    // --- server source: the backstop refuses iPhone formats ---
    const srv = fs.readFileSync(path.join(APP_SRC, 'server', 'index.js'), 'utf8');
    check('server refuses image/heic with a plain-language reason',
      srv.includes("file.mimetype === 'image/heic'") && srv.includes('HEIC format'));
    check('server refuses image/heif too', srv.includes("file.mimetype === 'image/heif'"));
    check('server refuses video/quicktime with a plain-language reason',
      srv.includes("file.mimetype === 'video/quicktime'") && srv.includes('MOV format'));
    check('server no longer maps quicktime to a .mov extension', !srv.includes("'video/quicktime': '.mov'"));
    check('server still accepts mp4 + webm', srv.includes("'video/mp4', 'video/webm'"));

    // --- served CSS: dvh fallbacks for iOS Safari's toolbar ---
    const css = await (await fetch(BASE + '/style.css')).text();
    check('video stage has a dvh height after its vh height', css.includes('height:min(88vh,820px); height:min(88dvh,820px)'));
    check('Videos-tab slide has a dvh height after its vh height', css.includes('height:min(70vh,680px); height:min(70dvh,680px)'));

    // --- live uploads: iPhone formats refused, good formats accepted ---
    const A = new Client();
    let r = await A.post('/api/signup', { displayName: 'iPhone A', username: `ip_${RUN}`, password: 'test-pass-1' });
    check('signup still works', r.status === 200 && r.data.user, `got ${r.status}`);

    const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    async function postMedia(bytes, type, filename) {
      const fd = new FormData();
      fd.append('text', 'test');
      fd.append('media', new Blob([bytes], { type }), filename);
      return A.postForm('/api/posts', fd);
    }
    r = await postMedia(Buffer.from('fake-heic-bytes'), 'image/heic', 'photo.heic');
    check('HEIC photo upload is refused (400)', r.status === 400, `got ${r.status} ${JSON.stringify(r.data)}`);
    check('HEIC refusal names the format in plain words', /HEIC/i.test(r.data.error || ''));
    r = await postMedia(Buffer.from('fake-heif-bytes'), 'image/heif', 'photo.heif');
    check('HEIF photo upload is refused (400)', r.status === 400, `got ${r.status}`);
    r = await postMedia(Buffer.from('fake-mov-bytes'), 'video/quicktime', 'clip.mov');
    check('MOV video upload is refused (400)', r.status === 400, `got ${r.status} ${JSON.stringify(r.data)}`);
    check('MOV refusal names the format in plain words', /MOV/i.test(r.data.error || ''));
    r = await postMedia(tinyPng, 'image/png', 'photo.png');
    check('PNG photo upload still works', r.status === 200 && r.data.post && r.data.post.mediaUrl, `got ${r.status} ${JSON.stringify(r.data)}`);
    r = await postMedia(Buffer.from('fake-mp4-bytes'), 'video/mp4', 'clip.mp4');
    check('MP4 video upload still works', r.status === 200 && r.data.post && r.data.post.mediaUrl, `got ${r.status} ${JSON.stringify(r.data)}`);

    // --- the feed still loads after all of that ---
    r = await A.get('/api/posts');
    check('feed still loads', r.status === 200 && Array.isArray(r.data.posts));
  } finally {
    await stopServer(child);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  console.log(`\nRESULT (${ENGINE}): ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
