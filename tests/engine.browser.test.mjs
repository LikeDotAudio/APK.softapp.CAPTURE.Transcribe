// node --test tests/engine.browser.test.mjs
//
// End to end in headless Chrome: serve this softapp from a throwaway local server, drop the
// fixture recording on the page, press "Transcribe locally", and check that the vendored
// whisper engine produced timecoded segments, that tags were mapped to them, and that no
// request left the origin. Skipped when no Chrome is installed (CHROME=/path overrides).
//
// Fixture tests/fixtures/speech-patch-panel.wav (16 kHz mono, 10.5 s) was synthesised locally
// with SpeechT5 (transformers.js) from: "Patch panel E.P.P. zero one is verified." + 2 s
// silence + "Checking the patch panel E P P zero one, then the converter A D C zero two."

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json',
  '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.wav': 'audio/wav' };

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  for (const c of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { return execFileSync('which', [c], { encoding: 'utf8' }).trim(); } catch { /* next */ }
  }
  return null;
}

const chrome = findChrome();

test('vendored whisper engine transcribes the fixture locally, maps tags, and stays on the origin', { skip: !chrome && 'no Chrome found', timeout: 240000 }, async () => {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    try {
      const body = await readFile(join(ROOT, path));
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const profile = await mkdtemp(join(tmpdir(), 'transcribe-chrome-'));
  const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) resolve(m[1]); });
    proc.on('exit', () => reject(new Error('chrome exited')));
  });

  try {
    const browser = new WebSocket(wsUrl);
    await new Promise((r) => { browser.onopen = r; });
    let id = 0;
    const pending = new Map();
    const requests = [];
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const i = ++id;
      pending.set(i, (m) => (m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)));
      browser.send(JSON.stringify({ id: i, method, params, sessionId }));
    });
    browser.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      if (m.method === 'Target.attachedToTarget') {   // workers: watch their network too
        const s = m.params.sessionId;
        send('Network.enable', {}, s).catch(() => {});
        send('Runtime.runIfWaitingForDebugger', {}, s).catch(() => {});
      }
    };
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Network.enable', {}, sessionId);
    await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId);
    await send('Page.navigate', { url: `${origin}/index.html` }, sessionId);
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    for (let i = 0; i < 100 && !(await ev('!!window.__transcribe')); i++) await new Promise((r) => setTimeout(r, 100));

    await ev(`fetch('/tests/fixtures/speech-patch-panel.wav').then(r => r.blob())
      .then(b => window.__transcribe.handleFile(new File([b], 'speech-patch-panel.wav', { type: 'audio/wav' }))).then(() => true)`);
    assert.equal(await ev('window.__transcribe.result.transcript.status'), 'not-run', 'engine waits to be asked');
    assert.ok(!requests.some((u) => /\/engine\/(vendor|models)\//.test(u)), 'model not loaded before the operator asks');

    await ev(`document.getElementById('transcribeBtn').click(); true`);
    for (let i = 0; i < 2000 && !(await ev(`(() => { const s = window.__transcribe.result?.transcript.status; return s && s !== 'not-run'; })()`)); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    const out = await ev(`(() => { const r = window.__transcribe.result, e = window.__transcribe.engineRun; return {
      status: r.transcript.status, engine: r.transcript.engineName, note: r.transcript.note,
      seconds: e && e.seconds, audioSeconds: e && e.audioSeconds,
      segments: r.transcript.segments.map(s => [s.timestampLabel, s.text, s.detectedTags]),
      tags: r.tags.map(t => [t.tag, t.occurrences.map(o => o.timestampLabel)]) }; })()`);
    console.log(JSON.stringify(out, null, 1));

    assert.equal(out.status, 'engine', out.note);
    assert.ok(out.segments.length >= 2, 'two utterances, two segments');
    assert.equal(out.segments[0][0], '00:00');
    assert.ok(out.segments.some(([label]) => label >= '00:04'), 'second utterance timed after the silence');
    assert.match(out.segments.map((s) => s[1]).join(' '), /patch panel/i);
    assert.ok(out.tags.length >= 1, 'a spoken tag was found and mapped to a timecode');

    const foreign = requests.filter((u) => !u.startsWith(origin) && !/^(data|blob):/.test(u));
    console.log(`requests: ${requests.length}, off-origin: ${foreign.length}`);
    console.log(requests.filter((u) => /\/engine\//.test(u)).map((u) => u.replace(origin, '')).join('\n'));
    assert.ok(requests.some((u) => u.endsWith('.onnx')), 'worker requests were observed (model files)');
    assert.deepEqual(foreign, [], 'no request leaves the origin');
    browser.close();
  } finally {
    await new Promise((r) => { proc.once('exit', r); proc.kill(); });
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
