// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
    // All extraction logic that does not need the DOM lives in transcribe-core.mjs (tested by
    // tests/core.test.mjs). This file only decodes media, draws, and renders.
    import {
      DEFAULT_KEYFRAME_OPTIONS, NO_ENGINE_NOTE, compileTagPatterns, resolveTranscript, buildResult,
      sampleResult, rgbaToLuma, frameStats, planSampleTimes, selectKeyframes, formatTime
    } from '../transcribe-core.mjs';
    import { tagTable } from '../tag-table.mjs';

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const mediaPlayer = $('mediaPlayer');
    const copyMdBtn = $('copyMdBtn');
    const downloadMdBtn = $('downloadMdBtn');
    const SDK = window.APKSoftapp || null;

    if (SDK) SDK.inheritTheme();   // framed in an OS window: wear the desk's --apk-* tokens
    if (SDK) SDK.describe({
      name: 'Audio & Video Transcribe',
      does: 'Reads a video or audio file in this browser: picks sharp keyframes, runs a local speech-to-text engine on request, finds equipment tags by shape, and writes a Markdown audit. Nothing leaves this machine.',
      inputs: [
        { name: 'Media file', from: 'drop or Select Media File (MP4, MOV, WEBM, MP3, WAV, M4A: whatever this browser decodes)', kind: 'file' },
        { name: 'Operator transcript', from: 'typed or pasted in the panel, or Load .srt / .vtt / .txt', kind: 'file' },
        { name: 'config.json', from: 'beside this page: tag shape patterns, sttEngine module, keyframe tunables', kind: 'file' },
        { name: 'Transcript engine', from: 'the local module named by config.json sttEngine (engine/stt.mjs, whisper-tiny.en)' }
      ],
      outputs: [
        { name: 'Transcript, Keyframe Image Set, Detected Tags', to: 'the tabs on this page' },
        { name: 'Markdown audit', to: '<file>_transcription_audit.md download (Export .md) or the clipboard (Copy Markdown)', kind: 'file' }
      ],
      controls: [
        { name: 'Select Media File / drop', how: 'Click the drop zone or drop a file on it' },
        { name: 'Transcribe locally', how: 'Click in the Transcript tab to run the local engine (loads a ~63 MB model once)' },
        { name: 'Apply transcript / Load .srt', how: 'Use the operator transcript panel instead of, or over, the engine' },
        { name: 'Timestamp chips, keyframes', how: 'Click to seek the player there' },
        { name: 'Load Sample Walkthrough', how: 'Click for synthetic, labelled demo data (not a recording)' },
        { name: 'Copy Markdown / Export .md', how: 'Click to copy or download the audit' }
      ],
      problems: ['bad_input', 'file_unreadable', 'bad_json', 'config_invalid', 'script_error', 'permission_denied', 'unsupported_browser']
    });

    // ── configuration (config.json beside this page) ──────────────────────────────────────
    let config = { tagPatterns: null, sttEngine: 'engine/stt.mjs', keyframes: {} };
    let configNote = '';
    try {
      const res = await fetch('./config.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      config = { ...config, ...(await res.json()) };
    } catch (e) {
      configNote = `config.json not read (${e.message}); using built-in shape pattern and keyframe defaults.`;
      if (SDK) {
        const p = SDK.explain(e, { subject: 'config.json' });
        p.fix = ['The page still works on built-in defaults; fix or restore config.json beside index.html to get your tag patterns back.'].concat(p.fix);
        SDK.showProblem(p, { onRetry: () => location.reload() });
      }
    }
    const kfOpts = { ...DEFAULT_KEYFRAME_OPTIONS, ...(config.keyframes || {}) };
    const tagSet = compileTagPatterns(config.tagPatterns);
    const tagOptions = { canonicalDash: config.tagCanonicalDash !== false };
    if (tagSet.errors.length) {
      configNote += ` Bad tag pattern(s) skipped: ${tagSet.errors.join('; ')}`;
      if (SDK) SDK.showProblem('config_invalid', { subject: 'config.json tagPatterns', detail: tagSet.errors.join('; '),
        fix: ['Each tagPatterns entry is a JavaScript regex string (backslashes doubled in JSON); fix or remove the one named above.'] });
    }

    // State of the current item: the inputs buildResult needs, so an operator transcript
    // can be applied later without re-decoding the media.
    let current = null;
    let activeResult = null;

    // ── tabs, dropzone ────────────────────────────────────────────────────────────────────
    const TABS = { transcript: 'tabTranscript', keyframes: 'tabKeyframes', tags: 'tabTags', markdown: 'tabMarkdown' };
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        for (const [name, id] of Object.entries(TABS)) $(id).style.display = btn.dataset.tab === name ? 'block' : 'none';
      });
    });

    const dropzone = $('dropzone');
    const fileInput = $('fileInput');
    /* ?media=audio — the AUDIO FILES mode (the OS's Ingest & Capture › Audio
       Files icon opens it): the picker offers audio only and the drop zone says
       so. A video dropped anyway is still transcribed; this narrows the offer,
       it does not refuse a file. */
    if (new URLSearchParams(location.search).get('media') === 'audio') {
      fileInput.accept = 'audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac';
      dropzone.querySelector('.dropzone-icon').textContent = '🎧';
      dropzone.querySelector('.dropzone-title').textContent = 'Drop an audio file here, or click to browse';
      dropzone.querySelector('.dropzone-subtitle').innerHTML = 'Supports MP3, WAV, M4A, FLAC, OGG, AAC (whatever this browser can decode) &bull; Nothing leaves this machine';
    }
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragging'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragging'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragging');
      if (e.dataTransfer.files?.length) handleFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', (e) => { if (e.target.files?.length) handleFile(e.target.files[0]); });

    // ── progress (real phases only) ───────────────────────────────────────────────────────
    function setProg(pct, phase) {
      $('progressWrap').style.display = 'block';
      $('progressFill').style.width = pct + '%';
      $('progressPct').textContent = Math.round(pct) + '%';
      $('progressPhase').textContent = phase;
    }
    function endProg(phase) {
      setProg(100, phase);
      setTimeout(() => { $('progressWrap').style.display = 'none'; }, 800);
    }

    // ── keyframes: seek a hidden <video>, draw the decoded frame, score its pixels ────────
    function seekTo(video, t) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { video.removeEventListener('seeked', on); reject(new Error(`seek to ${t}s timed out`)); }, 5000);
        const on = () => { clearTimeout(timer); video.removeEventListener('seeked', on); resolve(); };
        video.addEventListener('seeked', on);
        video.currentTime = t;
      });
    }

    function loadVideo(url) {
      return new Promise((resolve, reject) => {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'auto';
        v.onloadeddata = () => resolve(v);
        v.onerror = () => reject(new Error(v.error ? `decoder error ${v.error.code}` : 'cannot decode video'));
        v.src = url;
      });
    }

    async function extractKeyframes(url, duration, onStep) {
      const times = planSampleTimes(duration, kfOpts.candidates);
      if (!times.length) return { keyframes: [], info: { status: 'none', note: 'duration unknown — no frames sampled' } };
      const video = await loadVideo(url);
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return { keyframes: [], info: { status: 'none', note: 'no video track decoded' } };

      const outW = Math.min(w, 1280), outH = Math.round(h * outW / w);
      const big = document.createElement('canvas'); big.width = outW; big.height = outH;
      const aW = Math.min(kfOpts.analysisWidth, w), aH = Math.max(2, Math.round(h * aW / w));
      const small = document.createElement('canvas'); small.width = aW; small.height = aH;
      const bctx = big.getContext('2d');
      const sctx = small.getContext('2d', { willReadFrequently: true });

      const candidates = [];
      const failures = [];
      for (let i = 0; i < times.length; i++) {
        onStep(i, times.length);
        try {
          await seekTo(video, times[i]);
          sctx.drawImage(video, 0, 0, aW, aH);
          const stats = frameStats(rgbaToLuma(sctx.getImageData(0, 0, aW, aH).data, aW, aH), aW, aH);
          bctx.drawImage(video, 0, 0, outW, outH);
          candidates.push({ timestamp: video.currentTime, stats, dataUrl: big.toDataURL('image/jpeg', 0.85), width: w, height: h });
        } catch (e) {
          failures.push(`${formatTime(times[i])}: ${e.message}`);
        }
      }
      video.removeAttribute('src'); video.load();

      const { selected, rejected } = selectKeyframes(candidates, kfOpts);
      const reasons = rejected.reduce((m, r) => (m[r.reject] = (m[r.reject] || 0) + 1, m), {});
      const why = Object.entries(reasons).map(([k, n]) => `${n} ${k}`).join(', ');
      const note = `decoded ${candidates.length}/${times.length} frames, kept ${selected.length}` +
        (why ? `; rejected ${why}` : '') + (failures.length ? `; ${failures.length} seek(s) failed` : '');
      return {
        keyframes: selected.map(({ stats, ...k }) => k),
        info: { status: candidates.length ? 'decoded' : 'failed', note, candidates: candidates.length, rejected: rejected.length, failures }
      };
    }

    // ── transcript engine: an optional, local, lazily imported module ─────────────────────
    // Contract for config.sttEngine (default engine/stt.mjs, served from this folder):
    //   export const name = '...';
    //   export async function transcribe(samples /* Float32Array mono */, sampleRate /* 16000 */, onProgress)
    //     → [{ start: seconds, end: seconds, text }]
    // It must run on this machine. engine/stt.mjs (whisper-tiny.en, vendored) imports cheaply;
    // its worker and ~63 MB model load only when the operator presses "Transcribe locally".
    async function loadEngine() {
      if (!config.sttEngine) return { engine: null, error: 'no sttEngine configured' };
      try {
        const mod = await import(new URL(config.sttEngine, location.href).href);
        if (typeof mod.transcribe !== 'function') return { engine: null, error: `${config.sttEngine} has no transcribe()` };
        return { engine: mod, error: '' };
      } catch {
        return { engine: null, error: `${config.sttEngine} not installed` };
      }
    }

    async function decodeMono16k(file) {
      const buf = await file.arrayBuffer();
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      try {
        const audio = await ctx.decodeAudioData(buf);
        const off = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000);
        const src = off.createBufferSource();
        src.buffer = audio; src.connect(off.destination); src.start();
        return (await off.startRendering()).getChannelData(0);
      } finally { ctx.close(); }
    }

    async function transcribeFile(file, onStep) {
      const { engine, error } = await loadEngine();
      if (!engine) return { engine: null, engineError: error };
      try {
        onStep(0, 'Decoding audio to 16 kHz mono…');
        const samples = await decodeMono16k(file);
        const t0 = performance.now();
        const segments = await engine.transcribe(samples, 16000, (f, label) => onStep(f, label || `Transcribing… ${Math.round(f * 100)}%`));
        const secs = (performance.now() - t0) / 1000;
        return { engine: { name: engine.name || config.sttEngine, segments: segments || [], seconds: secs, audioSeconds: samples.length / 16000 }, engineError: '' };
      } catch (e) {
        return { engine: null, engineError: `engine failed: ${e.message}` };
      }
    }

    // ── a real file ───────────────────────────────────────────────────────────────────────
    function probe(url) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 8000);
        mediaPlayer.onloadedmetadata = () => { clearTimeout(timer); resolve({ duration: mediaPlayer.duration, w: mediaPlayer.videoWidth, h: mediaPlayer.videoHeight }); };
        mediaPlayer.onerror = () => { clearTimeout(timer); resolve(null); };
        mediaPlayer.src = url;
      });
    }

    async function handleFile(file) {
      copyMdBtn.disabled = downloadMdBtn.disabled = true;
      const url = URL.createObjectURL(file);
      setProg(5, 'Reading media container…');
      const meta = await probe(url);
      const looksVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name);
      const isVideo = looksVideo && !!(meta && meta.w && meta.h);
      const duration = meta && Number.isFinite(meta.duration) ? meta.duration : null;

      let keyframes = [];
      let keyframeInfo = { status: 'none', note: isVideo ? '' : 'audio only — no picture to extract' };
      if (!meta) {
        keyframeInfo = { status: 'failed', note: 'this browser cannot decode the file' };
        if (SDK) SDK.showProblem('bad_input', { subject: file.name,
          detail: `${file.type || 'unknown type'}: this browser could not read its media container in 8 s`,
          fix: ['Convert it to MP4 (H.264 + AAC) or WAV and drop it again; MKV, HEVC and some MOV files do not decode in every browser.',
                'Or paste its transcript in the Operator transcript panel: tags and the audit work without the media.'],
          onRetry: () => fileInput.click() });
      }
      else if (isVideo) {
        try {
          ({ keyframes, info: keyframeInfo } = await extractKeyframes(url, duration,
            (i, n) => setProg(10 + 50 * i / n, `Decoding keyframe candidate ${i + 1}/${n}…`)));
        } catch (e) {
          keyframeInfo = { status: 'failed', note: `keyframe extraction failed: ${e.message}` };
        }
      }

      setProg(90, 'Looking for a local transcript engine…');
      const found = meta ? await loadEngine() : { engine: null, error: 'file not decodable' };

      current = {
        source: 'recording',
        fileName: file.name,
        mediaType: isVideo ? 'video' : 'audio',
        duration,
        resolution: isVideo ? `${meta.w}x${meta.h}` : (meta ? 'audio only' : 'unknown'),
        keyframes, keyframeInfo, file,
        engine: null, engineError: found.error, engineAvailable: found.engine ? (found.engine.name || config.sttEngine) : '',
        manualText: ''
      };
      rebuild();
      endProg('Done — only what was decoded or supplied is shown.');
    }

    // ── the sample (synthetic, labelled) ──────────────────────────────────────────────────
    function drawSampleFrame(title, t) {
      const width = 640, height = 360;
      const c = document.createElement('canvas'); c.width = width; c.height = height;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 4; ctx.strokeRect(12, 12, width - 24, height - 24);
      ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 34px sans-serif'; ctx.fillText('SAMPLE — NOT A RECORDING', 28, 64);
      ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 18px sans-serif'; ctx.fillText(title, 28, 120);
      ctx.fillStyle = '#94a3b8'; ctx.font = '16px monospace'; ctx.fillText(`drawn placeholder · [${formatTime(t)}]`, 28, 152);
      return c.toDataURL('image/png');
    }

    $('loadSampleBtn').addEventListener('click', () => {
      mediaPlayer.removeAttribute('src'); mediaPlayer.load();
      current = { source: 'sample' };
      rebuild();
    });

    // ── build + render ────────────────────────────────────────────────────────────────────
    function rebuild() {
      if (!current) return;
      if (current.source === 'sample' && !current.manualText) {
        activeResult = sampleResult(tagSet.regexes, drawSampleFrame, tagOptions);
      } else if (current.source === 'sample') {
        const s = sampleResult(tagSet.regexes, drawSampleFrame, tagOptions);
        activeResult = buildResult({ ...s, keyframes: s.keyframes, transcript: resolveTranscript({ source: 'sample', manualText: current.manualText }), tagRegexes: tagSet.regexes, tagOptions });
      } else {
        const transcript = resolveTranscript({ source: 'recording', engine: current.engine, engineError: current.engineError, engineAvailable: current.engineAvailable, manualText: current.manualText });
        activeResult = buildResult({ ...current, transcript, tagRegexes: tagSet.regexes, tagOptions });
      }
      render(activeResult);
    }

    function seek(t) {
      if (t == null || !mediaPlayer.currentSrc) return;
      mediaPlayer.currentTime = t;
      mediaPlayer.play().catch(() => {});
    }

    function tagHtml(seg) {
      let html = esc(seg.text);
      const spans = seg.tagSpans || seg.detectedTags;
      spans.forEach((span, i) => {
        html = html.split(esc(span)).join(`<span class="detected-tag-badge" title="Detected equipment tag ${esc(seg.detectedTags[i] || span)}">${esc(span)}</span>`);
      });
      return html;
    }

    let transcribing = false;
    async function runEngine() {
      if (!current?.file || transcribing) return;
      transcribing = true;
      copyMdBtn.disabled = downloadMdBtn.disabled = true;
      setProg(1, 'Starting local transcript engine…');
      const { engine, engineError } = await transcribeFile(current.file, (f, label) => setProg(Math.max(1, Math.round(f * 100)), label));
      current.engine = engine;
      current.engineError = engineError;
      if (!engine) current.engineAvailable = '';
      transcribing = false;
      rebuild();
      endProg(engine ? `Transcribed ${engine.audioSeconds.toFixed(1)} s of audio in ${engine.seconds.toFixed(1)} s, on this machine.` : `Transcript engine failed: ${engineError}`);
      if (!engine && SDK) {
        const missing = /not installed|no transcribe\(\)|no sttEngine/.test(engineError);
        SDK.showProblem(missing ? 'config_invalid' : 'script_error', { subject: config.sttEngine || 'transcript engine', detail: engineError,
          fix: missing
            ? ['config.json sttEngine must name a local ES module beside this page that exports transcribe() (default engine/stt.mjs).']
            : ['A long file can run the engine out of memory: trim it, or paste an operator transcript instead.'],
          onRetry: runEngine });
      }
    }

    function render(res) {
      const sample = res.source === 'sample';
      $('metaFileName').textContent = res.fileName;
      $('metaType').textContent = res.mediaType.toUpperCase();
      $('metaDuration').textContent = res.durationLabel;
      $('metaResolution').textContent = res.resolution;
      $('metaKeyframes').textContent = res.keyframes.length;
      $('metaTags').textContent = res.tags.length;
      copyMdBtn.disabled = downloadMdBtn.disabled = false;

      const banner = $('provenance');
      banner.style.display = 'block';
      banner.className = 'provenance ' + (sample ? 'is-sample' : 'is-real');
      banner.innerHTML = sample
        ? '<b>SAMPLE DATA</b> — a synthetic walkthrough with drawn placeholder frames and a scripted transcript. Not from a recording; not audit evidence.'
        : `<b>Recording</b> <code>${esc(res.fileName)}</code> · keyframes: ${esc(res.keyframeInfo.note || res.keyframeInfo.status)} · transcript: ${esc(res.transcript.note)}` +
          (configNote ? `<br><span class="muted">${esc(configNote)}</span>` : '');

      // Transcript
      const t = $('tabTranscript');
      t.innerHTML = '';
      if (!res.transcript.segments.length) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.innerHTML = `<div class="empty-state-icon">🔇</div><p><b>${esc(res.transcript.note || NO_ENGINE_NOTE)}</b></p>
          <p>Nothing has been written for you. Type or paste the transcript below, or load an <code>.srt</code> / <code>.vtt</code> / <code>.txt</code> made on this machine.</p>`;
        if (res.transcript.status === 'not-run') {
          empty.querySelector('.empty-state-icon').textContent = '🎙️';
          const go = document.createElement('button');
          go.className = 'primary';
          go.id = 'transcribeBtn';
          go.textContent = `🎙️ Transcribe locally (${res.transcript.engineName})`;
          go.title = 'Loads the vendored model (~63 MB) from this app\'s own folder the first time. Nothing leaves this machine.';
          go.addEventListener('click', runEngine);
          const p = document.createElement('p');
          p.className = 'muted';
          p.textContent = 'First run loads ~63 MB (model + runtime) from this app\'s own folder; nothing is sent anywhere.';
          empty.append(go, p);
        }
        t.appendChild(empty);
      }
      for (const seg of res.transcript.segments) {
        const row = document.createElement('div');
        row.className = 'transcript-segment';
        row.innerHTML = `<span class="ts-chip" title="Click to seek media player">${esc(seg.timestampLabel)}</span>
          <span class="speaker-label">${esc(seg.speaker || '—')}</span><span class="text-body">${tagHtml(seg)}</span>`;
        row.querySelector('.ts-chip').addEventListener('click', () => seek(seg.timestamp));
        t.appendChild(row);
      }
      t.appendChild(manualPanel(res));

      // Keyframes
      const k = $('tabKeyframes');
      k.innerHTML = '';
      if (!res.keyframes.length) {
        k.innerHTML = `<div class="empty-state"><p>No keyframes: ${esc(res.keyframeInfo.note || res.keyframeInfo.status || 'none')}.</p></div>`;
      } else {
        const grid = document.createElement('div');
        grid.className = 'keyframes-grid';
        for (const kf of res.keyframes) {
          const item = document.createElement('div');
          item.className = 'keyframe-item';
          const q = kf.qualityScore == null ? 'n/a (sample)' : `${Math.round(kf.qualityScore * 100)}%`;
          item.innerHTML = `<img alt="" title="Click to jump to timecode">
            <div class="keyframe-info"><div class="keyframe-title"><span>${esc(kf.title || (sample ? 'SAMPLE' : 'Decoded frame'))}</span>
            <span class="ts-chip">${esc(kf.timestampLabel)}</span></div>
            <div class="keyframe-meta">${kf.width}x${kf.height} · quality ${q}${kf.sceneChange != null ? ` · scene change ${Math.round(kf.sceneChange * 100)}%` : ''}</div></div>`;
          const img = item.querySelector('img');
          img.src = kf.dataUrl;
          img.alt = kf.title || `Frame at ${kf.timestampLabel}`;
          img.addEventListener('click', () => seek(kf.timestamp));
          grid.appendChild(item);
        }
        k.appendChild(grid);
      }

      // Tags
      const g = $('tabTags');
      if (!res.tags.length) {
        g.innerHTML = `<div class="empty-state"><p>No equipment tags found${res.transcript.segments.length ? ' in the transcript' : ' — there is no transcript to scan'}.</p></div>`;
      } else {
        g.innerHTML = '';
        tagTable(g, res.tags, seek);
      }

      // Markdown
      const m = $('tabMarkdown');
      m.innerHTML = '';
      const pre = document.createElement('pre');
      pre.className = 'markdown-box';
      pre.textContent = res.markdown;
      m.appendChild(pre);
    }

    function manualPanel(res) {
      const box = document.createElement('div');
      box.className = 'manual-entry';
      box.innerHTML = `<h3>Operator transcript</h3>
        <p class="muted">One segment per line: <code>[00:12] Speaker: words</code>, <code>00:12 words</code> or <code>1:02:03 - words</code>; or paste SRT / WebVTT cues. Lines without a timecode continue the line above. Tags are found with the patterns in <code>config.json</code>.</p>
        <textarea rows="7" spellcheck="false" placeholder="[00:12] Tech: Checking the converter in slot 3…"></textarea>
        <div class="manual-actions"><button class="primary" data-act="apply">Apply transcript</button>
        <button data-act="load">Load .srt / .vtt / .txt</button><input type="file" accept=".srt,.vtt,.txt,text/plain,text/vtt" hidden>
        ${current?.manualText ? '<button data-act="clear">Clear operator transcript</button>' : ''}</div>`;
      const ta = box.querySelector('textarea');
      ta.value = current?.manualText || '';
      box.querySelector('[data-act=apply]').addEventListener('click', () => { current.manualText = ta.value; rebuild(); });
      const picker = box.querySelector('input[type=file]');
      box.querySelector('[data-act=load]').addEventListener('click', () => picker.click());
      picker.addEventListener('change', async () => {
        if (!picker.files?.length) return;
        const f = picker.files[0];
        try { current.manualText = await f.text(); }
        catch (e) {
          if (SDK) SDK.showProblem(SDK.explain(e, { subject: f.name }), { onRetry: () => picker.click() });
          return;
        }
        rebuild();
      });
      box.querySelector('[data-act=clear]')?.addEventListener('click', () => { current.manualText = ''; rebuild(); });
      if (res.source === 'sample' && !current?.manualText) box.querySelector('h3').textContent = 'Operator transcript (replaces the sample transcript)';
      return box;
    }

    // ── export ────────────────────────────────────────────────────────────────────────────
    copyMdBtn.addEventListener('click', () => {
      if (!activeResult) return;
      navigator.clipboard.writeText(activeResult.markdown).then(() => {
        const orig = copyMdBtn.textContent;
        copyMdBtn.textContent = '✓ Copied!';
        setTimeout(() => { copyMdBtn.textContent = orig; }, 1500);
      }, (e) => {
        if (!SDK) return;
        const p = SDK.explain(e, { subject: 'clipboard' });
        p.fix = ['Use Export .md instead: it downloads the same Markdown.'].concat(p.fix);
        SDK.showProblem(p);
      });
    });

    downloadMdBtn.addEventListener('click', () => {
      if (!activeResult) return;
      const blob = new Blob([activeResult.markdown], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      const base = activeResult.fileName.replace(/\.[^/.]+$/, '').replace(/[^\w.-]+/g, '_');
      a.href = URL.createObjectURL(blob);
      a.download = `${activeResult.source === 'sample' ? 'SAMPLE_' : ''}${base}_transcription_audit.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    window.__transcribe = { get result() { return activeResult; }, get engineRun() { return current?.engine; }, handleFile, runEngine };
