// node --test tests/*.test.mjs  (from the CAPTURE.Transcribe folder)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseTimecode, formatTime, parseTranscriptText, compileTagPatterns, indexTags,
  resolveTranscript, buildResult, sampleResult, NO_ENGINE_NOTE, canonicalTag,
  frameStats, selectKeyframes, planSampleTimes, histogramDistance
} from '../transcribe-core.mjs';

const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
const { regexes } = compileTagPatterns(config.tagPatterns);

test('timecodes parse and format', () => {
  assert.equal(parseTimecode('02:03'), 123);
  assert.equal(parseTimecode('1:02:03'), 3723);
  assert.equal(parseTimecode('00:00:01,500'), 1.5);
  assert.equal(parseTimecode('hello'), null);
  assert.equal(formatTime(3723), '1:02:03');
  assert.equal(formatTime(NaN), '—');
});

test('tags parsed from given text map to their timecodes', () => {
  const segs = parseTranscriptText([
    '[00:12] Tech: Checking ADC-01 and the patch panel EPP-02.',
    '00:47 - Moving on, ADC-01 output confirmed.',
    'continued on the same segment, see XYZ-123',
    '1:02:03 Nothing tagged here.'
  ].join('\n'));
  assert.equal(segs.length, 3);
  assert.equal(segs[0].speaker, 'Tech');
  const { tags, segments } = indexTags(segs, regexes);
  const byTag = Object.fromEntries(tags.map((t) => [t.tag, t.occurrences.map((o) => o.timestampLabel)]));
  assert.deepEqual(byTag, { 'ADC-01': ['00:12', '00:47'], 'EPP-02': ['00:12'], 'XYZ-123': ['00:47'] });
  assert.deepEqual(segments[2].detectedTags, []);
});

test('SRT / VTT cues parse with start times', () => {
  const srt = '1\n00:00:01,000 --> 00:00:03,000\nRack SW-04 is live.\n\n2\n00:01:05,250 --> 00:01:07,000\nSpeaker B: second cue\n';
  const segs = parseTranscriptText(srt);
  assert.deepEqual(segs.map((s) => [s.timestamp, s.speaker, s.text]), [[1, '', 'Rack SW-04 is live.'], [65.25, 'Speaker B', 'second cue']]);
  const vtt = 'WEBVTT\n\n00:02.000 --> 00:04.000\n<v Bob>Hello MAC-02\n';
  assert.equal(parseTranscriptText(vtt)[0].text, 'Hello MAC-02');
});

test('tag patterns come from config, not a device list', () => {
  const custom = compileTagPatterns(['\\bRK\\d{3}\\b']).regexes;
  const { tags } = indexTags(parseTranscriptText('00:01 RK101 next to ADC-01'), custom);
  assert.deepEqual(tags.map((t) => t.tag), ['RK101']);
  assert.ok(compileTagPatterns(['(']).errors.length === 1, 'bad pattern reported, not thrown');
});

test('a spoken tag (glued, as an engine writes it) indexes with the written one', () => {
  assert.equal(canonicalTag('EPP01'), 'EPP-01');
  assert.equal(canonicalTag('EPP 01'), 'EPP-01');
  assert.equal(canonicalTag('RK101x'), 'RK101x');
  const segs = parseTranscriptText('00:01 patch panel EPP01 is verified\n00:05 EPP-01 again');
  const { tags, segments } = indexTags(segs, regexes, { canonicalDash: config.tagCanonicalDash });
  assert.deepEqual(tags.map((t) => [t.tag, t.occurrences.map((o) => o.timestampLabel)]), [['EPP-01', ['00:01', '00:05']]]);
  assert.deepEqual(segments[0].tagSpans, ['EPP01'], 'the report bolds the words as spoken');
});

test('an available engine that has not been run produces nothing until asked', () => {
  const t = resolveTranscript({ source: 'recording', engineAvailable: 'whisper-tiny.en' });
  assert.equal(t.status, 'not-run');
  assert.equal(t.segments.length, 0);
});

