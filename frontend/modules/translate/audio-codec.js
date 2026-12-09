/* Audio codec, iOS/Android unlock, 16kHz PCM encoder, 24kHz gapless PCM player, and Web Speech TTS. */

export function speechRecClass() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const m of list) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { }
  }
  return '';
}

export function floatToPcm16Base64(float32, inRate) {
  const targetRate = 16000;
  let outLen, pcm;
  if (inRate === targetRate) {
    outLen = float32.length;
    pcm = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
  } else {
    const ratio = inRate / targetRate;
    outLen = Math.max(1, Math.floor(float32.length / ratio));
    pcm = new Int16Array(outLen);
    let offset = 0;
    for (let i = 0; i < outLen; i++) {
      const next = Math.min(float32.length, Math.round((i + 1) * ratio));
      let sum = 0, cnt = 0;
      for (let j = offset; j < next; j++) { sum += float32[j]; cnt++; }
      const s = Math.max(-1, Math.min(1, cnt ? sum / cnt : 0));
      pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      offset = next;
    }
  }
  const bytes = new Uint8Array(pcm.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function blobToBase64(blob) {
  if (blob && typeof blob.arrayBuffer === 'function') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result || '');
      const idx = s.indexOf(',');
      res(idx >= 0 ? s.slice(idx + 1) : s);
    };
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

export function createAudioEngine({ getRate, getMuted }) {
  let audioCtx = null;
  let speakGuardTimer = null;
  let playAt = 0;
  const liveNodes = new Set();

  if (typeof speechSynthesis !== 'undefined') {
    const warm = () => { try { speechSynthesis.getVoices(); } catch { } };
    warm();
    if ('onvoiceschanged' in speechSynthesis) speechSynthesis.onvoiceschanged = warm;
  }

  function ensureContext() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => { });
    return audioCtx;
  }

  function unlock(primeSpeech = true, needAudioCtx = false) {
    if (needAudioCtx || primeSpeech) {
      try { ensureContext(); } catch { }
    }
    if (!primeSpeech) return;
    /* Only iOS Safari needs the silent utterance unlock; Android/Samsung TTS can emit an audible click/chime */
    const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
    const isIOS = /iPad|iPhone|iPod/.test(ua);
    try {
      if (typeof speechSynthesis !== 'undefined') {
        speechSynthesis.getVoices();
        if (isIOS) {
          const u = new SpeechSynthesisUtterance(' ');
          u.volume = 0;
          u.rate = 2;
          speechSynthesis.speak(u);
        }
      }
    } catch { }
  }

  function pickVoice(lang) {
    if (typeof speechSynthesis === 'undefined') return null;
    const voices = speechSynthesis.getVoices() || [];
    const norm = s => String(s || '').toLowerCase().replace('_', '-');
    if (lang === 'zh-TW') {
      return voices.find(v => norm(v.lang) === 'zh-tw' && /google|meijia|taiwan|natural|premium/i.test(v.name))
        || voices.find(v => norm(v.lang) === 'zh-tw')
        || voices.find(v => /zh-hant|zh-hk/.test(norm(v.lang)))
        || voices.find(v => norm(v.lang).startsWith('zh'))
        || null;
    }
    return voices.find(v => norm(v.lang).startsWith('vi') && /google|linh|natural|premium/i.test(v.name))
      || voices.find(v => norm(v.lang) === 'vi-vn')
      || voices.find(v => norm(v.lang).startsWith('vi'))
      || null;
  }

  function speak(text, lang) {
    return new Promise(resolve => {
      if (!text || getMuted() || typeof speechSynthesis === 'undefined') { resolve(); return; }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(speakGuardTimer);
        resolve();
      };
      try {
        if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
      } catch { }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = getRate() || 1.0;
      const voice = pickVoice(lang);
      if (voice) u.voice = voice;
      u.onend = finish;
      u.onerror = finish;
      const estMs = Math.max(4000, Math.min(22000, text.length * 240 + 2500));
      speakGuardTimer = setTimeout(finish, estMs);
      try { speechSynthesis.speak(u); } catch { finish(); }
    });
  }

  function playPcm24k(b64) {
    if (getMuted() || !b64) return;
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const samples = Math.floor(bytes.length / 2);
      if (samples < 1) return;
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const buf = ctx.createBuffer(1, samples, 24000);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < samples; i++) ch[i] = dv.getInt16(i * 2, true) / 32768;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const rate = getRate() || 1.0;
      src.playbackRate.value = rate;
      src.connect(ctx.destination);
      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.015, playAt || 0);
      src.start(startAt);
      playAt = startAt + (buf.duration / rate);
      liveNodes.add(src);
      src.onended = () => { liveNodes.delete(src); };
    } catch { }
  }

  function remainingPcmMs() {
    if (!audioCtx || getMuted() || playAt <= audioCtx.currentTime) return 0;
    return Math.ceil((playAt - audioCtx.currentTime) * 1000);
  }

  function stopPcm() {
    liveNodes.forEach(n => { try { n.stop(); } catch { } try { n.disconnect(); } catch { } });
    liveNodes.clear();
    playAt = 0;
  }

  function stopAll() {
    clearTimeout(speakGuardTimer);
    stopPcm();
    try {
      if (typeof speechSynthesis !== 'undefined' && (speechSynthesis.speaking || speechSynthesis.pending)) {
        speechSynthesis.cancel();
      }
    } catch { }
  }

  return { ensureContext, unlock, speak, playPcm24k, remainingPcmMs, stopPcm, stopAll };
}
