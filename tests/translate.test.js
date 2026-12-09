import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanGeminiKey,
  liveSystemPrompt,
  nextRate,
  parseLine1,
  parseTwoLines,
  splitSentences,
  stripCommittedPrefix,
  TR_RATES,
} from '../frontend/modules/translate/parsers.js';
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

test('parsers: key sanitization, rate cycling, sentence splitting, and Android cumulative prefix stripping', () => {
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

  assert.deepEqual(
    splitSentences('每天我都選擇一份快樂。明天再來，我們再一起去！真的嗎？'),
    ['每天我都選擇一份快樂。', '明天再來，我們再一起去！', '真的嗎？'],
  );
  assert.deepEqual(
    splitSentences('Giá là 2.500 đồng. Cảm ơn bạn rất nhiều!'),
    ['Giá là 2.500 đồng.', 'Cảm ơn bạn rất nhiều!'],
  );

  // Android Chrome continuous SpeechRecognition often repeats previous final transcript as prefix
  assert.equal(
    stripCommittedPrefix('Mỗi ngày tôi chọn một niềm vui dừng lại đi thôi', 'Mỗi ngày tôi chọn một niềm vui'),
    'dừng lại đi thôi',
  );
  assert.equal(
    stripCommittedPrefix('每天我都選擇一份快樂明天再來', '你好。每天我都選擇一份快樂'),
    '明天再來',
  );
  assert.equal(
    stripCommittedPrefix('Mỗi ngày tôi chọn một niềm vui', 'Mỗi ngày tôi chọn một niềm vui'),
    '',
  );

  assert.match(liveSystemPrompt('vi-VN'), /strictly from Vietnamese/i);
  assert.match(liveSystemPrompt('zh-TW'), /strictly from Taiwan Mandarin/i);
});

test('audio-codec: downsamples 48kHz Float32 audio into 16kHz Int16 PCM base64', () => {
  const f48 = new Float32Array(2048);
  for (let i = 0; i < f48.length; i++) f48[i] = Math.sin(i * 0.1) * 0.5;
  const b64 = floatToPcm16Base64(f48, 48000);
  const raw = Buffer.from(b64, 'base64');
  assert.equal(raw.length / 2, 682);
});

test('Translate module: browser-mic fallback strips Android cumulative prefix and appends sentence-by-sentence lines', async () => {
  const instances = [];
  const translatedInputs = [];
  class FakeSpeechRec {
    constructor() { instances.push(this); }
    start() { this.started = true; }
    stop() { this.onend && this.onend(); }
    abort() { this.aborted = true; }
  }

  const mod = createTranslateModule({
    storage: makeMemoryStorage(),
    speechRecFactory: () => FakeSpeechRec,
    translateFreeImpl: async (text, src, tgt) => {
      translatedInputs.push(text);
      if (tgt === 'zh-TW') {
        if (text.includes('dừng lại')) return '停下來吧。時間過得太快了！';
        return '每天我都選擇一份快樂。';
      }
      return 'Tôi chọn niềm vui.';
    },
  });

  // 1. Default direction is vi-VN -> zh-TW; turn speaker OFF (Text-Only) & start continuous listening
  mod.setMuted(true);
  mod.toggleInstant();
  assert.equal(mod.getState().active, true);
  assert.equal(mod.getState().dualLang, 'vi-VN');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].continuous, true);
  assert.equal(instances[0].lang, 'vi-VN');

  // 2. First final spoken Vietnamese utterance
  instances[0].onresult({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'Mỗi ngày tôi chọn một niềm vui' } }],
  });
  await new Promise(r => setTimeout(r, 40));

  // 3. Second final result repeats previous text as prefix (Android Chrome bug) -> only new delta is translated!
  instances[0].onresult({
    resultIndex: 1,
    results: [
      { isFinal: true, 0: { transcript: 'Mỗi ngày tôi chọn một niềm vui' } },
      { isFinal: true, 0: { transcript: 'Mỗi ngày tôi chọn một niềm vui dừng lại đi thôi' } },
    ],
  });
  await new Promise(r => setTimeout(r, 40));

  assert.deepEqual(translatedInputs, ['Mỗi ngày tôi chọn một niềm vui', 'dừng lại đi thôi']);
  assert.deepEqual(
    mod.getState().screenLines.map(l => l.text),
    ['每天我都選擇一份快樂。', '停下來吧。', '時間過得太快了！'],
  );
  assert.equal(mod.getState().dualLang, 'vi-VN'); // never auto-flips
  assert.equal(instances.length, 1); // zero restarts

  // 4. Switch direction to zh-TW -> vi-VN while active -> cleanly switches recognition to zh-TW
  mod.setDirection('zh-TW');
  assert.equal(mod.getState().dualLang, 'zh-TW');
  assert.equal(mod.getState().liveTargetLang, 'vi-VN');
  assert.equal(instances.at(-1).lang, 'zh-TW');

  // 5. Toggle off stops cleanly
  mod.toggleInstant();
  assert.equal(mod.getState().active, false);
  mod.stop();
});

