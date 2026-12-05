import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { afterWakePhrase, defaultExerciseCatalogue, defaultWakePhrase, parseCommand } from '@spotr/domain';
import { decideTranscript, elevenLabsTranscript } from '../../src/voice/confidence.ts';
import { createConversation } from '../../src/voice/conversation.ts';
import { realtimeKeyterms } from '../../src/voice/keyterms.ts';
import { confirmationReply } from '../../src/voice/session.ts';

const { values } = parseArgs({ options: {
  count: { type: 'string', default: '200' },
  conversations: { type: 'string', default: '15' },
  snr: { type: 'string', default: '20,10,5,0' },
  engines: { type: 'string', default: 'elevenlabs,apple' },
  apple: { type: 'string' },
  baseline: { type: 'string', default: '0f4f864' },
  out: { type: 'string', default: join(homedir(), 'spotr-voice-eval') },
  concurrency: { type: 'string', default: '3' },
  manifest: { type: 'boolean' },
  'realtime-barge': { type: 'boolean' },
  'allow-provider-logging': { type: 'boolean' },
} });
const voices = [
  { voiceId: 'cgSgspJ2msm6clMCkdW9', accent: 'US' },
  { voiceId: 'JBFqnCBsd6RMkjVDRZzb', accent: 'UK' },
  { voiceId: 'IKne3meq5aSn9XLyUdCD', accent: 'AU' },
];
const equipment = [
  ['bench press', 'barbell bench press - medium grip'],
  ['back squat', 'barbell squat'],
  ['barbell deadlift', 'barbell deadlift'],
  ['lat pulldown', 'wide-grip lat pulldown'],
];
const wakes = ['hey spotr', 'hey spotter', 'hey spot her', 'hey spotted', 'a spotter', 'hey sporter'];
const styles = ['normal', 'fast', 'muffled', 'quiet', 'breathless'];
const fixed = [
  { text: 'hey spotter', expected: { type: 'wake' } },
  { text: 'log sixty kilos for eight', expected: { type: 'log', reps: 8, kg: 60 } },
  { text: 'log sixty one kilos for eight', expected: { type: 'log', reps: 8, kg: 61 }, prior: { reps: 8, weight: { value: 60, unit: 'kg' } }, expectConfirmation: true },
  { text: 'yes', expected: { type: 'confirm' } },
  { text: 'what did I log', expected: { type: 'question' } },
  { text: 'actually that was seven reps', expected: { type: 'correct', reps: 7 } },
  { text: 'log sixty one kilos for eight', expected: { type: 'log', reps: 8, kg: 61 }, prior: { reps: 7, weight: { value: 60, unit: 'kg' } }, expectConfirmation: true },
  { text: 'no', prompt: 'Confirm: Log sixty one kilos for eight?', expected: { type: 'discard' }, expectBarge: true },
  { text: "that's all", expected: { type: 'end' } },
  { text: 'log nine reps', expected: { type: 'ignored' } },
];
const chatter = ['those plates go on the other rack', 'can you spot me later', 'hey coach pass the water', 'hey speaker, lower the volume'];
const rows = Array.from({ length: Number(values.count) }, (_, i) => {
  const index = i % 4;
  const reps = 4 + i % 12;
  const kg = 25 + 5 * (i % 20);
  const [exercise, exerciseName] = equipment[Math.floor(i / 4) % equipment.length];
  const wake = wakes[Math.floor(i / 4) % wakes.length];
  const examples = [
    { text: `${wake}, log ${kg} kilos for ${reps}`, expected: { type: 'log', reps, kg } },
    { text: `${wake}, start ${exercise}`, expected: { type: 'start', exercise: exerciseName } },
    { text: `${wake}, log ${reps} reps`, expected: { type: 'log', reps } },
    { text: chatter[Math.floor(i / 4) % chatter.length], expected: { type: 'ignored' } },
  ];
  return { ...examples[index], id: `u${i}`, ...voices[i % voices.length], style: styles[i % styles.length] };
});
for (let i = 0; i < Number(values.conversations); i++) {
  for (const [turn, step] of fixed.entries()) {
    rows.push({ ...step, id: `c${i}-${turn}`, conversation: i, turn, ...voices[i % voices.length], style: styles[Math.floor(i / voices.length) % styles.length] });
  }
}
mkdirSync(values.out, { recursive: true });
const save = (file, value) => writeFileSync(join(values.out, file), JSON.stringify(value, null, 2));
save('manifest.json', rows);
if (values.manifest) process.exit(0);
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error('ELEVENLABS_API_KEY is required to synthesize the synthetic corpus.');
const engines = values.engines.split(',');
if (engines.includes('apple') && !values.apple) throw new Error('Pass --apple with a compiled, authorized Apple Speech CLI.');
const ratios = values.snr.split(',').map(Number);
if (ratios.some(snr => !Number.isFinite(snr))) throw new Error('Pass numeric SNR values separated by commas.');
const concurrency = Number(values.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 5) throw new Error('Pass concurrency between 1 and 5.');
const oldSource = execFileSync('git', ['show', `${values.baseline}:apps/mobile/src/voice/wake.ts`], { encoding: 'utf8' });
const oldWake = (await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(oldSource))}`)).afterWakePhrase;
const sampleRate = 16_000;
const gamma = { fast: 'atempo=1.3', muffled: 'lowpass=f=900', quiet: 'volume=0.35', breathless: 'atempo=1.15,acompressor=threshold=0.1:ratio=3', normal: 'anull' };
const corpusHash = createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 12);
const files = join(values.out, 'audio', corpusHash);
mkdirSync(files, { recursive: true });
const terms = realtimeKeyterms(defaultWakePhrase, defaultExerciseCatalogue);
const termsHash = createHash('sha256').update(JSON.stringify(terms)).digest('hex').slice(0, 12);

async function provider(path, body, contentType) {
  const response = await fetch(`https://api.elevenlabs.io/v1${path}`, {
    method: 'POST', headers: { 'xi-api-key': key, ...(contentType ? { 'Content-Type': contentType } : {}) },
    body, signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`ElevenLabs ${path.split('?')[0]}: HTTP ${response.status}`);
  return response;
}

