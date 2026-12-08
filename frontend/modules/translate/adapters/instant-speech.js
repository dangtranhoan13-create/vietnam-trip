/* Adapter 1: Instant Speech (Browser SpeechRecognition + Google Translate / MyMemory).
 * Explicitly stays locked to the touched language area — NEVER auto-flips direction
 * until the caller explicitly switches to the opposite area.
 */
import { oppositeLang } from '../parsers.js';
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
  onPhase,
  onInterim,
  onTurn,
  onError,
  onStopped,
  speechRecFactory = speechRecClass,
  translateFn = translateFree,
}) {
  let active = false;
  let activeLang = 'zh-TW';
  let recog = null;
  let resumeTimer = null;
  let sessionSeq = 0;

  function stop(silent = false) {
    active = false;
    sessionSeq++;
    clearTimeout(resumeTimer);
    if (recog) {
      try {
        recog.onend = null;
        recog.onerror = null;
        recog.onresult = null;
        recog.abort();
      } catch { }
      recog = null;
    }
    audio.stopAll();
    onInterim('');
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
    activeLang = lang === 'vi-VN' ? 'vi-VN' : 'zh-TW';
    active = true;
    const mySeq = ++sessionSeq;
    beginTurn(mySeq);
    return true;
  }

  function beginTurn(mySeq) {
    if (!active || mySeq !== sessionSeq) return;
    const SR = speechRecFactory();
    if (!SR) { stop(); return; }
    const rec = new SR();
    recog = rec;
    rec.lang = activeLang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finalText = '';
    let handled = false;
    onInterim('');
    onPhase('listening');

    rec.onresult = ev => {
      if (!active || mySeq !== sessionSeq) return;
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const txt = ev.results[i][0]?.transcript || '';
        if (ev.results[i].isFinal) finalText += txt;
        else interim += txt;
      }
      const combined = (finalText + ' ' + interim).trim();
      onInterim(combined);
      if (combined) onPhase('hearing');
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

    rec.onend = async () => {
      if (handled || !active || mySeq !== sessionSeq) return;
      handled = true;
      recog = null;
      const spoken = (finalText || '').trim();
      onInterim('');
      if (!spoken) {
        if (active && mySeq === sessionSeq && getContinuous()) {
          resumeTimer = setTimeout(() => beginTurn(mySeq), 220);
        } else {
          stop();
        }
        return;
      }
      const srcLang = activeLang;
      const tgtLang = oppositeLang(srcLang);
      onPhase('translating');
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        const out = await translateFn(spoken, srcLang, tgtLang);
        if (!active || mySeq !== sessionSeq) return;
        const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
        onTurn({ srcLang, srcText: spoken, tgtLang, tgtText: out, ms });
        onPhase('speaking', tgtLang);
        await audio.speak(out, tgtLang);
      } catch (err) {
        if (mySeq !== sessionSeq) return;
        onError((err && err.message) || 'Translation failed');
      }
      if (!active || mySeq !== sessionSeq) return;
      /* Stay locked on activeLang (NO auto-flip) until the user touches the opposite area */
      if (getContinuous()) {
        resumeTimer = setTimeout(() => beginTurn(mySeq), 180);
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
