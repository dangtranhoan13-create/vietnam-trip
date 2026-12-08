/* Adapter 2: Gemini Live Real-Time WebSocket (BidiGenerateContent, ~0.7s).
 * Streams 16kHz PCM audio live while you talk and plays native 24kHz PCM replies gaplessly.
 */
import { GEMINI_LIVE_MODEL, TR_LIVE_SYS, detectTextLang, oppositeLang } from '../parsers.js';
import { floatToPcm16Base64 } from '../audio-codec.js';

export function createGeminiLiveAdapter({
  audio,
  getKey,
  getPauseMs,
  getContinuous,
  onPhase,
  onInterim,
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
  let inText = '';
  let outText = '';
  let hadOutput = false;
  let lastSpeechAt = 0;
  let turnLatency = 0;
  let active = false;

  function close() {
    active = false;
    clearTimeout(setupTimer);
    clearTimeout(resumeTimer);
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
    audio.stopPcm();
    muteSend = false;
    inText = '';
    outText = '';
    hadOutput = false;
    lastSpeechAt = 0;
    turnLatency = 0;
    onInterim('');
    onPhase('listening', 'Live ⚡ speak 🇹🇼 TW or 🇻🇳 VN');
    return true;
  }

  function forceSend() {
    if (!active || !ws || !ready || ws.readyState !== WebSocketImpl.OPEN) return false;
    muteSend = true;
    lastSpeechAt = performance.now();
    try { ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); } catch { }
    onPhase('translating');
    return true;
  }

  function start(sourceNode, audioCtx) {
    const key = getKey();
    if (!key || !WebSocketImpl || !audioCtx || typeof audioCtx.createScriptProcessor !== 'function') {
      onFallback();
      return false;
    }
    close();
    active = true;
    muteSend = true;
    onPhase('listening', 'Connecting Live AI…');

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
      if (!ready && active) fallbackNow('Live stream slow — switched to standard Auto mode');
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
            systemInstruction: { parts: [{ text: TR_LIVE_SYS }] },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                silenceDurationMs: getPauseMs() <= 650 ? 500 : 950,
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
          silentGain.gain.value = 0;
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
              onPhase('hearing', 'Hearing live… pause to translate');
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
        onPhase('listening', 'Live ⚡ speak 🇹🇼 TW or 🇻🇳 VN');
        return;
      }

      const sc = data.serverContent;
      if (!sc) return;

      if (sc.inputTranscription && sc.inputTranscription.text) inText += sc.inputTranscription.text;
      if (sc.outputTranscription && sc.outputTranscription.text) {
        outText += sc.outputTranscription.text;
        onInterim(outText.trim());
        if (!hadOutput) {
          hadOutput = true;
          muteSend = true;
          turnLatency = lastSpeechAt ? Math.max(150, Math.min(9900, performance.now() - lastSpeechAt)) : 0;
          onPhase('speaking', 'Speaking live translation…');
        }
      }
      const parts = sc.modelTurn && sc.modelTurn.parts;
      if (Array.isArray(parts)) {
        for (const p of parts) {
          if (p && p.inlineData && p.inlineData.data) {
            if (!hadOutput) {
              hadOutput = true;
              muteSend = true;
              turnLatency = lastSpeechAt ? Math.max(150, Math.min(9900, performance.now() - lastSpeechAt)) : 0;
              onPhase('speaking', 'Speaking live translation…');
            }
            audio.playPcm24k(p.inlineData.data);
          }
        }
      }
      if (sc.turnComplete) {
        const finalOut = outText.trim();
        const finalIn = inText.trim();
        const ms = turnLatency || 0;
        inText = '';
        outText = '';
        hadOutput = false;
        turnLatency = 0;
        onInterim('');
        if (finalOut) {
          const tgtLang = detectTextLang(finalOut);
          onTurn({ srcLang: oppositeLang(tgtLang), srcText: finalIn || '(live voice)', tgtLang, tgtText: finalOut, ms });
        }
        const remMs = audio.remainingPcmMs();
        clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => {
          if (!active || ws !== sock) return;
          if (getContinuous()) {
            muteSend = false;
            lastSpeechAt = 0;
            onPhase('listening', 'Live ⚡ speak 🇹🇼 TW or 🇻🇳 VN');
          } else {
            close();
            onStopped();
          }
        }, remMs + 240);
      }
    };

    sock.onerror = () => {
      if (!ready) fallbackNow('Live stream unavailable — using standard Auto mode');
    };

    sock.onclose = ev => {
      if (!active || ws !== sock) return;
      clearTimeout(setupTimer);
      if (!ready) {
        const reason = (ev && ev.reason) || '';
        if (/api[_\s-]*key|permission|invalid/i.test(reason) || ev.code === 1008) {
          close();
          onFatalKey('Gemini API key rejected — check your key at aistudio.google.com/api-keys');
          return;
        }
        fallbackNow('Live stream unavailable — using standard Auto mode');
        return;
      }
      if (getContinuous()) {
        ready = false;
        resumeTimer = setTimeout(() => { if (active) start(sourceNode, audioCtx); }, 300);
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
  };
}
