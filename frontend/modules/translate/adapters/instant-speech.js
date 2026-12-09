/* Adapter 1: Instant Live Speech (Browser SpeechRecognition + Google Translate / MyMemory).
 * Used when no Gemini API key is configured.
 * - Uses continuous recognition (`rec.continuous = true`) and strips Android Chrome's cumulative
 *   transcript prefix so every sentence translates cleanly on its own (never growing into a wall of text).
 * - Streams live translated target text immediately onto the sentence feed (debounced while speaking + instant on final).
 * - Stays strictly locked to the selected direction until the user toggles the direction switch.
 * - When Speaker is OFF (Text-Only), keeps continuous recognition open without unnecessary restarts.
 */
import { oppositeLang, stripCommittedPrefix } from '../parsers.js';
import { speechRecClass } from '../audio-codec.js';

export async function translateFree(text, srcLang, tgtLang, { fetchImpl = fetch } = {}) {
  const sl = srcLang === 'vi-VN' ? 'vi' : 'zh-TW';
  const tl = tgtLang === 'vi-VN' ? 'vi' : 'zh-TW';
  try {
    const u = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const r = await fetchImpl(u);
    if (r.ok) {
      const d = await r.json();
      const out = Array.isArray(d?.[0]) ? d[0].map(x => x[0] || '').join('').trim() : '';
      if (out) return out;
    }
  } catch { }
  const u2 = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(sl + '|' + tl)}`;
  const r2 = await fetchImpl(u2);
  if (!r2.ok) throw new Error('Translation service unavailable');
  const d2 = await r2.json();
  const out2 = (d2?.responseData?.translatedText || '').trim();
  if (!out2) throw new Error('Empty translation result');
  return out2;
}

export function createInstantSpeechAdapter({
  audio,
  getContinuous,
  getMuted = () => false,
  onPhase,
  onLiveTarget,
  onTurn,
  onError,
  onStopped,
  speechRecFactory = speechRecClass,
  translateFn = translateFree,
}) {
  let active = false;
  let activeLang = 'vi-VN';
  let recog = null;
  let resumeTimer = null;
  let interimTimer = null;
  let sessionSeq = 0;
  let speakingNow = false;
  let lastInterimSrc = '';
  let lastFinalIndex = -1;
  let committedSrc = '';
  let emptyEnds = 0;

  function clearTimers() {
    clearTimeout(resumeTimer);
    clearTimeout(interimTimer);
  }

  function stopRecogOnly() {
    if (recog) {
      try {
        recog.onend = null;
        recog.onerror = null;
        recog.onresult = null;
        recog.abort();
      } catch { }
      recog = null;
    }
  }

  function stop(silent = false) {
    active = false;
    speakingNow = false;
    sessionSeq++;
    committedSrc = '';
    emptyEnds = 0;
    clearTimers();
    stopRecogOnly();
    audio.stopAll();
    if (!silent) onStopped();
  }

  function forceSend() {
    if (!active || !recog) return;
    try { recog.stop(); } catch { }
  }

  function start(lang) {
    const SR = speechRecFactory();
    if (!SR) {
      onError('Voice recognition is blocked in this browser/PWA. Use 🎙️ Live Auto (Gemini key) or the text bar below.', { openKey: true });
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      onError('Need internet connection for live translation.');
      return false;
    }
    stop(true);
    activeLang = lang === 'zh-TW' ? 'zh-TW' : 'vi-VN';
    active = true;
    const mySeq = ++sessionSeq;
    beginSession(mySeq);
    return true;
  }

  async function translateInterim(text, mySeq) {
    if (!active || mySeq !== sessionSeq || speakingNow) return;
    const delta = stripCommittedPrefix(text, committedSrc);
    if (!delta || delta === lastInterimSrc) return;
    lastInterimSrc = delta;
    const srcLang = activeLang;
    const tgtLang = oppositeLang(srcLang);
    try {
      const out = await translateFn(delta, srcLang, tgtLang);
      if (!active || mySeq !== sessionSeq || speakingNow) return;
      if (out && onLiveTarget) onLiveTarget(out, { isFinal: false, tgtLang });
    } catch { }
  }

  async function finalizeUtterance(spoken, mySeq) {
    if (!active || mySeq !== sessionSeq) return;
    const delta = stripCommittedPrefix(spoken, committedSrc);
    if (!delta) return;
    committedSrc = (committedSrc ? committedSrc + ' ' + delta : delta).slice(-600);
    emptyEnds = 0;
    const srcLang = activeLang;
    const tgtLang = oppositeLang(srcLang);
    const shouldSpeak = !getMuted();
    clearTimeout(interimTimer);
    lastInterimSrc = '';
    onPhase('translating');
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const out = await translateFn(delta, srcLang, tgtLang);
      if (!active || mySeq !== sessionSeq) return;
      const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      if (onLiveTarget) onLiveTarget(out, { isFinal: true, tgtLang });
      onTurn({ srcLang, srcText: delta, tgtLang, tgtText: out, ms });

      if (shouldSpeak) {
        /* Pause recognition only while speaking aloud to avoid echo loop */
        speakingNow = true;
        stopRecogOnly();
        onPhase('speaking', tgtLang);
        await audio.speak(out, tgtLang);
        speakingNow = false;
        if (!active || mySeq !== sessionSeq) return;
        if (getContinuous()) {
          resumeTimer = setTimeout(() => beginSession(mySeq), 220);
        } else {
          stop();
        }
      } else {
        /* Speaker OFF (Text-Only): keep continuous recognition running without unnecessary restarts */
        if (getContinuous()) {
          if (recog) onPhase('listening');
          else resumeTimer = setTimeout(() => beginSession(mySeq), 350);
        } else {
          stop();
        }
      }
    } catch (err) {
      speakingNow = false;
      if (mySeq !== sessionSeq) return;
      onError((err && err.message) || 'Translation failed');
      if (active && mySeq === sessionSeq && getContinuous() && !recog) {
        resumeTimer = setTimeout(() => beginSession(mySeq), 600);
      }
    }
  }

  function beginSession(mySeq) {
    if (!active || mySeq !== sessionSeq) return;
    const SR = speechRecFactory();
    if (!SR) { stop(); return; }
    stopRecogOnly();
    const rec = new SR();
    recog = rec;
    rec.lang = activeLang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    lastFinalIndex = -1;
    lastInterimSrc = '';
    committedSrc = '';
    let pendingInterim = '';
    let hadResultThisSession = false;
    onPhase('listening');

    rec.onresult = ev => {
      if (!active || mySeq !== sessionSeq || speakingNow) return;
      hadResultThisSession = true;
      emptyEnds = 0;
      let newFinal = '';
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = (res[0] && res[0].transcript) || '';
        if (res.isFinal) {
          if (i > lastFinalIndex) {
            lastFinalIndex = i;
            newFinal += (newFinal ? ' ' : '') + txt;
          }
        } else {
          interim += (interim ? ' ' : '') + txt;
        }
      }
      pendingInterim = interim.trim();
      const cleanedFinal = newFinal.trim();
      if (cleanedFinal) {
        finalizeUtterance(cleanedFinal, mySeq);
      } else if (pendingInterim) {
        const delta = stripCommittedPrefix(pendingInterim, committedSrc);
        if (delta) {
          onPhase('hearing');
          clearTimeout(interimTimer);
          interimTimer = setTimeout(() => translateInterim(pendingInterim, mySeq), 260);
        }
      }
    };

    rec.onerror = ev => {
      if (!active || mySeq !== sessionSeq) return;
      const code = ev && ev.error;
      if (code === 'no-speech' || code === 'aborted') return;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        stop();
        onError('Mic / Dictation blocked. On iPhone Home-Screen app, use 🎙️ Live Auto with your Gemini key, or enable Dictation in Settings.');
      }
    };

    rec.onend = () => {
      if (!active || mySeq !== sessionSeq || speakingNow) return;
      recog = null;
      if (pendingInterim) {
        const txt = pendingInterim;
        pendingInterim = '';
        finalizeUtterance(txt, mySeq);
        return;
      }
      if (!hadResultThisSession) {
        emptyEnds++;
        /* Stop after repeated empty timeouts instead of endlessly looping Android start chimes */
        if (emptyEnds >= 2) {
          stop();
          return;
        }
      }
      if (getContinuous()) {
        resumeTimer = setTimeout(() => beginSession(mySeq), 450);
      } else {
        stop();
      }
    };

    try {
      rec.start();
    } catch (e) {
      stop();
      onError('Could not start speech recognition: ' + e.message);
    }
  }

  return {
    start,
    stop,
    forceSend,
    isActive: () => active,
    getActiveLang: () => activeLang,
  };
}
