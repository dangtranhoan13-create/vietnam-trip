import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanGeminiKey, nextRate, parseLine1, parseTwoLines, TR_RATES } from '../frontend/modules/translate/parsers.js';
import { floatToPcm16Base64 } from '../frontend/modules/translate/audio-codec.js';
import { createTranslateModule } from '../frontend/modules/translate/index.js';
import { createAppServer } from '../backend/server.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
}

test('parsers: key sanitization, rate cycling up to 1.25x & 1.4x, and 2-line streaming output', () => {
  assert.equal(cleanGeminiKey('  "AQ.Ab8TestKey"  '), 'AQ.Ab8TestKey');
  assert.deepEqual(TR_RATES, [0.85, 1.0, 1.15, 1.25, 1.4]);
  assert.equal(nextRate(1.15), 1.25);
  assert.equal(nextRate(1.25), 1.4);
  assert.equal(nextRate(1.4), 0.85);

  const l1 = parseLine1('VI|Tô phở bò này bao nhiêu tiền?');
  assert.deepEqual(l1, { srcLang: 'zh-TW', tgtLang: 'vi-VN', tgtText: 'Tô phở bò này bao nhiêu tiền?' });

  const two = parseTwoLines('TW|我每天選擇一個快樂。\nMỗi ngày tôi chọn một niềm vui.');
  assert.deepEqual(two, {
    srcLang: 'vi-VN',
    srcText: 'Mỗi ngày tôi chọn một niềm vui.',
    tgtLang: 'zh-TW',
    tgtText: '我每天選擇一個快樂。',
  });
  assert.equal(parseTwoLines('EMPTY').tgtText, '');
});

test('audio-codec: downsamples 48kHz Float32 audio into 16kHz Int16 PCM base64', () => {
  const f48 = new Float32Array(2048);
  for (let i = 0; i < f48.length; i++) f48[i] = Math.sin(i * 0.1) * 0.5;
  const b64 = floatToPcm16Base64(f48, 48000);
  const raw = Buffer.from(b64, 'base64');
  assert.equal(raw.length / 2, 682);
});

test('Translate module: direction switch + continuous text-only mode keeps single recognition session without restarts', async () => {
  const instances = [];
  class FakeSpeechRec {
    constructor() { instances.push(this); }
    start() { this.started = true; }
    stop() { this.onend && this.onend(); }
    abort() { this.aborted = true; }
  }

  const mod = createTranslateModule({
    storage: makeMemoryStorage(),
    speechRecFactory: () => FakeSpeechRec,
    translateFreeImpl: async (text, src, tgt) => (tgt === 'zh-TW' ? '我選擇快樂' : 'Tôi chọn niềm vui'),
  });

  // 1. Default direction is vi-VN -> zh-TW; turn speaker OFF (Text-Only) & start continuous listening
  mod.setMuted(true);
  mod.toggleInstant();
  assert.equal(mod.getState().active, true);
  assert.equal(mod.getState().dualLang, 'vi-VN');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].continuous, true);
  assert.equal(instances[0].lang, 'vi-VN');

  // 2. Final spoken Vietnamese utterance -> updates target-only big screen with Chinese & does NOT restart rec
  instances[0].onresult({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'Tôi chọn niềm vui' } }],
  });
  await new Promise(r => setTimeout(r, 40));

  assert.equal(mod.getState().liveTarget, '我選擇快樂');
  assert.equal(mod.getState().liveTargetLang, 'zh-TW');
  assert.equal(mod.getState().dualLang, 'vi-VN'); // never auto-flips
  assert.equal(instances.length, 1); // zero restarts -> zero Android start beeps!

  // 3. Switch direction to zh-TW -> vi-VN while active -> cleanly switches recognition to zh-TW
  mod.setDirection('zh-TW');
  assert.equal(mod.getState().dualLang, 'zh-TW');
  assert.equal(mod.getState().liveTargetLang, 'vi-VN');
  assert.equal(instances.at(-1).lang, 'zh-TW');

  // 4. Toggle off stops cleanly
  mod.toggleInstant();
  assert.equal(mod.getState().active, false);
  mod.stop();
});

test('Backend server: serves health, static frontend modules, translate API, and blocks private files', async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => [[['Xin chào', '你好']]],
  });
  const server = createAppServer({ apiKey: '', fetchImpl: fakeFetch });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const h = await fetch(`${base}/api/health`);
    assert.equal(h.status, 200);
    const hJson = await h.json();
    assert.equal(hJson.ok, true);

    const htmlRes = await fetch(`${base}/vietnam-trip-planner.html`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type'), /text\/html/);

    const modRes = await fetch(`${base}/frontend/main.js`);
    assert.equal(modRes.status, 200);
    assert.match(modRes.headers.get('content-type'), /javascript/);

    const blocked1 = await fetch(`${base}/backend/server.js`);
    assert.equal(blocked1.status, 403);
    const blocked2 = await fetch(`${base}/json.json`);
    assert.equal(blocked2.status, 403);

    const trRes = await fetch(`${base}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '你好', dir: 'zh-TW' }),
    });
    assert.equal(trRes.status, 200);
    const trJson = await trRes.json();
    assert.equal(trJson.tgtText, 'Xin chào');
    assert.equal(trJson.tgtLang, 'vi-VN');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
