/* Deep Translate Module — Single small interface hiding audio codec, 3 adapters, VAD, prefs & UI.
 * Public Interface:
 *   getKey(), setKey(k), getKeyState(), render(el), handleAction(act, el), stop(clearErr),
 *   setDirection(lang), toggleInstant(), setMuted(v), getState()
 */
import { TR_RATES, cleanGeminiKey, detectTextLang, langFlag, langName, nextRate, oppositeLang } from './parsers.js';
import { createAudioEngine, pickRecorderMime, speechRecClass } from './audio-codec.js';
import { createInstantSpeechAdapter, translateFree } from './adapters/instant-speech.js';
import { createGeminiHttpAdapter } from './adapters/gemini-http.js';
import { createGeminiLiveAdapter } from './adapters/gemini-live.js';
import { openBigTextDialog, renderFeedHtml, renderTranslateView } from './ui.js';

const GEMINI_KEY_STORE = 'vn-trip-planner-gemini-key';

export function createTranslateModule({
  storeKey = 'vn-trip-planner-2026-v1',
  esc = s => String(s || ''),
  uid = () => Math.random().toString(36).slice(2, 9),
  toast = () => { },
  onSettingsRefresh = () => { },
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
  fetchImpl = typeof fetch !== 'undefined' ? fetch : null,
  speechRecFactory = speechRecClass,
  translateFreeImpl = translateFree,
  WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null,
} = {}) {
  const HIST_STORE = storeKey + '-tr-hist';
  const PREF_STORE = storeKey + '-tr-pref';

  function getKey() {
    try { return cleanGeminiKey((storage && storage.getItem(GEMINI_KEY_STORE)) || ''); } catch { return ''; }
  }
  function setKey(k) {
    try {
      const v = cleanGeminiKey(k);
      if (!storage) return;
      if (v) storage.setItem(GEMINI_KEY_STORE, v);
      else storage.removeItem(GEMINI_KEY_STORE);
    } catch { }
  }

  const savedPref = (() => {
    try { return JSON.parse((storage && storage.getItem(PREF_STORE)) || '{}') || {}; } catch { return {}; }
  })();

  const state = {
    active: false,
    phase: 'idle', // idle | listening | hearing | translating | speaking
    dualLang: savedPref.dualLang === 'zh-TW' ? 'zh-TW' : 'vi-VN',
    engine: savedPref.engine === 'auto' ? 'auto' : 'instant',
    faceToFace: !!savedPref.faceToFace,
    continuous: true,
    muted: !!savedPref.muted,
    rate: TR_RATES.includes(savedPref.rate) ? savedPref.rate : 1.15,
    pauseMs: savedPref.pauseMs === 1000 ? 1000 : 600,
    keyOpen: false,
    keyReveal: false,
    keyTesting: false,
    keyStatus: '',
    keyOk: false,
    typeDir: 'auto',
    interim: '',
    liveTarget: '',
    liveTargetLang: '',
    liveTargetFinal: false,
    error: '',
    history: (() => {
      try {
        const raw = JSON.parse((storage && storage.getItem(HIST_STORE)) || '[]');
        return Array.isArray(raw) ? raw.slice(0, 30) : [];
      } catch { return []; }
    })(),
  };

  let mountEl = null;
  let stream = null;
  let sourceNode = null;
  let analyser = null;
  let recorder = null;
  let chunks = [];
  let rafId = 0;
  let resumeTimer = null;
  let turnSeq = 0;
  let turnStartedAt = 0;
  let hasSpeech = false;
  let speechMs = 0;
  let lastLoudAt = 0;
  let noiseFloor = 0.015;
  let calibFrames = 0;
  let calibSum = 0;

  function savePref() {
    try {
      if (!storage) return;
      storage.setItem(PREF_STORE, JSON.stringify({
        rate: state.rate,
        pauseMs: state.pauseMs,
        engine: state.engine,
        dualLang: state.dualLang,
        muted: state.muted,
        faceToFace: state.faceToFace,
      }));
    } catch { }
  }

  function saveHist() {
    try { if (storage) storage.setItem(HIST_STORE, JSON.stringify(state.history.slice(0, 30))); } catch { }
  }

  function nowLabel() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function usingAuto() {
    return !!getKey() && (state.engine === 'auto' || !speechRecFactory());
  }

  function setMicTracks(enabled) {
    if (!stream) return;
    stream.getAudioTracks().forEach(t => { try { t.enabled = enabled; } catch { } });
  }

  const audio = createAudioEngine({
    getRate: () => state.rate,
    getMuted: () => state.muted,
  });

  const httpAdapter = createGeminiHttpAdapter({
    getKey,
    fetchImpl: fetchImpl || undefined,
  });

  function addTurn({ srcLang, srcText, tgtLang, tgtText, ms = 0 }) {
    const turn = {
      id: 'tr' + uid(),
      srcLang,
      tgtLang,
      srcText: (srcText || '').trim(),
      tgtText: (tgtText || '').trim(),
      time: nowLabel(),
      ms: ms > 0 ? Math.round(ms) : 0,
    };
    if (!turn.tgtText) return null;
    state.history.unshift(turn);
    if (state.history.length > 30) state.history = state.history.slice(0, 30);
    saveHist();
    refreshUI();
    return turn;
  }

  function updateTurn(turnId, patch) {
    const t = state.history.find(x => x.id === turnId);
    if (!t) return;
    Object.assign(t, patch);
    saveHist();
    refreshUI();
  }

  function patchInstantScreenLive() {
    if (!mountEl || usingAuto()) return;
    const screen = mountEl.querySelector('#trBigScreen');
    const txtEl = mountEl.querySelector('#trScreenText');
    const pillEl = mountEl.querySelector('#trScreenPill');
    const tgtLang = oppositeLang(state.dualLang);
    const phaseCls = !state.active
      ? ''
      : (state.phase === 'listening' || state.phase === 'hearing' ? 'listening'
        : state.phase === 'translating' ? 'translating'
          : state.phase === 'speaking' ? 'speaking' : '');
    if (screen) {
      screen.className = `tr-big-screen ${state.faceToFace ? 'flipped' : ''} ${phaseCls}`;
    }
    if (pillEl) {
      const pillText = !state.active
        ? 'Ready'
        : state.phase === 'hearing' ? 'Translating live…'
          : state.phase === 'listening' ? `Listening (${state.dualLang === 'vi-VN' ? 'VN' : 'TW'})…`
            : state.phase === 'translating' ? 'Translating…'
              : state.phase === 'speaking' ? 'Speaking…' : 'Ready';
      pillEl.innerHTML = (phaseCls === 'listening' ? '<span class="tr-dot"></span>' : '') + esc(pillText);
    }
    if (txtEl && state.liveTarget && state.liveTargetLang === tgtLang) {
      txtEl.textContent = state.liveTarget;
      txtEl.className = state.liveTargetFinal ? 'tr-screen-text' : 'tr-screen-text live';
    }
  }

  const instantAdapter = createInstantSpeechAdapter({
    audio,
    getContinuous: () => state.continuous,
    getMuted: () => state.muted,
    speechRecFactory,
    translateFn: (txt, sl, tl) => translateFreeImpl(txt, sl, tl, { fetchImpl: fetchImpl || fetch }),
    onPhase: phase => {
      state.phase = phase;
      patchInstantScreenLive();
    },
    onLiveTarget: (text, { isFinal, tgtLang }) => {
      state.liveTarget = text;
      state.liveTargetLang = tgtLang;
      state.liveTargetFinal = !!isFinal;
      patchInstantScreenLive();
    },
    onTurn: t => {
      state.error = '';
      state.liveTarget = t.tgtText;
      state.liveTargetLang = t.tgtLang;
      state.liveTargetFinal = true;
      addTurn(t);
    },
    onError: (msg, opts) => {
      state.error = msg;
      if (opts && opts.openKey) state.keyOpen = true;
      toast(msg, 3800);
      refreshUI();
    },
    onStopped: () => {
      state.active = false;
      state.phase = 'idle';
      refreshUI();
    },
  });

  const liveAdapter = createGeminiLiveAdapter({
    audio,
    getKey,
    getPauseMs: () => state.pauseMs,
    getContinuous: () => state.continuous,
    WebSocketImpl,
    onPhase: (phase, msg) => {
      if (state.phase !== phase || msg) {
        state.phase = phase;
        updateLiveUI(msg);
      }
    },
    onInterim: txt => {
      state.interim = txt;
      updateLiveUI();
    },
    onLevel: lvl => {
      const mic = mountEl && mountEl.querySelector('#trMicBtn');
      if (mic) mic.style.setProperty('--lvl', lvl.toFixed(2));
    },
    onTurn: t => {
      state.error = '';
      addTurn(t);
    },
    onFallback: msg => {
      if (!state.active) return;
      startHttpAutoFallback(msg);
    },
    onFatalKey: msg => {
      stop(false);
      state.error = msg;
      state.keyOpen = true;
      state.keyOk = false;
      state.keyStatus = msg;
      refreshUI();
    },
    onStopped: () => stop(false),
  });

  function statusText() {
    if (state.error) return state.error;
    if (state.phase === 'listening') return 'Listening… speak 🇹🇼 TW or 🇻🇳 VN';
    if (state.phase === 'hearing') return 'Hearing speech… pause or tap mic to send';
    if (state.phase === 'translating') return 'Translating… (tap mic to cancel)';
    if (state.phase === 'speaking') return 'Speaking translation… (mic paused)';
    return 'Tap Start — auto-detects 🇹🇼 TW & 🇻🇳 VN';
  }

  function updateLiveUI(customMsg) {
    if (!mountEl) return;
    if (!usingAuto()) {
      patchInstantScreenLive();
      return;
    }
    const st = mountEl.querySelector('#trStatus');
    if (st) {
      const cls = state.error ? 'rec' : (state.phase === 'listening' || state.phase === 'hearing' ? 'rec' : (state.phase === 'translating' || state.phase === 'speaking' ? 'live' : ''));
      st.className = 'tr-status ' + cls;
      st.innerHTML = (!state.error && cls ? '<span class="tr-dot"></span>' : '') + esc(customMsg || statusText());
    }
    const mic = mountEl.querySelector('#trMicBtn');
    if (mic) {
      const cls = state.phase === 'listening' || state.phase === 'hearing' ? 'listening' : (state.phase === 'translating' ? 'busy' : (state.phase === 'speaking' ? 'speaking' : ''));
      mic.className = 'tr-mic ' + cls;
      if (state.phase === 'idle') mic.style.setProperty('--lvl', '0');
      const ico = state.phase === 'translating' ? '⏳' : state.phase === 'speaking' ? '🔊' : state.phase === 'hearing' ? '📤' : '🎙️';
      const lbl = state.phase === 'idle' ? 'Start' : state.phase === 'hearing' ? 'Send now' : state.phase === 'listening' ? 'Listening' : state.phase === 'translating' ? 'Translating' : 'Speaking';
      mic.innerHTML = `<span class="m-ico">${ico}</span><span class="m-lbl">${lbl}</span>`;
    }
    const stopBtn = mountEl.querySelector('#trStopBtn');
    if (stopBtn) stopBtn.hidden = !state.active && state.phase === 'idle';
    const intEl = mountEl.querySelector('#trInterim');
    if (intEl) intEl.textContent = state.interim || '';
  }

  function refreshUI() {
    if (!mountEl) return;
    render(mountEl);
  }

  function stop(clearErr = false) {
    state.active = false;
    turnSeq++;
    if (clearErr) state.error = '';
    clearTimeout(resumeTimer);
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    rafId = 0;
    liveAdapter.close();
    instantAdapter.stop(true);
    httpAdapter.abortAll();
    if (recorder) {
      try {
        recorder.onstop = null;
        if (recorder.state !== 'inactive') recorder.stop();
      } catch { }
      recorder = null;
    }
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch { }
      sourceNode = null;
    }
    if (stream) {
      stream.getTracks().forEach(t => { try { t.stop(); } catch { } });
      stream = null;
    }
    analyser = null;
    audio.stopAll();
    state.interim = '';
    hasSpeech = false;
    state.phase = 'idle';
    refreshUI();
  }

  function startHttpAutoFallback(reasonMsg) {
    if (!state.active || !stream) return;
    if (typeof MediaRecorder === 'undefined') {
      stop(false);
      state.error = reasonMsg || 'Audio recording unsupported — use Instant mode or the text bar below.';
      refreshUI();
      return;
    }
    if (reasonMsg) toast(reasonMsg, 2600);
    beginHttpAutoTurn();
  }

  function beginHttpAutoTurn() {
    if (!state.active || !stream) return;
    setMicTracks(true);
    const mime = pickRecorderMime();
    chunks = [];
    hasSpeech = false;
    speechMs = 0;
    calibFrames = 0;
    calibSum = 0;
    noiseFloor = 0.014;
    turnStartedAt = performance.now();
    lastLoudAt = turnStartedAt;

    let rec;
    const recOpts = { audioBitsPerSecond: 20000 };
    if (mime) recOpts.mimeType = mime;
    try { rec = new MediaRecorder(stream, recOpts); }
    catch {
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
      catch { rec = new MediaRecorder(stream); }
    }
    recorder = rec;
    rec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
    rec.onstop = () => {
      cancelAnimationFrame(rafId);
      const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
      const recMime = rec.mimeType || mime || (/iPad|iPhone|iPod/.test(ua) ? 'audio/mp4' : 'audio/webm');
      const blob = new Blob(chunks, { type: recMime });
      chunks = [];
      handleHttpAutoClip(blob, recMime);
    };
    rec.start();
    state.phase = 'listening';
    updateLiveUI();
    watchVad();
  }

  function watchVad() {
    if (!state.active || !analyser || !recorder || recorder.state !== 'recording') return;
    const buf = new Uint8Array(analyser.fftSize);
    const SILENCE_MS = state.pauseMs || 600;
    const MAX_TURN_MS = 15000;
    let prevTs = performance.now();
    const tick = now => {
      if (!state.active || !analyser || !recorder || recorder.state !== 'recording') return;
      const dt = Math.max(0, Math.min(120, now - prevTs));
      prevTs = now;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      const mic = mountEl && mountEl.querySelector('#trMicBtn');
      if (mic) mic.style.setProperty('--lvl', Math.min(1, rms * 7).toFixed(2));

      if (calibFrames < 10) {
        calibFrames++;
        calibSum += rms;
        noiseFloor = Math.min(0.065, Math.max(0.008, calibSum / calibFrames));
      } else if (!hasSpeech) {
        noiseFloor = noiseFloor * 0.96 + Math.min(0.065, rms) * 0.04;
      }
      const thresh = Math.max(0.022, noiseFloor * 2.35);
      if (rms > thresh) {
        lastLoudAt = now;
        speechMs += dt;
        if (!hasSpeech && speechMs >= 170) {
          hasSpeech = true;
          state.phase = 'hearing';
          updateLiveUI();
        }
      } else if (!hasSpeech && speechMs > 0) {
        speechMs = Math.max(0, speechMs - dt * 0.5);
      }
      const elapsed = now - turnStartedAt;
      if (hasSpeech && (now - lastLoudAt >= SILENCE_MS || elapsed >= MAX_TURN_MS)) {
        try { recorder.stop(); } catch { }
        return;
      }
      if (!hasSpeech && elapsed >= 18000) {
        try { recorder.stop(); } catch { }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  async function handleHttpAutoClip(blob, mime) {
    if (!state.active) return;
    if (!hasSpeech || !blob || blob.size < 500) { beginHttpAutoTurn(); return; }
    setMicTracks(false);
    const mySeq = ++turnSeq;
    state.interim = '';
    state.phase = 'translating';
    updateLiveUI();
    const t0 = performance.now();
    let hadTransientErr = false;
    let streamedTurn = null;
    let speakPromise = null;
    try {
      const res = await httpAdapter.translateAudio(blob, mime, {
        isCancelled: () => !state.active || turnSeq !== mySeq,
        onPartial: p => {
          if (!state.active || turnSeq !== mySeq) return;
          state.interim = p;
          updateLiveUI();
        },
        onLine1: first => {
          if (!state.active || turnSeq !== mySeq || !first.tgtText) return;
          const ttfs = performance.now() - t0;
          state.error = '';
          state.interim = '';
          streamedTurn = addTurn({ srcLang: first.srcLang, srcText: '…', tgtLang: first.tgtLang, tgtText: first.tgtText, ms: ttfs });
          state.phase = 'speaking';
          updateLiveUI(`Speaking ${langFlag(first.tgtLang)} ${langName(first.tgtLang)}…`);
          speakPromise = audio.speak(first.tgtText, first.tgtLang);
        },
      });
      if (!state.active || turnSeq !== mySeq) return;
      state.interim = '';
      if (streamedTurn) {
        updateTurn(streamedTurn.id, { srcText: res.srcText || '(voice)' });
        if (speakPromise) await speakPromise;
      } else if (res.tgtText) {
        state.error = '';
        addTurn({ srcLang: res.srcLang, srcText: res.srcText || '(voice)', tgtLang: res.tgtLang, tgtText: res.tgtText, ms: performance.now() - t0 });
        state.phase = 'speaking';
        updateLiveUI(`Speaking ${langFlag(res.tgtLang)} ${langName(res.tgtLang)}…`);
        await audio.speak(res.tgtText, res.tgtLang);
      }
    } catch (err) {
      if (turnSeq !== mySeq) return;
      state.interim = '';
      if (err && err.aborted) return;
      state.error = (err && err.message) || 'Translation error';
      toast(state.error, 4000);
      if (err && err.fatalKey) {
        stop(false);
        state.keyOpen = true;
        state.keyOk = false;
        state.keyStatus = state.error;
        refreshUI();
        return;
      }
      if (err && err.rateLimit) { stop(false); return; }
      hadTransientErr = true;
    }
    if (!state.active || turnSeq !== mySeq) return;
    if (state.continuous) {
      resumeTimer = setTimeout(() => { if (state.active) beginHttpAutoTurn(); }, hadTransientErr ? 1500 : 220);
    } else {
      stop(false);
    }
  }

  async function startAuto() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      state.error = 'Need internet connection for live translation.';
      updateLiveUI();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      state.error = (typeof window !== 'undefined' && window.isSecureContext === false)
        ? 'Microphone requires HTTPS — open the https:// app link (not plain http://).'
        : 'Microphone not available in this browser.';
      updateLiveUI();
      return;
    }
    state.error = '';
    state.active = true;
    state.phase = 'listening';
    updateLiveUI('Opening microphone…');
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 16000 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!state.active) { stop(); return; }
      const ctx = audio.ensureContext();
      if (ctx && ctx.state === 'suspended') await ctx.resume();
      sourceNode = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      sourceNode.connect(analyser);
      liveAdapter.start(sourceNode, ctx);
    } catch (err) {
      stop(false);
      state.error = 'Mic permission denied or unavailable: ' + ((err && err.message) || 'check browser settings');
      updateLiveUI();
    }
  }

  function forceSendTurn() {
    if (!state.active) return;
    if (liveAdapter.isActive()) { liveAdapter.forceSend(); return; }
    if (recorder && recorder.state === 'recording') {
      cancelAnimationFrame(rafId);
      hasSpeech = true;
      try { recorder.stop(); } catch { }
      return;
    }
    if (instantAdapter.isActive()) instantAdapter.forceSend();
  }

  function cancelBusyAndListen() {
    if (!state.active) { startAuto(); return; }
    turnSeq++;
    clearTimeout(resumeTimer);
    if (liveAdapter.interruptAndListen()) return;
    httpAdapter.abortAll();
    audio.stopAll();
    state.interim = '';
    state.error = '';
    if (stream) beginHttpAutoTurn();
    else startAuto();
  }

  function setDirection(lang) {
    const target = lang === 'zh-TW' ? 'zh-TW' : 'vi-VN';
    if (state.dualLang === target) return;
    const wasListening = state.active && !usingAuto();
    if (wasListening) stop(true);
    state.dualLang = target;
    state.liveTarget = '';
    state.liveTargetLang = oppositeLang(target);
    state.liveTargetFinal = false;
    savePref();
    if (wasListening) {
      audio.unlock(!state.muted);
      state.active = true;
      if (!instantAdapter.start(target)) state.active = false;
    }
    refreshUI();
  }

  function toggleInstant() {
    if (state.active && !usingAuto()) {
      stop(true);
      return;
    }
    audio.unlock(!state.muted);
    stop(true);
    state.liveTarget = '';
    state.liveTargetLang = oppositeLang(state.dualLang);
    state.liveTargetFinal = false;
    state.active = true;
    if (!instantAdapter.start(state.dualLang)) state.active = false;
    refreshUI();
  }

  function setMuted(muted) {
    state.muted = !!muted;
    savePref();
    if (state.muted) audio.stopAll();
    refreshUI();
  }

  async function saveAndVerifyKey(rawKey, source = 'translate') {
    const v = cleanGeminiKey(rawKey);
    stop(true);
    setKey(v);
    state.error = '';
    if (!v) {
      state.keyStatus = '';
      state.keyOk = false;
      state.keyOpen = false;
      refreshUI();
      onSettingsRefresh();
      toast('Gemini key cleared — using Instant mode');
      return;
    }
    state.keyTesting = true;
    state.keyStatus = 'Testing API key with Gemini…';
    state.keyOk = false;
    refreshUI();
    onSettingsRefresh();
    try {
      const res = await httpAdapter.verifyKey(v);
      state.keyTesting = false;
      state.keyOk = !!res.ok;
      state.keyStatus = res.msg;
      if (res.ok && source === 'translate') state.keyOpen = false;
      toast(res.msg, 3500);
    } catch (err) {
      state.keyTesting = false;
      state.keyOk = false;
      state.keyStatus = (err && err.message) || 'API key test failed';
      state.keyOpen = true;
      toast(state.keyStatus, 4000);
    }
    refreshUI();
    onSettingsRefresh();
  }

  async function handleTypeTranslate() {
    if (!mountEl) return;
    const inp = mountEl.querySelector('#trTypeInput');
    const sel = mountEl.querySelector('#trTypeDir');
    const text = ((inp && inp.value) || '').trim();
    if (!text) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast('Need internet to translate');
      return;
    }
    audio.unlock(!state.muted);
    const dir = sel ? sel.value : 'auto';
    state.typeDir = dir;
    if (inp) inp.value = '';
    state.error = '';
    if (state.active) stop(true);
    state.phase = 'translating';
    updateLiveUI('Translating text…');
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      let res;
      if (usingAuto()) {
        res = await httpAdapter.translateText(text, dir, {
          onPartial: p => { state.interim = p; updateLiveUI(); },
        });
      } else {
        const srcLang = dir === 'auto' ? detectTextLang(text) : dir;
        const tgtLang = oppositeLang(srcLang);
        const tgtText = await translateFreeImpl(text, srcLang, tgtLang, { fetchImpl: fetchImpl || fetch });
        res = { srcLang, srcText: text, tgtLang, tgtText };
      }
      state.interim = '';
      if (res.tgtText) {
        const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
        state.liveTarget = res.tgtText;
        state.liveTargetLang = res.tgtLang;
        state.liveTargetFinal = true;
        addTurn({ srcLang: res.srcLang, srcText: res.srcText, tgtLang: res.tgtLang, tgtText: res.tgtText, ms });
        if (!state.muted) {
          state.phase = 'speaking';
          updateLiveUI(`Speaking ${langFlag(res.tgtLang)} ${langName(res.tgtLang)}…`);
          await audio.speak(res.tgtText, res.tgtLang);
        }
      }
    } catch (err) {
      state.interim = '';
      state.error = (err && err.message) || 'Translation failed';
      toast(state.error, 4000);
    }
    state.phase = 'idle';
    refreshUI();
  }

  function render(el) {
    mountEl = el;
    const hasKey = !!getKey();
    const canInstant = !!speechRecFactory();
    const useAuto = usingAuto();
    renderTranslateView(el, {
      state: { ...state, key: getKey() },
      hasKey,
      canInstant,
      useAuto,
      esc,
      onKeySubmit: v => saveAndVerifyKey(v, 'translate'),
      onTypeSubmit: () => handleTypeTranslate(),
    });
    if (useAuto) updateLiveUI();
  }

  function handleAction(act, el) {
    const id = el && el.dataset ? el.dataset.id : '';
    switch (act) {
      case 'tr-set-dir':
        setDirection(el && el.dataset ? el.dataset.lang : 'vi-VN');
        return true;
      case 'tr-instant-toggle':
        toggleInstant();
        return true;
      case 'tr-flip-180':
        state.faceToFace = !state.faceToFace;
        savePref();
        refreshUI();
        toast(state.faceToFace ? '↻ Screen rotated 180°' : '↻ Normal orientation', 1500);
        return true;
      case 'tr-start':
        audio.unlock(!state.muted);
        if (!state.active) startAuto();
        else if (state.phase === 'hearing' || state.phase === 'listening') forceSendTurn();
        else if (state.phase === 'translating' || state.phase === 'speaking') cancelBusyAndListen();
        return true;
      case 'tr-engine': {
        const eng = el && el.dataset && el.dataset.engine === 'auto' ? 'auto' : 'instant';
        if (state.engine !== eng) {
          stop(true);
          state.engine = eng;
          savePref();
          refreshUI();
          toast(eng === 'instant' ? '⚡ Instant Big Screen (0.3s)' : '🎙️ Live Auto (0.7s)', 1600);
        }
        return true;
      }
      case 'tr-stop':
        stop(true);
        return true;
      case 'tr-toggle-key':
        state.keyOpen = !state.keyOpen;
        refreshUI();
        return true;
      case 'tr-reveal-key':
        state.keyReveal = !state.keyReveal;
        refreshUI();
        onSettingsRefresh();
        return true;
      case 'tr-save-key': {
        const inp = mountEl && mountEl.querySelector('#trKeyInput');
        saveAndVerifyKey((inp && inp.value) || '', 'translate');
        return true;
      }
      case 'settings-save-gemini': {
        const inp = typeof document !== 'undefined' && document.querySelector('#settingsGeminiKey');
        saveAndVerifyKey((inp && inp.value) || '', 'settings');
        return true;
      }
      case 'tr-clear-key':
        saveAndVerifyKey('', 'clear');
        return true;
      case 'tr-mute':
        setMuted(!state.muted);
        toast(state.muted ? '🔇 Text only (speaker OFF)' : '🔊 Speaker ON (phone / headphones)', 1600);
        return true;
      case 'tr-speed':
        state.rate = nextRate(state.rate);
        savePref();
        refreshUI();
        toast('Voice speed: ' + state.rate + '×', 1400);
        return true;
      case 'tr-pause':
        state.pauseMs = state.pauseMs <= 650 ? 1000 : 600;
        savePref();
        if (state.active && liveAdapter.isActive() && sourceNode) liveAdapter.start(sourceNode, audio.ensureContext());
        refreshUI();
        toast(state.pauseMs <= 650 ? 'Fast pause: 0.6s ⚡' : 'Relaxed pause: 1.0s 🐢', 1400);
        return true;
      case 'tr-cont':
        state.continuous = !state.continuous;
        refreshUI();
        return true;
      case 'tr-replay': {
        const m = state.history.find(x => x.id === id);
        if (m) { audio.unlock(false); audio.speak(m.tgtText, m.tgtLang); }
        return true;
      }
      case 'tr-big':
        openBigTextDialog(state.history.find(x => x.id === id), esc);
        return true;
      case 'tr-close-big': {
        const dlg = typeof document !== 'undefined' && document.querySelector('#bigTextDlg');
        if (dlg) dlg.close();
        return true;
      }
      case 'tr-clear-hist':
        state.history = [];
        state.liveTarget = '';
        saveHist();
        if (mountEl) {
          const feed = mountEl.querySelector('#trFeed');
          if (feed) feed.innerHTML = renderFeedHtml(state.history, esc);
        }
        refreshUI();
        return true;
      default:
        return false;
    }
  }

  function getKeyState() {
    return {
      key: getKey(),
      reveal: state.keyReveal,
      testing: state.keyTesting,
      status: state.keyStatus,
      ok: state.keyOk,
    };
  }

  return {
    getKey,
    setKey,
    getKeyState,
    render,
    handleAction,
    stop,
    setDirection,
    toggleInstant,
    setMuted,
    getState: () => ({ ...state }),
  };
}
