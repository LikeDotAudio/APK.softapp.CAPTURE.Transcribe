// CAPTURE.Transcribe — transcribe-core.mjs
//
// The parts of the media audit that do not need a browser: timecodes, transcript parsing,
// equipment-tag indexing, keyframe scoring/selection from decoded frame pixels, and the
// Markdown report. index.html imports it; tests/core.test.mjs proves it with node --test.
//
// Rule this module enforces: nothing is invented. A recording yields only what was decoded
// from it (frames) or what an engine / the operator supplied (transcript). The sample
// walkthrough is synthetic and is labelled so everywhere it appears.

/**
 * Shape-only tag patterns, used when config.json gives none: the written form (EPP-01) and the
 * glued form a speech engine writes for a spoken tag (EPP01).
 */
export const DEFAULT_TAG_PATTERNS = ['\\b[A-Z]{2,5}-\\d{2,4}\\b', '\\b[A-Z]{2,5}\\d{2,4}\\b'];

/** EPP01 / EPP 01 → EPP-01, so a spoken and a written mention index as one tag. Other shapes pass through. */
export function canonicalTag(tag) {
  return String(tag).replace(/^([A-Z]{2,5})[ -]?(\d{2,4})$/, '$1-$2');
}

/** Keyframe tunables; config.json "keyframes" overrides any of them. */
export const DEFAULT_KEYFRAME_OPTIONS = {
  candidates: 24,        // frames decoded across the duration
  max: 8,                // frames kept
  minSpacingSec: 1,      // kept frames at least this far apart
  minLumaMean: 16,       // darker than this (0..255) = near-black, rejected
  maxLumaMean: 245,      // brighter than this = blown out / blank, rejected
  minLumaStd: 6,         // flatter than this = blank card, rejected
  minSharpness: 12,      // Laplacian variance below this = blurry, rejected
  sharpnessHalf: 400,    // Laplacian variance that scores 0.5 sharpness
  analysisWidth: 160     // width the frame is reduced to for scoring
};

export const NO_ENGINE_NOTE = 'No transcript engine available — transcript not produced.';

// ── timecodes ────────────────────────────────────────────────────────────────────────────