async function speech(text, voice, style = 'normal') {
  const hash = createHash('sha256').update(`${voice}:eleven_flash_v2_5:${text}`).digest('hex').slice(0, 24);
  const file = join(files, `${hash}.mp3`);
  if (!existsSync(file)) {
    const body = JSON.stringify({ text, model_id: 'eleven_flash_v2_5' });
    const response = await provider(`/text-to-speech/${voice}/stream?enable_logging=false`, body, 'application/json');
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-af', gamma[style], '-ar', String(sampleRate), '-ac', '1', '-f', 'f32le', 'pipe:1']);
  return new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
}

const rms = pcm => Math.sqrt(pcm.reduce((sum, value) => sum + value ** 2, 0) / pcm.length);
const bargeOffset = 4800;
function audioMix(file, foreground, crowd, snr, prompt) {
  const count = foreground.length + (prompt ? bargeOffset : 0);
  const noise = new Float32Array(count);
  const signal = new Float32Array(count);
  signal.set(foreground, prompt ? bargeOffset : 0);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const hit = Math.exp(-16 * (t % 0.71));
    const clang = hit * (Math.sin(t * 2 * Math.PI * 1327) + 0.6 * Math.sin(t * 2 * Math.PI * 1779));
    const music = Math.sin(t * 2 * Math.PI * 92) * Math.exp(-7 * (t % 0.46));
    noise[i] = 0.35 * clang + 0.25 * music + 1.2 * crowd[i % crowd.length];
  }
  const gain = rms(signal) / rms(noise) * 10 ** (-snr / 20);
  const echoGain = prompt ? 0.6 * rms(foreground) / rms(prompt) : 0;
  for (let i = 0; i < count; i++) signal[i] += noise[i] * gain + (prompt?.[i] ?? 0) * echoGain;
  if (prompt) {
    let cross = 0;
    let energy = 0;
    for (let i = 0; i < Math.min(bargeOffset, prompt.length); i++) {
      cross += signal[i] * prompt[i];
      energy += prompt[i] ** 2;
    }
    const estimate = energy ? cross / energy : 0;
    for (let i = 0; i < Math.min(count, prompt.length); i++) signal[i] -= prompt[i] * estimate;
  }
  const peak = signal.reduce((value, sample) => Math.max(value, Math.abs(sample)), 1);
  const pcm = Buffer.alloc(count * 2);
  signal.forEach((sample, i) => pcm.writeInt16LE(Math.round(sample / peak * 32767), i * 2));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', String(sampleRate), '-ac', '1', '-i', 'pipe:0', file], { input: pcm });
}

async function recognize(file, engine) {
  if (engine === 'apple') {
    const output = execFileSync(values.apple, [file, ...terms], { encoding: 'utf8', timeout: 35000 });
    return JSON.parse(output);
  }
  if (engine !== 'elevenlabs') throw new Error(`Unknown engine: ${engine}`);
  const body = new FormData();
  body.set('file', new Blob([readFileSync(file)], { type: 'audio/wav' }), 'synthetic.wav');
  body.set('model_id', 'scribe_v2');
  body.set('language_code', 'eng');
  body.set('timestamps_granularity', 'word');
  body.set('tag_audio_events', 'false');
  for (const term of terms) body.append('keyterms', term);
  const result = await (await provider(`/speech-to-text?enable_logging=${!!values['allow-provider-logging']}`, body)).json();
  return elevenLabsTranscript(result.text, result.words);
}

