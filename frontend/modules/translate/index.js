/* Deep Translate Module — Single small interface hiding audio codec, 3 adapters, VAD, prefs & UI.
 * Public Interface:
 *   getKey(), setKey(k), getKeyState(), render(el), handleAction(act, el), stop(clearErr),
 *   setDirection(lang), toggleInstant(), setMuted(v), getState()
 */
import { TR_RATES, cleanGeminiKey, detectTextLang, langFlag, langName, nextRate, oppositeLang, splitSentences } from './parsers.js';
import { createAudioEngine, pickRecorderMime, speechRecClass } from './audio-codec.js';
import { createInstantSpeechAdapter, translateFree } from './adapters/instant-speech.js';
import { createGeminiHttpAdapter } from './adapters/gemini-http.js';
import { createGeminiLiveAdapter } from './adapters/gemini-live.js';
import {
  buildScreenActsHtml,
  buildScreenMeta,
  openBigTextDialog,
  renderFeedHtml,
  renderScriptLinesHtml,
  renderTranslateView,
} from './ui.js';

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
  getUserMediaImpl = null,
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

  const initialHistory = (() => {
    try {
      const raw = JSON.parse((storage && storage.getItem(HIST_STORE)) || '[]');
      return Array.isArray(raw) ? raw.slice(0, 30) : [];
    } catch { return []; }
  })();

  function buildInitialScreenLines(hist) {
    const out = [];
    for (let i = hist.length - 1; i >= 0; i--) {
      const h = hist[i];
      if (!h || !h.tgtText) continue;
      const parts = splitSentences(h.tgtText);
      for (let j = 0; j < parts.length; j++) {
        out.push({ id: `${h.id || 'ln'}-${j}`, tgtLang: h.tgtLang, text: parts[j], time: h.time || '' });
      }
    }
    return out.slice(-40);
  }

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
    history: initialHistory,
    screenLines: buildInitialScreenLines(initialHistory),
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
  let activeMicDirection = 'auto';
  let userScrolledUp = false;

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

  function resolveGetUserMedia() {
    if (typeof getUserMediaImpl === 'function') return getUserMediaImpl;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      return constraints => navigator.mediaDevices.getUserMedia(constraints);
    }
    return null;
  }

  function canUseSilentMic() {
    return !!getKey() && !!resolveGetUserMedia();
  }

  function usingAuto() {
    return !!getKey() && state.engine === 'auto';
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

  function scrollScriptToBottom(smooth = true) {
    if (!mountEl) return;
    const body = mountEl.querySelector('#trScriptBody');
    const jump = mountEl.querySelector('#trScrollJump');
    if (jump) jump.hidden = !userScrolledUp;
    if (!body || userScrolledUp) return;
    const go = () => {
      try {
        if (typeof body.scrollTo === 'function') {
          body.scrollTo({ top: body.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
        } else {
          body.scrollTop = body.scrollHeight;
        }
      } catch {
        body.scrollTop = body.scrollHeight;
      }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
    else go();
  }

  function handleScriptScroll() {
    if (!mountEl) return;
    const body = mountEl.querySelector('#trScriptBody');
    const jump = mountEl.querySelector('#trScrollJump');
    if (!body) return;
    const gap = body.scrollHeight - body.scrollTop - body.clientHeight;
    userScrolledUp = gap > 44;
    if (jump) jump.hidden = !userScrolledUp;
  }

  function appendSentencesToScreen(turn) {
    const parts = splitSentences(turn.tgtText);
    const added = [];
    for (let i = 0; i < parts.length; i++) {
      const text = parts[i];
      const prevForLang = [...state.screenLines].reverse().find(l => l.tgtLang === turn.tgtLang);
      if (prevForLang && prevForLang.text === text) continue;
      const item = { id: `${turn.id}-${i}`, tgtLang: turn.tgtLang, text, time: turn.time };
      state.screenLines.push(item);
      added.push(item);
    }
    if (state.screenLines.length > 60) state.screenLines = state.screenLines.slice(-60);
    return added;
  }

  function patchInstantScreenLive() {
    if (!mountEl || usingAuto()) return;
    const screen = mountEl.querySelector('#trBigScreen');
    const pillEl = mountEl.querySelector('#trScreenPill');
    const listEl = mountEl.querySelector('#trScriptList');
    const bodyEl = mountEl.querySelector('#trScriptBody');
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
        : state.phase === 'hearing' ? 'Hearing…'
          : state.phase === 'listening' ? `Listening (${state.dualLang === 'vi-VN' ? 'VN' : 'TW'})…`
            : state.phase === 'translating' ? 'Translating…'
              : state.phase === 'speaking' ? 'Speaking…' : 'Ready';
      pillEl.innerHTML = (phaseCls === 'listening' ? '<span class="tr-dot"></span>' : '') + esc(pillText);
    }
    if (!listEl) return;
    const hasLive = Boolean(state.liveTarget && state.liveTargetLang === tgtLang && !state.liveTargetFinal);
    if (!hasLive) {
      listEl.querySelectorAll('[data-live-part]').forEach(n => n.remove());
      return;
    }
    const emptyEl = listEl.querySelector('#trScreenEmpty');
    if (emptyEl) emptyEl.remove();
    listEl.classList.remove('empty-wrap');
    if (bodyEl) bodyEl.classList.add('has-lines');
    listEl.querySelectorAll('.tr-line.latest').forEach(n => {
      n.classList.remove('latest');
      n.classList.add('past');
    });
    const liveParts = splitSentences(state.liveTarget);
    const existingLive = [...listEl.querySelectorAll('[data-live-part]')];
    liveParts.forEach((txt, idx) => {
      const cls = idx === liveParts.length - 1 ? 'tr-line live' : 'tr-line past';
      let node = existingLive[idx];
      if (!node && typeof document !== 'undefined') {
        node = document.createElement('div');
        node.setAttribute('data-live-part', String(idx));
        listEl.appendChild(node);
      }
      if (node) {
        if (node.className !== cls) node.className = cls;
        if (node.textContent !== txt) node.textContent = txt;
      }
    });
    for (let i = liveParts.length; i < existingLive.length; i++) existingLive[i].remove();
    scrollScriptToBottom(true);
  }

  function patchCommittedScreenTurn(turn, addedLines) {
    if (!mountEl || usingAuto()) return false;
    const listEl = mountEl.querySelector('#trScriptList');
    const bodyEl = mountEl.querySelector('#trScriptBody');
    if (!listEl) return false;

    const tgtLang = oppositeLang(state.dualLang);
    if (turn.tgtLang === tgtLang) {
      const emptyEl = listEl.querySelector('#trScreenEmpty');
      if (emptyEl) emptyEl.remove();
      listEl.querySelectorAll('[data-live-part]').forEach(n => n.remove());
      if (addedLines.length) {
        listEl.classList.remove('empty-wrap');
        if (bodyEl) bodyEl.classList.add('has-lines');
        listEl.querySelectorAll('.tr-line.latest').forEach(n => {
          n.classList.remove('latest');
          n.classList.add('past');
        });
        addedLines.forEach((line, idx) => {
          if (typeof document === 'undefined') return;
          const div = document.createElement('div');
          div.className = idx === addedLines.length - 1 ? 'tr-line latest' : 'tr-line past';
          div.setAttribute('data-line-id', line.id);
          div.textContent = line.text;
          listEl.appendChild(div);
        });
        /* Keep DOM tidy to last 60 lines */
        const domLines = listEl.querySelectorAll('[data-line-id]');
        if (domLines.length > 60) {
          for (let i = 0; i < domLines.length - 60; i++) domLines[i].remove();
        }
      }
      const latestForTgt = state.history.find(h => h.tgtLang === tgtLang) || null;
      const metaEl = mountEl.querySelector('#trScreenMeta');
      if (metaEl) metaEl.textContent = buildScreenMeta({ latestForTgt, muted: state.muted, hasKey: !!getKey() });
      const actsEl = mountEl.querySelector('#trScreenActs');
      if (actsEl) {
        const hasLines = state.screenLines.some(l => l.tgtLang === tgtLang);
        actsEl.innerHTML = buildScreenActsHtml({ latestForTgt, faceToFace: state.faceToFace, hasLines });
      }
      scrollScriptToBottom(true);
    }

    const feedEl = mountEl.querySelector('#trFeed');
    if (feedEl) feedEl.innerHTML = renderFeedHtml(state.history, esc);
    patchInstantScreenLive();
    return true;
  }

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
    const addedLines = appendSentencesToScreen(turn);
    state.liveTarget = turn.tgtText;
    state.liveTargetLang = turn.tgtLang;
    state.liveTargetFinal = true;
    saveHist();
    if (!patchCommittedScreenTurn(turn, addedLines)) refreshUI();
    return turn;
  }

  function updateTurn(turnId, patch) {
    const t = state.history.find(x => x.id === turnId);
    if (!t) return;
    Object.assign(t, patch);
    saveHist();
    const feedEl = mountEl && mountEl.querySelector('#trFeed');
    if (feedEl && !usingAuto()) feedEl.innerHTML = renderFeedHtml(state.history, esc);
    else refreshUI();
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
    getMuted: () => state.muted,
    WebSocketImpl,
    onPhase: (phase, msg) => {
      if (state.phase !== phase || msg) {
        state.phase = phase;
        updateLiveUI(msg);
      }
    },
    onInterim: txt => {
      state.interim = txt;
      if (usingAuto()) updateLiveUI();
    },
    onLiveTarget: (text, { isFinal, tgtLang }) => {
      state.liveTarget = text;
      state.liveTargetLang = tgtLang;
      state.liveTargetFinal = !!isFinal;
      patchInstantScreenLive();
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
    state.liveTarget = '';
    state.liveTargetFinal = false;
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
    const lockedDir = activeMicDirection;
    state.interim = '';
    state.phase = 'translating';
    updateLiveUI();
    const t0 = performance.now();
    let hadTransientErr = false;
    let streamedTurn = null;
    let speakPromise = null;
    try {
      const res = await httpAdapter.translateAudio(blob, mime, {
        direction: lockedDir,
        isCancelled: () => !state.active || turnSeq !== mySeq,
        onPartial: p => {
          if (!state.active || turnSeq !== mySeq) return;
          state.interim = p;
          if (!usingAuto()) {
            const tgtLang = lockedDir === 'auto' ? detectTextLang(p) : oppositeLang(lockedDir);
            state.liveTarget = p;
            state.liveTargetLang = tgtLang;
            state.liveTargetFinal = false;
            patchInstantScreenLive();
          } else {
            updateLiveUI();
          }
        },
        onLine1: first => {
          if (!state.active || turnSeq !== mySeq || !first.tgtText) return;
          const ttfs = performance.now() - t0;
          state.error = '';
          state.interim = '';
          const srcLang = lockedDir === 'auto' ? first.srcLang : lockedDir;
          const tgtLang = lockedDir === 'auto' ? first.tgtLang : oppositeLang(lockedDir);
          streamedTurn = addTurn({ srcLang, srcText: '…', tgtLang, tgtText: first.tgtText, ms: ttfs });
          if (!state.muted) {
            state.phase = 'speaking';
            updateLiveUI(`Speaking ${langFlag(tgtLang)} ${langName(tgtLang)}…`);
            speakPromise = audio.speak(first.tgtText, tgtLang);
          }
        },
      });
      if (!state.active || turnSeq !== mySeq) return;
      state.interim = '';
      if (streamedTurn) {
        updateTurn(streamedTurn.id, { srcText: res.srcText || '(voice)' });
        if (speakPromise) await speakPromise;
      } else if (res.tgtText) {
        state.error = '';
        const srcLang = lockedDir === 'auto' ? res.srcLang : lockedDir;
        const tgtLang = lockedDir === 'auto' ? res.tgtLang : oppositeLang(lockedDir);
        addTurn({ srcLang, srcText: res.srcText || '(voice)', tgtLang, tgtText: res.tgtText, ms: performance.now() - t0 });
        if (!state.muted) {
          state.phase = 'speaking';
          updateLiveUI(`Speaking ${langFlag(tgtLang)} ${langName(tgtLang)}…`);
          await audio.speak(res.tgtText, tgtLang);
        }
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
      resumeTimer = setTimeout(() => { if (state.active) beginHttpAutoTurn(); }, hadTransientErr ? 1500 : 120);
    } else {
      stop(false);
    }
  }

  async function startSilentMic(direction = 'auto') {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      state.error = 'Need internet connection for live translation.';
      updateLiveUI();
      return;
    }
    const gum = resolveGetUserMedia();
    if (!gum) {
      state.error = (typeof window !== 'undefined' && window.isSecureContext === false)
        ? 'Microphone requires HTTPS — open the https:// app link (not plain http://).'
        : 'Microphone not available in this browser.';
      updateLiveUI();
      return;
    }
    activeMicDirection = direction === 'vi-VN' || direction === 'zh-TW' ? direction : 'auto';
    state.error = '';
    state.active = true;
    state.phase = 'listening';
    refreshUI();
    if (usingAuto()) updateLiveUI('Opening microphone…');
    try {
      stream = await gum({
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
      if (!ctx) throw new Error('Audio playback context unavailable');
      if (ctx.state === 'suspended') await ctx.resume();
      sourceNode = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      sourceNode.connect(analyser);
      liveAdapter.start(sourceNode, ctx, { direction: activeMicDirection });
    } catch (err) {
      stop(false);
      state.error = 'Mic permission denied or unavailable: ' + ((err && err.message) || 'check browser settings');
      refreshUI();
    }
  }

  function startAuto() {
    return startSilentMic('auto');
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
    const keepSilentStream = wasListening && !!stream && !!sourceNode && liveAdapter.isActive();
    state.dualLang = target;
    state.liveTarget = '';
    state.liveTargetLang = oppositeLang(target);
    state.liveTargetFinal = false;
    userScrolledUp = false;
    savePref();
    if (keepSilentStream) {
      activeMicDirection = target;
      liveAdapter.start(sourceNode, audio.ensureContext(), { direction: target });
      refreshUI();
      return;
    }
    if (wasListening) {
      stop(true);
      if (canUseSilentMic()) {
        audio.unlock(!state.muted, true);
        startSilentMic(target);
        return;
      }
      audio.unlock(!state.muted, false);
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
    stop(true);
    state.liveTarget = '';
    state.liveTargetLang = oppositeLang(state.dualLang);
    state.liveTargetFinal = false;
    userScrolledUp = false;
    if (canUseSilentMic()) {
      /* Raw getUserMedia + Gemini Live: 100% silent on Android (zero SpeechRecognizer beep/tick) */
      audio.unlock(!state.muted, true);
      startSilentMic(state.dualLang);
      return;
    }
    audio.unlock(!state.muted, false);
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
      toast('Gemini key cleared — using browser mic');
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
    audio.unlock(!state.muted, false);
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
    const canInstant = !!speechRecFactory() || hasKey;
    const useAuto = usingAuto();
    renderTranslateView(el, {
      state: { ...state, key: getKey() },
      hasKey,
      canInstant,
      useAuto,
      esc,
      onKeySubmit: v => saveAndVerifyKey(v, 'translate'),
      onTypeSubmit: () => handleTypeTranslate(),
      onScriptScroll: () => handleScriptScroll(),
    });
    if (useAuto) updateLiveUI();
    else scrollScriptToBottom(false);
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
      case 'tr-clear-screen': {
        const tgtLang = oppositeLang(state.dualLang);
        state.screenLines = state.screenLines.filter(l => l.tgtLang !== tgtLang);
        state.liveTarget = '';
        state.liveTargetFinal = false;
        userScrolledUp = false;
        refreshUI();
        return true;
      }
      case 'tr-scroll-bottom':
        userScrolledUp = false;
        scrollScriptToBottom(true);
        return true;
      case 'tr-start':
        audio.unlock(!state.muted, true);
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
          toast(eng === 'instant' ? '🔇 Silent Sentence Screen' : '🎙️ Live Auto (TW ↔ VN)', 1600);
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
        if (state.active && liveAdapter.isActive() && sourceNode) {
          liveAdapter.start(sourceNode, audio.ensureContext(), { direction: activeMicDirection });
        }
        refreshUI();
        toast(state.pauseMs <= 650 ? 'Fast pause: 0.5s ⚡' : 'Relaxed pause: 0.9s 🐢', 1400);
        return true;
      case 'tr-cont':
        state.continuous = !state.continuous;
        refreshUI();
        return true;
      case 'tr-replay': {
        const m = state.history.find(x => x.id === id);
        if (m) { audio.unlock(true, false); audio.speak(m.tgtText, m.tgtLang); }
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
        state.screenLines = [];
        state.liveTarget = '';
        userScrolledUp = false;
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
