/* Adapter 2: Gemini Live Real-Time WebSocket (BidiGenerateContent, ~0.5-0.7s).
 * Uses raw getUserMedia PCM streaming (100% silent on Android — zero SpeechRecognizer beep/tick).
 * Supports both Auto-Detect (TW <-> VN) and Direction-Locked Big Screen mode (VN -> TW or TW -> VN).
 */
import { GEMINI_LIVE_MODEL, detectTextLang, liveSystemPrompt, oppositeLang } from '../parsers.js';
import { floatToPcm16Base64 } from '../audio-codec.js';

export function createGeminiLiveAdapter({
  audio,
  getKey,
  getPauseMs,
  getContinuous,
  getMuted = () => false,
  onPhase,
  onInterim,
  onLiveTarget = null,
  onLevel,
  onTurn,
  onFallback,
  onFatalKey,
  onStopped,
  WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null,
}) {
  let ws = null;
  let ready = false;
  let muteSend = false;
  let proc = null;
  let silentGain = null;
  let setupTimer = null;
  let resumeTimer = null;
  let stallTimer = null;
  let inText = '';
  let outText = '';
  let hadOutput = false;
  let lastSpeechAt = 0;
  let turnLatency = 0;
  let active = false;
  let activeDirection = 'auto';

  function clearStallTimer() {
    clearTimeout(stallTimer);
    stallTimer = null;
  }

  function armStallTimer(sock) {
    clearStallTimer();
    stallTimer = setTimeout(() => {
      if (!active || ws !== sock) return;
      muteSend = false;
      hadOutput = false;
      inText = '';
      outText = '';
      onInterim('');
      onPhase('listening');
    }, 12000);
  }

  function resolveLangs(text) {
    if (activeDirection === 'vi-VN' || activeDirection === 'zh-TW') {
      return { srcLang: activeDirection, tgtLang: oppositeLang(activeDirection) };
    }
    const tgtLang = detectTextLang(text);
    return { srcLang: oppositeLang(tgtLang), tgtLang };
  }

  function close() {
    active = false;
    clearTimeout(setupTimer);
    clearTimeout(resumeTimer);
    clearStallTimer();
    ready = false;
    muteSend = false;
    inText = '';
    outText = '';
    hadOutput = false;
    lastSpeechAt = 0;
    turnLatency = 0;
    if (ws) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocketImpl.OPEN || ws.readyState === WebSocketImpl.CONNECTING) ws.close();
      } catch { }
      ws = null;
    }
    if (proc) {
      try { proc.onaudioprocess = null; proc.disconnect(); } catch { }
      proc = null;
    }
    if (silentGain) {
      try { silentGain.disconnect(); } catch { }
      silentGain = null;
    }
    audio.stopPcm();
  }

  function interruptAndListen() {
    if (!active || !ws || !ready) return false;
    clearTimeout(resumeTimer);
    clearStallTimer();
    audio.stopPcm();
    muteSend = false;
    inText = '';
    outText = '';
    hadOutput = false;
    lastSpeechAt = 0;
    turnLatency = 0;
    onInterim('');
    onPhase('listening', activeDirection === 'auto' ? 'Live ⚡ speak 🇹🇼 TW or 🇻🇳 VN' : '');
    return true;
  }

  function forceSend() {
    if (!active || !ws || !ready || ws.readyState !== WebSocketImpl.OPEN) return false;
    muteSend = true;
    lastSpeechAt = performance.now();
    try { ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); } catch { }
    armStallTimer(ws);
    onPhase('translating');
    return true;
  }

  function start(sourceNode, audioCtx, opts = {}) {
    const key = getKey();
    if (!key || !WebSocketImpl || !audioCtx || typeof audioCtx.createScriptProcessor !== 'function') {
      onFallback();
      return false;
    }
    close();
    active = true;
    activeDirection = opts.direction === 'vi-VN' || opts.direction === 'zh-TW' ? opts.direction : 'auto';
    muteSend = true;
    onPhase('listening', activeDirection === 'auto' ? 'Connecting Live AI…' : '');

    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(key)}`;
    let sock;
    try { sock = new WebSocketImpl(wsUrl); } catch { onFallback(); return false; }
    ws = sock;
    let fellBack = false;
    const fallbackNow = msg => {
      if (fellBack || !active) return;
      fellBack = true;
      close();
      onFallback(msg);
    };

    setupTimer = setTimeout(() => {
      if (!ready && active) fallbackNow('Live stream slow — switched to silent backup mode');
    }, 5000);

    sock.onopen = () => {
      if (!active || ws !== sock) return;
      try {
        sock.send(JSON.stringify({
          setup: {
            model: GEMINI_LIVE_MODEL,
            generationConfig: {
              responseModalities: ['AUDIO'],
              thinkingConfig: { thinkingLevel: 'MINIMAL' },
            },
            systemInstruction: { parts: [{ text: liveSystemPrompt(activeDirection) }] },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                silenceDurationMs: getPauseMs() <= 650 ? 450 : 900,
              },
            },
            outputAudioTranscription: {},
            inputAudioTranscription: {},
          },
        }));
      } catch { fallbackNow(); }
    };

    sock.onmessage = async ev => {
      if (!active || ws !== sock) return;
      let data;
      try {
        const raw = typeof ev.data === 'string'
          ? ev.data
          : (ev.data && typeof ev.data.text === 'function' ? await ev.data.text() : '');
        if (!raw) return;
        data = JSON.parse(raw);
      } catch { return; }

      if (data.setupComplete) {
        clearTimeout(setupTimer);
        ready = true;
        muteSend = false;
        try {
          proc = audioCtx.createScriptProcessor(2048, 1, 1);
          silentGain = audioCtx.createGain();
          if (silentGain.gain && typeof silentGain.gain.setValueAtTime === 'function') {
            silentGain.gain.setValueAtTime(0, audioCtx.currentTime || 0);
          } else {
            silentGain.gain.value = 0;
          }
          sourceNode.connect(proc);
          proc.connect(silentGain);
          silentGain.connect(audioCtx.destination);
          proc.onaudioprocess = aev => {
            if (!active || !ready || ws !== sock || sock.readyState !== WebSocketImpl.OPEN) return;
            const inp = aev.inputBuffer.getChannelData(0);
            if (muteSend) { onLevel(0); return; }
            let sum = 0;
            for (let i = 0; i < inp.length; i++) sum += inp[i] * inp[i];
            const rms = Math.sqrt(sum / inp.length);
            onLevel(Math.min(1, rms * 7));
            if (rms > 0.025) {
              lastSpeechAt = performance.now();
              onPhase('hearing', activeDirection === 'auto' ? 'Hearing live… pause to translate' : '');
            }
            try {
              const b64 = floatToPcm16Base64(inp, audioCtx.sampleRate);
              sock.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } } }));
            } catch { }
          };
        } catch {
          fallbackNow();
          return;
        }
        onPhase('listening', activeDirection === 'auto' ? 'Live ⚡ speak 🇹🇼 TW or 🇻🇳 VN' : '');
        return;
      }

      const sc = data.serverContent;
      if (!sc) return;

      if (sc.interrupted) {
        clearStallTimer();
        inText = '';
        outText = '';
        hadOutput = false;
        muteSend = false;
        onInterim('');
        onPhase('listening');
        return;
      }

      if (sc.inputTranscription && sc.inputTranscription.text) inText += sc.inputTranscription.text;
      if (sc.outputTranscription && sc.outputTranscription.text) {
        outText += sc.outputTranscription.text;
        const trimmed = outText.trim();
        onInterim(trimmed);
        const { tgtLang } = resolveLangs(trimmed);
        if (trimmed && onLiveTarget) onLiveTarget(trimmed, { isFinal: false, tgtLang });
        if (!hadOutput) {
          hadOutput = true;
          muteSend = true;
          armStallTimer(sock);
          turnLatency = lastSpeechAt ? Math.max(150, Math.min(9900, performance.now() - lastSpeechAt)) : 0;
          if (getMuted()) onPhase('translating');
          else onPhase('speaking', 'Speaking live translation…');
        }
      }
      const parts = sc.modelTurn && sc.modelTurn.parts;
      if (Array.isArray(parts)) {
        for (const p of parts) {
          if (p && p.inlineData && p.inlineData.data) {
            if (!hadOutput) {
              hadOutput = true;
              muteSend = true;
              armStallTimer(sock);
              turnLatency = lastSpeechAt ? Math.max(150, Math.min(9900, performance.now() - lastSpeechAt)) : 0;
              if (getMuted()) onPhase('translating');
              else onPhase('speaking', 'Speaking live translation…');
            }
            if (!getMuted()) audio.playPcm24k(p.inlineData.data);
          }
        }
      }
      if (sc.turnComplete) {
        clearStallTimer();
        const finalOut = outText.trim();
        const finalIn = inText.trim();
        const ms = turnLatency || 0;
        inText = '';
        outText = '';
        hadOutput = false;
        turnLatency = 0;
        onInterim('');
        if (finalOut) {
          const { srcLang, tgtLang } = resolveLangs(finalOut);
          onTurn({ srcLang, srcText: finalIn || '(live voice)', tgtLang, tgtText: finalOut, ms });
        }
        const remMs = getMuted() ? 0 : audio.remainingPcmMs();
        const resumeDelay = getMuted() ? 60 : (remMs + 220);
        clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => {
          if (!active || ws !== sock) return;
          if (getContinuous()) {
            muteSend = false;
            lastSpeechAt = 0;
            onPhase('listening', activeDirection === 'auto' ? 'Live ⚡ speak 🇹🇼 TW or 🇻🇳 VN' : '');
          } else {
            close();
            onStopped();
          }
        }, resumeDelay);
      }
    };

    sock.onerror = () => {
      if (!ready) fallbackNow('Live stream unavailable — using silent backup mode');
    };

    sock.onclose = ev => {
      if (!active || ws !== sock) return;
      clearTimeout(setupTimer);
      clearStallTimer();
      if (!ready) {
        const reason = (ev && ev.reason) || '';
        if (/api[_\s-]*key|permission|invalid/i.test(reason) || ev.code === 1008) {
          close();
          onFatalKey('Gemini API key rejected — check your key at aistudio.google.com/api-keys');
          return;
        }
        fallbackNow('Live stream unavailable — using silent backup mode');
        return;
      }
      if (getContinuous()) {
        ready = false;
        resumeTimer = setTimeout(() => { if (active) start(sourceNode, audioCtx, { direction: activeDirection }); }, 300);
      } else {
        close();
        onStopped();
      }
    };
    return true;
  }

  return {
    start,
    close,
    forceSend,
    interruptAndListen,
    isActive: () => active,
    isReady: () => ready,
    getDirection: () => activeDirection,
  };
}