export function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "1:02:03.5", "02:03", "00:00:01,000" → seconds; null when it is not a timecode. */
export function parseTimecode(str) {
  const m = /^\s*(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\s*$/.exec(String(str));
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const frac = m[4] ? Number(`0.${m[4]}`) : 0;
  return h * 3600 + Number(m[2]) * 60 + Number(m[3]) + frac;
}

// ── transcript text (manual entry, pasted, or .srt / .vtt / .txt file) ────────────────────

const TC = '(?:\\d+:)?\\d{1,2}:\\d{2}(?:[.,]\\d{1,3})?';
const CUE_RE = new RegExp(`^\\s*(${TC})\\s*-->\\s*(${TC})`);
const LINE_RE = new RegExp(`^\\s*\\[?(${TC})\\]?\\s*(?:[-–—|]\\s*)?(.*)$`);
const SPEAKER_RE = /^([A-Za-z][\w .'’-]{0,31}):\s+(.+)$/;

function splitSpeaker(text) {
  const m = SPEAKER_RE.exec(text);
  return m ? { speaker: m[1].trim(), text: m[2].trim() } : { speaker: '', text: text.trim() };
}

/**
 * Parse operator-supplied transcript text into segments.
 * Accepts WebVTT / SRT cues ("00:00:01.000 --> 00:00:04.000" then text lines) and
 * line-per-segment text ("[00:12] Speaker: words", "00:12 words", "1:02:03 - words").
 * A line with no timecode continues the previous segment; text before any timecode
 * becomes one untimed segment (timestamp null) rather than being given a made-up time.
 */
export function parseTranscriptText(input) {
  const lines = String(input || '').replace(/\r\n?/g, '\n').split('\n');
  const segments = [];
  let current = null;
  let inCue = false;

  const push = (seg) => { current = seg; segments.push(seg); };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { inCue = false; current = current && current.cue ? null : current; continue; }
    if (/^WEBVTT\b/.test(line) || /^NOTE\b/.test(line)) continue;

    const cue = CUE_RE.exec(line);
    if (cue) {
      push({ timestamp: parseTimecode(cue[1]), end: parseTimecode(cue[2]), speaker: '', text: '', cue: true });
      inCue = true;
      continue;
    }
    if (/^\d+$/.test(line) && !inCue) continue; // SRT cue counter

    if (inCue && current) {
      const body = line.replace(/<[^>]+>/g, '');
      if (!current.text) Object.assign(current, splitSpeaker(body));
      else current.text += ' ' + body;
      continue;
    }

    const lm = LINE_RE.exec(line);
    if (lm && parseTimecode(lm[1]) != null && lm[2].trim()) {
      push({ timestamp: parseTimecode(lm[1]), end: null, ...splitSpeaker(lm[2]) });
      continue;
    }
    if (current) current.text += (current.text ? ' ' : '') + line;
    else push({ timestamp: null, end: null, speaker: '', text: line });
  }

  return segments
    .filter((s) => s.text)
    .map(({ cue, ...s }) => ({ ...s, timestampLabel: s.timestamp == null ? 'untimed' : formatTime(s.timestamp) }));
}

// ── equipment tags (patterns come from config.json, never a device list) ─────────────────

export function compileTagPatterns(patterns) {
  const list = Array.isArray(patterns) && patterns.length ? patterns : DEFAULT_TAG_PATTERNS;
  const regexes = [];
  const errors = [];
  for (const p of list) {
    try { regexes.push(new RegExp(p, 'g')); } catch (e) { errors.push(`${p}: ${e.message}`); }
  }
  return { regexes, errors };
}

/** Tags in text, in order found; with canonicalDash each is also normalised by canonicalTag. */
export function scanTags(text, regexes, { canonicalDash = false } = {}) {
  const found = [];
  const raw = [];
  for (const re of regexes) {
    re.lastIndex = 0;
    for (const m of String(text).matchAll(re)) {
      const tag = canonicalDash ? canonicalTag(m[0]) : m[0];
      if (m[0] && !raw.includes(m[0])) raw.push(m[0]);
      if (tag && !found.includes(tag)) found.push(tag);
    }
  }
  return Object.assign(found, { raw });
}

/** Decorate each segment with its tags and build the tag → timecodes index. */
export function indexTags(segments, regexes, tagOptions = {}) {
  const index = new Map();
  const decorated = segments.map((seg) => {
    const found = scanTags(seg.text, regexes, tagOptions);
    const detectedTags = [...found];
    const tagSpans = found.raw;
    for (const tag of detectedTags) {
      if (!index.has(tag)) index.set(tag, []);
      index.get(tag).push({ timestamp: seg.timestamp, timestampLabel: seg.timestampLabel });
    }
    return { ...seg, detectedTags, tagSpans };
  });
  const tags = [...index.entries()].map(([tag, occurrences]) => ({ tag, occurrences }));
  return { segments: decorated, tags };
}

// ── transcript provenance ────────────────────────────────────────────────────────────────

/**
 * Decide the transcript of a result from what actually exists. Order: operator text,
 * then engine output, then nothing. There is no fallback that writes sentences.
 *   engine: { name, segments: [{ start, end, text }] } | null
 */
export function resolveTranscript({ source, engine = null, engineError = '', engineAvailable = '', manualText = '' } = {}) {
  if (manualText && manualText.trim()) {
    const segments = parseTranscriptText(manualText);
    return { status: 'manual', engineName: '', note: 'Transcript entered by the operator.', segments };
  }
  if (engine && Array.isArray(engine.segments) && engine.segments.length) {
    const segments = engine.segments
      .filter((s) => s && String(s.text || '').trim())
      .map((s) => ({
        timestamp: Number.isFinite(s.start) ? s.start : null,
        end: Number.isFinite(s.end) ? s.end : null,
        speaker: s.speaker || '',
        text: String(s.text).trim(),
        timestampLabel: Number.isFinite(s.start) ? formatTime(s.start) : 'untimed'
      }));
    return { status: 'engine', engineName: engine.name || 'local engine', note: `Transcribed locally by ${engine.name || 'local engine'}.`, segments };
  }
  if (engine && Array.isArray(engine.segments)) {
    return { status: 'empty', engineName: engine.name || 'local engine', note: `${engine.name || 'Local engine'} heard no speech.`, segments: [] };
  }
  if (engineAvailable && source !== 'sample') {
    return { status: 'not-run', engineName: engineAvailable, note: `Not transcribed yet — local engine ${engineAvailable} is available.`, segments: [] };
  }
  if (source === 'sample') {
    return { status: 'sample', engineName: '', note: 'Sample transcript (synthetic).', segments: [] };
  }
  return { status: 'none', engineName: '', note: engineError ? `${NO_ENGINE_NOTE} (${engineError})` : NO_ENGINE_NOTE, segments: [] };
}

// ── keyframes: scoring decoded pixels ────────────────────────────────────────────────────

export function rgbaToLuma(rgba, width, height) {
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
  }
  return out;
}

/** Mean, standard deviation, Laplacian variance (sharpness) and a 32-bin histogram. */
export function frameStats(luma, width, height) {
  const n = width * height;
  let sum = 0;
  const hist = new Float32Array(32);
  for (let i = 0; i < n; i++) {
    sum += luma[i];
    hist[Math.min(31, Math.floor(luma[i] / 8))] += 1;
  }
  const mean = sum / n;
  let varSum = 0;
  for (let i = 0; i < n; i++) varSum += (luma[i] - mean) ** 2;
  let lapSum = 0;
  let lapSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = luma[i - 1] + luma[i + 1] + luma[i - width] + luma[i + width] - 4 * luma[i];
      lapSum += lap;
      lapSq += lap * lap;
      count++;
    }
  }
  const lapMean = count ? lapSum / count : 0;
  for (let b = 0; b < 32; b++) hist[b] /= n;
  return {
    mean,
    std: Math.sqrt(varSum / n),
    sharpness: count ? lapSq / count - lapMean * lapMean : 0,
    histogram: Array.from(hist)
  };
}