test('a recording with no engine and no operator text yields no invented segments', () => {
  const transcript = resolveTranscript({ source: 'recording', engine: null });
  assert.equal(transcript.status, 'none');
  assert.equal(transcript.segments.length, 0);
  const r = buildResult({
    source: 'recording', fileName: 'rack_walk.mp4', mediaType: 'video', duration: 10, resolution: '320x240',
    keyframes: [], keyframeInfo: { status: 'decoded', note: '0 kept' }, transcript, tagRegexes: regexes
  });
  assert.equal(r.transcript.segments.length, 0);
  assert.equal(r.tags.length, 0);
  assert.ok(r.markdown.includes(NO_ENGINE_NOTE));
  assert.ok(!/SW-01|EPP-01|Audit sequence completed|Equipment rack inspection/.test(r.markdown), 'no stock sentences');
  assert.ok(!r.markdown.includes('SAMPLE'));
});

test('engine output and operator text are the only transcript sources', () => {
  const eng = resolveTranscript({ source: 'recording', engine: { name: 'test-engine', segments: [{ start: 3, end: 5, text: ' ADC-01 ok ' }] } });
  assert.equal(eng.status, 'engine');
  assert.deepEqual(eng.segments.map((s) => [s.timestamp, s.text]), [[3, 'ADC-01 ok']]);
  const silent = resolveTranscript({ source: 'recording', engine: { name: 'test-engine', segments: [] } });
  assert.equal(silent.status, 'empty');
  assert.equal(silent.segments.length, 0);
  const manual = resolveTranscript({ source: 'recording', engine: null, manualText: '[00:09] VOL-02 verified' });
  assert.equal(manual.status, 'manual');
  assert.equal(manual.segments[0].timestamp, 9);
});

test('report export says sample vs recording', () => {
  const sample = sampleResult(regexes, (title) => `data:image/png;base64,${title.length}`);
  assert.equal(sample.source, 'sample');
  assert.match(sample.markdown, /^# .*\(SAMPLE DATA\)/);
  assert.match(sample.markdown, /Data source\*\*: SAMPLE DATA/);
  assert.match(sample.markdown, /\| Source \| sample \(synthetic\) \|/);
  assert.equal(sample.tags.length, 4);

  const rec = buildResult({
    source: 'recording', fileName: 'walk.mov', mediaType: 'video', duration: 30, resolution: '1280x720',
    keyframes: [], keyframeInfo: { status: 'decoded' },
    transcript: resolveTranscript({ source: 'recording', manualText: '00:05 EPP-07 checked' }), tagRegexes: regexes
  });
  assert.match(rec.markdown, /\| Source \| recording \|/);
  assert.match(rec.markdown, /Data source\*\*: Recording — `walk.mov`/);
  assert.match(rec.markdown, /\| `EPP-07` \| 1 \| 00:05 \|/);
});

// Synthetic luma frames for the keyframe scorer.
function frame(kind, w = 64, h = 36) {
  const l = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (kind === 'black') l[i] = 3;
    else if (kind === 'flat') l[i] = 128;
    else if (kind === 'blur') l[i] = 60 + (x / w) * 120;               // smooth gradient
    else if (kind === 'checker') l[i] = ((x >> 2) + (y >> 2)) % 2 ? 220 : 30;
    else if (kind === 'stripes') l[i] = (x % 3 === 0) ? 200 : 60;
  }
  return frameStats(l, w, h);
}

test('keyframe scorer rejects black / blank / blurry and keeps sharp frames in time order', () => {
  const cands = [
    { timestamp: 0.5, stats: frame('black') },
    { timestamp: 1.5, stats: frame('checker') },
    { timestamp: 2.5, stats: frame('flat') },
    { timestamp: 3.5, stats: frame('blur') },
    { timestamp: 4.5, stats: frame('stripes') }
  ];
  const { selected, rejected } = selectKeyframes(cands, { max: 8, minSpacingSec: 1 });
  assert.deepEqual(rejected.map((r) => [r.timestamp, r.reject]), [[0.5, 'near-black'], [2.5, 'blank'], [3.5, 'blurry']]);
  assert.deepEqual(selected.map((s) => s.timestamp), [1.5, 4.5]);
  for (const s of selected) assert.ok(s.qualityScore > 0 && s.qualityScore <= 1);
  assert.ok(histogramDistance(frame('checker').histogram, frame('stripes').histogram) > 0.3);
  assert.deepEqual(planSampleTimes(10, 4), [1.25, 3.75, 6.25, 8.75]);
  assert.deepEqual(planSampleTimes(Infinity, 4), []);
});