async function realtimeBarge(file, prompt, promptMs) {
  const { token } = await (await provider('/single-use-token/realtime_scribe')).json();
  const query = new URLSearchParams({
    token, model_id: 'scribe_v2_realtime', language_code: 'eng', audio_format: 'pcm_16000',
    commit_strategy: 'vad', enable_logging: String(!!values['allow-provider-logging']),
  });
  for (const term of terms) query.append('keyterms', term);
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', 'pipe:1']);
  const socket = new WebSocket(`wss://api.elevenlabs.io/v1/speech-to-text/realtime?${query}`);
  const state = createConversation(() => {});
  state.final({ text: defaultWakePhrase }, defaultWakePhrase);
  let startedAt;
  let firstPartialMs;
  let cancellationMs;
  let cancellationText;
  let failure;
  let ready;
  const started = new Promise(resolve => { ready = resolve; });
  socket.onerror = () => { failure = new Error('Realtime eval WebSocket error'); ready(); };
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.message_type === 'session_started') ready();
    if (message.message_type.endsWith('error') || message.message_type === 'quota_exceeded') {
      failure = new Error(`Realtime eval failed: ${message.message_type}`);
      ready();
    }
    if (message.message_type !== 'partial_transcript' || startedAt === undefined || cancellationMs !== undefined) return;
    const elapsed = performance.now() - startedAt;
    if (!message.text.trim()) return;
    const latency = Math.round(elapsed - bargeOffset * 1000 / sampleRate);
    firstPartialMs ??= latency;
    if (elapsed < promptMs) state.partial(message.text, prompt, () => {
      cancellationMs = latency;
      cancellationText = message.text;
    });
  };
  try {
    await Promise.race([started, delay(6000, undefined, { ref: false }).then(() => {
      throw new Error('Realtime eval session startup timed out');
    })]);
    if (failure) throw failure;
    startedAt = performance.now();
    const chunkSize = 3200;
    const chunks = Math.ceil(pcm.length / chunkSize) + Math.ceil(promptMs / 100) + 10;
    for (let i = 0; i < chunks && cancellationMs === undefined; i++) {
      if (failure) throw failure;
      await delay(Math.max(0, startedAt + (i + 1) * 100 - performance.now()));
      const chunk = pcm.subarray(i * chunkSize, (i + 1) * chunkSize);
      socket.send(JSON.stringify({ message_type: 'input_audio_chunk',
        audio_base_64: (chunk.length ? chunk : Buffer.alloc(chunkSize)).toString('base64'), sample_rate: sampleRate, commit: false }));
    }
    if (failure) throw failure;
    return { firstPartialMs, cancellationMs, cancellationText };
  } finally {
    state.close();
    socket.close();
  }
}

async function parallelMap(items, transform) {
  const output = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      output[index] = await transform(items[index]);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return output;
}