/** 0 = identical tonal distribution, 1 = disjoint. */
export function histogramDistance(a, b) {
  if (!a || !b) return 1;
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - (b[i] || 0));
  return d / 2;
}

/** Quality in 0..1 from sharpness, contrast and change from the previous frame; or a reject reason. */
export function scoreFrame(stats, sceneChange, opts = DEFAULT_KEYFRAME_OPTIONS) {
  const o = { ...DEFAULT_KEYFRAME_OPTIONS, ...opts };
  let reject = null;
  if (stats.mean < o.minLumaMean) reject = 'near-black';
  else if (stats.mean > o.maxLumaMean) reject = 'blown-out';
  else if (stats.std < o.minLumaStd) reject = 'blank';
  else if (stats.sharpness < o.minSharpness) reject = 'blurry';
  const sharp = stats.sharpness / (stats.sharpness + o.sharpnessHalf);
  const contrast = Math.min(1, stats.std / 64);
  const change = Math.max(0, Math.min(1, sceneChange));
  const score = 0.5 * sharp + 0.3 * contrast + 0.2 * change;
  return { score: Math.round(score * 1000) / 1000, sharp, contrast, change, reject };
}

/** Evenly spaced sample times strictly inside (0, duration). Empty when duration is unknown. */
export function planSampleTimes(duration, count) {
  if (!Number.isFinite(duration) || duration <= 0 || count < 1) return [];
  const times = [];
  for (let i = 0; i < count; i++) times.push(Math.round(((i + 0.5) * duration / count) * 1000) / 1000);
  return times;
}