test('Translate module: with Gemini API key, Big Screen uses silent getUserMedia + Gemini Live (zero SpeechRecognition beep)', async () => {
  let speechRecConstructed = 0;
  class ForbiddenSpeechRec {
    constructor() { speechRecConstructed++; }
    start() { }
    abort() { }
  }

  let gumCalls = 0;
  const fakeStream = { getAudioTracks: () => [{ enabled: true, stop() { } }], getTracks: () => [{ stop() { } }] };
  const sentFrames = [];
  let activeSock = null;
  class FakeWebSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      activeSock = this;
      setTimeout(() => this.onopen && this.onopen(), 5);
    }
    send(payload) { sentFrames.push(JSON.parse(payload)); }
    close() { this.readyState = 3; }
  }

  const origWindow = globalThis.window;
  globalThis.window = {
    AudioContext: class FakeAudioContext {
      constructor() { this.state = 'running'; this.sampleRate = 16000; this.currentTime = 0; this.destination = {}; }
      resume() { return Promise.resolve(); }
      createMediaStreamSource() { return { connect() { }, disconnect() { } }; }
      createAnalyser() { return { fftSize: 1024 }; }
      createScriptProcessor() { return { connect() { }, disconnect() { } }; }
      createGain() { return { gain: { value: 0, setValueAtTime() { } }, connect() { }, disconnect() { } }; }
    },
  };

  try {
    const storage = makeMemoryStorage();
    const mod = createTranslateModule({
      storage,
      speechRecFactory: () => ForbiddenSpeechRec,
      WebSocketImpl: FakeWebSocket,
      getUserMediaImpl: async () => { gumCalls++; return fakeStream; },
    });
    mod.setKey('AIzaFakeSilentKey1234567890');
    mod.setMuted(true);

    mod.toggleInstant();
    await new Promise(r => setTimeout(r, 30));

    assert.equal(gumCalls, 1);
    assert.equal(speechRecConstructed, 0); // NEVER triggers Android SpeechRecognizer chime!
    assert.equal(sentFrames.length, 1);
    assert.match(sentFrames[0].setup.systemInstruction.parts[0].text, /strictly from Vietnamese/i);

    // Simulate setupComplete + live streaming chunks + turnComplete with 2 sentences
    await activeSock.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
    await activeSock.onmessage({
      data: JSON.stringify({ serverContent: { outputTranscription: { text: '你好。' } } }),
    });
    assert.equal(mod.getState().liveTarget, '你好。');
    assert.equal(mod.getState().liveTargetFinal, false);
    assert.equal(mod.getState().phase, 'translating'); // Never says 'speaking' in Text-Only mode

    await activeSock.onmessage({
      data: JSON.stringify({ serverContent: { outputTranscription: { text: '很高興認識你！' } } }),
    });
    await activeSock.onmessage({
      data: JSON.stringify({ serverContent: { turnComplete: true } }),
    });

    assert.deepEqual(
      mod.getState().screenLines.map(l => l.text),
      ['你好。', '很高興認識你！'],
    );
    mod.stop();
  } finally {
    globalThis.window = origWindow;
  }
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
