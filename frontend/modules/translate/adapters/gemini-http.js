/* Adapter 3: Gemini HTTP SSE Streaming Fallback + Hedged Race + Model Cooldown + Text Translate. */
import {
  GEMINI_HTTP_MODELS,
  audioSystemPrompt,
  cleanGeminiKey,
  extractGeminiText,
  parseLine1,
  parseTwoLines,
} from '../parsers.js';
import { blobToBase64 } from '../audio-codec.js';

export function createGeminiHttpAdapter({ getKey, fetchImpl = fetch, backendTranslateUrl = '' }) {
  const modelCooldown = {};
  const abortCtrls = new Set();

  function orderedModels() {
    const now = Date.now();
    const healthy = GEMINI_HTTP_MODELS.filter(m => !(modelCooldown[m] > now));
    const cooled = GEMINI_HTTP_MODELS.filter(m => modelCooldown[m] > now);
    return [...healthy, ...cooled];
  }

  function abortAll() {
    abortCtrls.forEach(c => { try { c.abort(); } catch { } });
    abortCtrls.clear();
  }

  async function fetchOnce(model, key, parts, opts) {
    const timeoutMs = opts.timeoutMs || 9000;
    const useStream = opts.stream !== false;
    let tryMinimal = true;

    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = new AbortController();
      if (opts.trackAbort) abortCtrls.add(ctrl);
      if (opts.parentSignal) {
        if (opts.parentSignal.aborted) ctrl.abort();
        else opts.parentSignal.addEventListener('abort', () => ctrl.abort(), { once: true });
      }
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const genCfg = { temperature: 0.1, maxOutputTokens: opts.maxOutputTokens || 160 };
        if (tryMinimal) genCfg.thinkingConfig = { thinkingLevel: 'MINIMAL' };
        const body = { contents: [{ role: 'user', parts }], generationConfig: genCfg };
        if (opts.system) body.systemInstruction = { parts: [{ text: opts.system }] };

        const endpoint = useStream ? 'streamGenerateContent?alt=sse&' : 'generateContent?';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:${endpoint}key=${encodeURIComponent(key)}`;
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          clearTimeout(timer);
          abortCtrls.delete(ctrl);
          const errTxt = await res.text().catch(() => '');
          let apiMsg = '';
          try { apiMsg = JSON.parse(errTxt)?.error?.message || ''; } catch { }
          if (res.status === 400 && tryMinimal && /thinking|invalid argument/i.test(apiMsg)) {
            tryMinimal = false;
            continue;
          }
          if (res.status === 401 || res.status === 403 || /api[_\s-]*key|permission/i.test(apiMsg)) {
            throw Object.assign(new Error('Gemini API key rejected — check your key at aistudio.google.com/api-keys'), { fatalKey: true });
          }
          if (res.status === 404 || res.status === 503 || res.status === 429) {
            modelCooldown[model] = Date.now() + (res.status === 404 ? 300000 : 90000);
            const e = new Error(res.status === 429 ? 'Gemini rate limit reached — wait a few seconds' : (apiMsg || `Model ${model} busy (${res.status})`));
            if (res.status === 429) e.rateLimit = true;
            throw e;
          }
          throw new Error(apiMsg ? ('Gemini: ' + apiMsg.slice(0, 120)) : ('Gemini HTTP ' + res.status));
        }
        return { res, model, ctrl, timer };
      } catch (err) {
        clearTimeout(timer);
        abortCtrls.delete(ctrl);
        if (err && err.name === 'AbortError') {
          if (opts.isCancelled && opts.isCancelled()) throw Object.assign(new Error('Stopped'), { aborted: true });
          if (opts.parentSignal && opts.parentSignal.aborted) throw Object.assign(new Error('Cancelled'), { racedOut: true });
          modelCooldown[model] = Date.now() + 60000;
          throw new Error('Translation timed out — trying backup model');
        }
        throw err;
      }
    }
    throw new Error('Model unavailable');
  }

  async function generateStream(parts, opts = {}) {
    const key = cleanGeminiKey(opts.keyOverride !== undefined ? opts.keyOverride : getKey());
    if (!key) throw Object.assign(new Error('Missing Gemini API key'), { fatalKey: true });
    const useStream = opts.stream !== false;
    const models = orderedModels();
    let winner = null;
    let lastErr = null;

    if (opts.hedge !== false && models.length >= 2) {
      const racerCtrls = [];
      const abortLosers = keep => {
        racerCtrls.forEach(c => { if (c !== keep) { try { c.abort(); } catch { } } });
      };
      let hedgeTimer = null;
      let resolved = false;
      try {
        winner = await new Promise((resolve, reject) => {
          let pending = 0, failed = 0;
          const launch = m => {
            pending++;
            const rCtrl = new AbortController();
            racerCtrls.push(rCtrl);
            fetchOnce(m, key, parts, { ...opts, parentSignal: rCtrl.signal }).then(ok => {
              if (resolved) {
                clearTimeout(ok.timer);
                abortCtrls.delete(ok.ctrl);
                try { ok.ctrl.abort(); } catch { }
                return;
              }
              resolved = true;
              clearTimeout(hedgeTimer);
              abortLosers(rCtrl);
              resolve(ok);
            }).catch(err => {
              failed++;
              if (err && (err.fatalKey || err.aborted)) {
                if (!resolved) { resolved = true; clearTimeout(hedgeTimer); abortLosers(null); reject(err); }
                return;
              }
              if (!err || !err.racedOut) lastErr = err;
              if (!resolved && pending === 1) {
                clearTimeout(hedgeTimer);
                launch(models[1]);
              } else if (!resolved && failed >= pending) {
                reject(lastErr || err);
              }
            });
          };
          launch(models[0]);
          hedgeTimer = setTimeout(() => { if (!resolved && pending === 1) launch(models[1]); }, 2200);
        });
      } catch (err) {
        clearTimeout(hedgeTimer);
        abortLosers(null);
        if (err && (err.fatalKey || err.aborted)) throw err;
        lastErr = err;
      }
    }

    if (!winner) {
      const rest = (opts.hedge !== false && models.length >= 2) ? models.slice(2) : models;
      for (const m of rest) {
        try {
          winner = await fetchOnce(m, key, parts, opts);
          break;
        } catch (err) {
          if (err && (err.fatalKey || err.aborted)) throw err;
          lastErr = err;
        }
      }
    }
    if (!winner) throw lastErr || new Error('Gemini service busy — switch to ⚡ Split Instant or retry');

    const { res, model, ctrl, timer } = winner;
    try {
      let full = '';
      if (useStream && res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        while (true) {
          const { value, done } = await reader.read();
          if (value) {
            buf += dec.decode(value, { stream: !done });
            let nl;
            while ((nl = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, nl).trim();
              buf = buf.slice(nl + 1);
              if (!line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;
              try {
                const chunkTxt = extractGeminiText(JSON.parse(payload));
                if (chunkTxt) { full += chunkTxt; if (opts.onChunk) opts.onChunk(full); }
              } catch { }
            }
          }
          if (done) break;
        }
        if (buf.trim().startsWith('data:')) {
          try {
            const chunkTxt = extractGeminiText(JSON.parse(buf.trim().slice(5).trim()));
            if (chunkTxt) { full += chunkTxt; if (opts.onChunk) opts.onChunk(full); }
          } catch { }
        }
      } else if (useStream) {
        const txt = await res.text();
        for (const line of txt.split(/\r?\n/)) {
          if (!line.trim().startsWith('data:')) continue;
          try { full += extractGeminiText(JSON.parse(line.trim().slice(5).trim())); } catch { }
        }
        if (full && opts.onChunk) opts.onChunk(full);
      } else {
        full = extractGeminiText(await res.json());
        if (full && opts.onChunk) opts.onChunk(full);
      }
      clearTimeout(timer);
      abortCtrls.delete(ctrl);
      return { raw: full, model };
    } catch (err) {
      clearTimeout(timer);
      abortCtrls.delete(ctrl);
      if (err && err.name === 'AbortError' && opts.isCancelled && opts.isCancelled()) {
        throw Object.assign(new Error('Stopped'), { aborted: true });
      }
      throw err;
    }
  }

  async function verifyKey(rawKey) {
    const k = cleanGeminiKey(rawKey);
    if (!k) return { ok: false, msg: 'Paste a Gemini API key first.' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: true, offline: true, msg: 'Saved locally (offline — will verify when online).' };
    }
    const { model } = await generateStream([{ text: 'OK' }], {
      keyOverride: k,
      stream: false,
      hedge: false,
      maxOutputTokens: 8,
      timeoutMs: 12000,
    });
    return { ok: true, model, msg: `API key verified ✔ (${model})` };
  }

  async function translateAudio(blob, rawMime, hooks = {}) {
    const b64 = await blobToBase64(blob);
    let cleanMime = (rawMime || blob.type || '').split(';')[0].trim().toLowerCase();
    if (cleanMime === 'video/mp4') cleanMime = 'audio/mp4';
    if (!cleanMime) {
      const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
      cleanMime = /iPad|iPhone|iPod/.test(ua) ? 'audio/mp4' : 'audio/webm';
    }
    let line1Fired = false;
    const { raw } = await generateStream([
      { inline_data: { mime_type: cleanMime, data: b64 } },
      { text: 'Interpret.' },
    ], {
      system: audioSystemPrompt(hooks.direction || 'auto'),
      trackAbort: true,
      stream: true,
      maxOutputTokens: 160,
      timeoutMs: 10000,
      isCancelled: hooks.isCancelled,
      onChunk: full => {
        const nl = full.indexOf('\n');
        if (!line1Fired && nl >= 0) {
          line1Fired = true;
          const parsed = parseLine1(full.slice(0, nl));
          if (parsed && parsed.tgtText && hooks.onLine1) hooks.onLine1(parsed);
        } else if (!line1Fired && hooks.onPartial) {
          const p = full.replace(/^(VI|TW|vi-VN|zh-TW)\s*[:|｜]\s*/i, '').trim();
          if (p && !/^EMPTY\b/i.test(p)) hooks.onPartial(p);
        }
      },
    });
    return parseTwoLines(raw);
  }

  async function translateText(text, dir, hooks = {}) {
    if (backendTranslateUrl && !getKey()) {
      const r = await fetchImpl(backendTranslateUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, dir }),
      });
      if (r.ok) return r.json();
    }
    const sys = dir === 'zh-TW'
      ? 'Translate Taiwan Mandarin to natural spoken Vietnamese. Output ONLY 1 line: VI|<translation>.'
      : dir === 'vi-VN'
        ? 'Translate Vietnamese to natural Taiwan Mandarin (Traditional Chinese). Output ONLY 1 line: TW|<translation>.'
        : 'Translate between Taiwan Mandarin (zh-TW, Traditional Chinese) and Vietnamese (vi-VN). Output ONLY 1 line: <VI or TW>|<translation>.';
    const { raw } = await generateStream([{ text }], {
      system: sys,
      stream: true,
      maxOutputTokens: 120,
      timeoutMs: 10000,
      onChunk: full => {
        if (hooks.onPartial) {
          const p = full.replace(/^(VI|TW|vi-VN|zh-TW)\s*[:|｜]\s*/i, '').trim();
          if (p) hooks.onPartial(p);
        }
      },
    });
    const parsed = parseLine1(raw.split(/\r?\n/)[0] || '');
    if (!parsed || !parsed.tgtText) return { srcLang: 'zh-TW', srcText: text, tgtLang: 'vi-VN', tgtText: '' };
    return { srcLang: parsed.srcLang, srcText: text, tgtLang: parsed.tgtLang, tgtText: parsed.tgtText };
  }

  return { verifyKey, translateAudio, translateText, abortAll };
}