/**
 * candidates: [{ timestamp, stats, ...anything }] in time order, each from a decoded frame.
 * Rejects near-black / blown-out / blank / blurry frames, scores the rest (scene change is
 * measured against the previous decoded candidate), keeps the best `max` that are at least
 * `minSpacingSec` apart, and returns them in time order.
 */
export function selectKeyframes(candidates, opts = DEFAULT_KEYFRAME_OPTIONS) {
  const o = { ...DEFAULT_KEYFRAME_OPTIONS, ...opts };
  const scored = [];
  const rejected = [];
  let prevHist = null;
  for (const c of candidates) {
    const change = prevHist ? histogramDistance(prevHist, c.stats.histogram) : 1;
    prevHist = c.stats.histogram;
    const q = scoreFrame(c.stats, change, o);
    const item = { ...c, qualityScore: q.score, sceneChange: Math.round(q.change * 1000) / 1000 };
    if (q.reject) rejected.push({ ...item, reject: q.reject });
    else scored.push(item);
  }
  const kept = [];
  for (const c of [...scored].sort((a, b) => b.qualityScore - a.qualityScore)) {
    if (kept.length >= o.max) break;
    if (kept.some((k) => Math.abs(k.timestamp - c.timestamp) < o.minSpacingSec)) continue;
    kept.push(c);
  }
  kept.sort((a, b) => a.timestamp - b.timestamp);
  return { selected: kept, rejected };
}

// ── the sample walkthrough (synthetic; labelled as such) ─────────────────────────────────

export const SAMPLE_NAME = 'SAMPLE_Studio_Walkthrough (synthetic)';

export function sampleWalkthrough() {
  return {
    fileName: SAMPLE_NAME,
    mediaType: 'video',
    duration: 50,
    resolution: '640x360 (drawn)',
    keyframes: [
      { timestamp: 4, title: 'RACK EPP-01 & TOP PATCH PANEL' },
      { timestamp: 15, title: 'STUDIO CONTROL ROOM / VOL-02' },
      { timestamp: 28, title: 'MAC PRO 2019 / AVID HDX PCIE CARD' },
      { timestamp: 42, title: 'ANALOG CONVERTER ADC-01 & MADI PORTS' }
    ],
    transcriptText: [
      '[00:04] Auditor 1: Commencing field audit walk-through of Studio Test rack. Inspecting patch panel EPP-01 at top of rack.',
      '[00:15] Auditor 1: Moving to Studio Control Room console. Volume controller VOL-02 audio ports 1 and 2 verified connected.',
      '[00:28] Auditor 2: Inspecting Mac Pro 2019 chassis MAC-02. PCIe option slot 1 houses Avid Pro Tools HDX PCIe card with Mini-DigiLink Port 1, Port 2, and 8-pin Mini-DIN Sync port.',
      '[00:42] Auditor 1: Analog to Digital Converter ADC-01 MADI multichannel link active on ports 1 through 8. Port 9 is struck out.'
    ].join('\n')
  };
}

// ── result + report ──────────────────────────────────────────────────────────────────────

/**
 * source: 'sample' | 'recording'
 * keyframes: [{ timestamp, dataUrl, width, height, qualityScore, title? }]
 * keyframeInfo: { status: 'decoded' | 'none' | 'sample' | 'failed', note, candidates, rejected }
 * transcript: from resolveTranscript (or { status: 'sample', segments } for the sample)
 */
export function buildResult({ source, fileName, mediaType, duration, resolution, keyframes = [], keyframeInfo = {}, transcript, tagRegexes, tagOptions = {} }) {
  const { segments, tags } = indexTags(transcript.segments || [], tagRegexes || compileTagPatterns().regexes, tagOptions);
  const result = {
    source,
    fileName,
    mediaType,
    duration: Number.isFinite(duration) ? duration : null,
    durationLabel: formatTime(duration),
    resolution: resolution || 'unknown',
    keyframes: keyframes.map((k) => ({ ...k, timestampLabel: formatTime(k.timestamp) })),
    keyframeInfo,
    transcript: { ...transcript, segments },
    tags
  };
  result.markdown = buildReport(result);
  return result;
}