const crowd = await speech('Can you pass me that towel? This machine is free. I am doing cardio next. The music is loud today.', voices[1].voiceId);
const results = [];
for (const engine of engines) {
  for (const snr of ratios) {
    const heard = new Map(await parallelMap(rows, async row => {
      const variant = row.prompt ? '-aec' : '';
      const file = join(files, `${row.id}-${snr}dB${variant}.wav`);
      const prompt = row.prompt && await speech(row.prompt, voices[0].voiceId);
      if (!existsSync(file)) {
        const foreground = await speech(row.text, row.voiceId, row.style);
        audioMix(file, foreground, crowd, snr, prompt);
      }
      const cache = join(files, `${engine}-${row.id}-${snr}${variant}-${termsHash}.json`);
      const transcript = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : await recognize(file, engine);
      if (!existsSync(cache)) writeFileSync(cache, JSON.stringify(transcript));
      let realtime;
      if (prompt && engine === 'elevenlabs' && values['realtime-barge']) {
        const realtimeCache = join(files, `realtime-partials-${row.id}-${snr}${variant}-${termsHash}.json`);
        realtime = existsSync(realtimeCache) ? JSON.parse(readFileSync(realtimeCache, 'utf8')) :
          await realtimeBarge(file, row.prompt, prompt.length * 1000 / sampleRate);
        if (!existsSync(realtimeCache)) writeFileSync(realtimeCache, JSON.stringify(realtime));
      }
      return [row.id, { transcript, realtime }];
    }));
    let state, pending, previousGroup;
    for (const row of rows) {
      if (row.conversation === undefined || previousGroup !== row.conversation) {
        state?.close();
        state = createConversation(() => {});
        pending = false;
      }
      previousGroup = row.conversation;
      const { transcript, realtime } = heard.get(row.id);
      let barged = false;
      if (row.prompt) state.partial(transcript.text, row.prompt, () => { barged = true; });
      const wasActive = state.isActive();
      const command = !row.prompt || barged ? state.final(transcript, defaultWakePhrase) : null;
      const reply = command && pending && confirmationReply(command.text);
      if (reply) pending = false;
      const parsed = !reply && !pending && command && parseCommand(command, defaultExerciseCatalogue, 'kg', row.prior);
      if (parsed) pending = decideTranscript(parsed, command, row.prior) === 'confirm';
      const intent = parsed?.intent;
      const type = reply || intent?.kind || (wasActive && !state.isActive() ? 'end' : !wasActive && state.isActive() && !command ? 'wake' : command ? 'unsupported' : 'ignored');
      const reps = intent?.metrics?.reps;
      const weight = intent?.metrics?.weight;
      const exercise = intent?.exercise?.name?.toLowerCase();
      const expected = row.expected;
      const wakeHit = Boolean(afterWakePhrase(transcript, defaultWakePhrase));
      const baselineWakeHit = Boolean(oldWake(transcript, defaultWakePhrase));
      const slots = {
        reps: expected.reps === undefined ? undefined : reps === expected.reps,
        kg: expected.kg === undefined ? undefined : weight?.unit === 'kg' && weight.value === expected.kg,
        exercise: expected.exercise === undefined ? undefined : exercise === expected.exercise,
      };
      results.push({
        id: row.id, engine, snr, accent: row.accent, style: row.style, expected, transcript: transcript.text,
        wakeExpected: row.conversation === undefined ? expected.type !== 'ignored' : expected.type === 'wake',
        wakeHit, baselineWakeHit, type, slots, confirmation: row.expectConfirmation ? pending : undefined,
        barged: row.expectBarge ? barged && reply === row.expected.type : undefined,
        realtime,
        conversation: row.conversation,
        success: type === expected.type && Object.values(slots).every(value => value !== false) && (!row.expectConfirmation || pending),
      });
    }
    state?.close();
    save('results.json', results);
    console.log(`${engine}, ${snr} dB: ${rows.length} clips scored`);
  }
}

const table = [
  '| Engine | SNR | Accent | Wake before → after | False wake before → after | Intent + slots | Exercise / kg / reps slots | Conversation turns | Barge text replay |',
  '|---|---:|---|---|---|---|---|---|---|',
];
const rate = (items, predicate) => items.length ? `${items.filter(predicate).length}/${items.length}` : '—';
for (const engine of engines) for (const snr of ratios) for (const accent of voices.map(v => v.accent)) {
  const group = results.filter(r => r.engine === engine && r.snr === snr && r.accent === accent);
  if (!group.length) continue;
  const wake = group.filter(r => r.wakeExpected);
  const noWake = group.filter(r => !r.wakeExpected);
  const standalone = group.filter(r => r.conversation === undefined);
  const turns = group.filter(r => r.conversation !== undefined);
  const barges = turns.filter(r => r.barged !== undefined);
  const slots = ['exercise', 'kg', 'reps'].map(slot => rate(group.filter(r => r.slots[slot] !== undefined), r => r.slots[slot])).join(' · ');
  table.push(`| ${engine} | ${snr} | ${accent} | ${rate(wake, r => r.baselineWakeHit)} → ${rate(wake, r => r.wakeHit)} | ${rate(noWake, r => r.baselineWakeHit)} → ${rate(noWake, r => r.wakeHit)} | ${rate(standalone, r => r.success)} | ${slots} | ${rate(turns, r => r.success)} | ${rate(barges, r => r.barged)} |`);
}
writeFileSync(join(values.out, 'scores.md'), table.join('\n') + '\n');
if (values['realtime-barge']) {
  const timing = [
    '| SNR | Cancels before prompt ends | Cancellation latency (median / range, ms) | Cancellation partial matches intended reply | Premature cancels |',
    '|---:|---:|---:|---:|---:|',
  ];
  for (const snr of ratios) {
    const group = results.filter(row => row.snr === snr && row.realtime);
    if (!group.length) continue;
    const cancellations = group.map(row => row.realtime.cancellationMs);
    const hits = cancellations.filter(ms => ms >= 0).sort((a, b) => a - b);
    const matches = group.filter(row => row.realtime.cancellationMs >= 0 &&
      confirmationReply(row.realtime.cancellationText) === row.expected.type).length;
    const median = hits.length ? Math.round((hits[Math.floor((hits.length - 1) / 2)] + hits[Math.floor(hits.length / 2)]) / 2) : null;
    timing.push(`| ${snr} | ${hits.length}/${group.length} | ${median === null ? '—' : `${median} / ${hits[0]}–${hits.at(-1)}`} | ${matches}/${group.length} | ${cancellations.filter(ms => ms < 0).length} |`);
  }
  writeFileSync(join(values.out, 'barge-timing.md'), timing.join('\n') + '\n');
}