function sourceLine(r) {
  return r.source === 'sample'
    ? 'SAMPLE DATA — synthetic walkthrough, not from a recording. Do not use as audit evidence.'
    : `Recording — \`${r.fileName}\``;
}

export function buildReport(r) {
  const sample = r.source === 'sample';
  let md = `# Audio & Video Transcription Audit${sample ? ' (SAMPLE DATA)' : ''}\n\n`;
  md += `> **Data source**: ${sourceLine(r)}\n\n`;
  md += `| Field | Value |\n| --- | --- |\n`;
  md += `| Source | ${sample ? 'sample (synthetic)' : 'recording'} |\n`;
  md += `| Media | \`${r.fileName}\` (${r.mediaType}) |\n`;
  md += `| Duration | ${r.durationLabel} |\n`;
  md += `| Resolution | ${r.resolution} |\n`;
  md += `| Keyframes | ${r.keyframes.length} — ${r.keyframeInfo.note || r.keyframeInfo.status || '—'} |\n`;
  md += `| Transcript | ${r.transcript.status}${r.transcript.engineName ? ` (${r.transcript.engineName})` : ''} — ${r.transcript.note || ''} |\n\n`;
  md += `---\n\n`;

  if (r.keyframes.length) {
    md += `## Keyframe Image Set${sample ? ' (drawn placeholders — SAMPLE)' : ''}\n\n`;
    r.keyframes.forEach((kf, i) => {
      const title = kf.title || `Frame at ${kf.timestampLabel}`;
      md += `![${sample ? 'SAMPLE ' : ''}Frame ${kf.timestampLabel} - ${title}](${kf.dataUrl})\n`;
      const q = kf.qualityScore == null ? 'n/a (sample)' : `${Math.round(kf.qualityScore * 100)}%`;
      md += `*Figure ${i + 1}: [${kf.timestampLabel}] ${title} — ${kf.width}x${kf.height}, quality ${q}*\n\n`;
    });
    md += `---\n\n`;
  }

  md += `## Timestamped Transcript${sample ? ' (SAMPLE)' : ''}\n\n`;
  if (!r.transcript.segments.length) {
    md += `_${r.transcript.note || NO_ENGINE_NOTE}_\n`;
  } else {
    for (const seg of r.transcript.segments) {
      let text = seg.text;
      for (const span of seg.tagSpans || seg.detectedTags) text = text.split(span).join(`**${span}**`);
      md += `- **[${seg.timestampLabel}]${seg.speaker ? ' ' + seg.speaker : ''}**: ${text}\n`;
    }
  }

  md += `\n---\n\n## Detected Equipment Tags\n\n`;
  if (!r.tags.length) md += `_None found in the transcript._\n`;
  else {
    md += `| Tag | Occurrences | Timecodes |\n| --- | --- | --- |\n`;
    for (const t of r.tags) md += `| \`${t.tag}\` | ${t.occurrences.length} | ${t.occurrences.map((o) => o.timestampLabel).join(', ')} |\n`;
  }
  return md;
}

/** The sample walkthrough as a result. drawFrame(title, timestamp) → dataUrl of a drawn placeholder. */
export function sampleResult(tagRegexes, drawFrame = () => '', tagOptions = {}) {
  const s = sampleWalkthrough();
  return buildResult({
    source: 'sample',
    fileName: s.fileName,
    mediaType: s.mediaType,
    duration: s.duration,
    resolution: s.resolution,
    keyframes: s.keyframes.map((k) => ({ ...k, dataUrl: drawFrame(k.title, k.timestamp), width: 640, height: 360, qualityScore: null })),
    keyframeInfo: { status: 'sample', note: 'drawn placeholders, not decoded frames (SAMPLE)' },
    transcript: { status: 'sample', engineName: '', note: 'Sample transcript (synthetic, SAMPLE DATA).', segments: parseTranscriptText(s.transcriptText) },
    tagRegexes,
    tagOptions
  });
}
