/* Backend Translate Route Module — optional server-side proxy keeping GEMINI_API_KEY off the client.
 * Accepts dependencies (apiKey, fetchImpl) for direct unit testing through its interface.
 */
import { GEMINI_HTTP_MODELS, detectTextLang, extractGeminiText, oppositeLang, parseLine1 } from '../../frontend/modules/translate/parsers.js';
import { translateFree } from '../../frontend/modules/translate/adapters/instant-speech.js';

export function createTranslateHandler({ apiKey = '', fetchImpl = fetch } = {}) {
  const cleanKey = String(apiKey || '').trim();

  async function translateWithGemini(text, dir) {
    const sys = dir === 'zh-TW'
      ? 'Translate Taiwan Mandarin to natural spoken Vietnamese. Output ONLY 1 line: VI|<translation>.'
      : dir === 'vi-VN'
        ? 'Translate Vietnamese to natural Taiwan Mandarin (Traditional Chinese). Output ONLY 1 line: TW|<translation>.'
        : 'Translate between Taiwan Mandarin (zh-TW, Traditional Chinese) and Vietnamese (vi-VN). Output ONLY 1 line: <VI or TW>|<translation>.';

    let lastErr = null;
    for (const model of GEMINI_HTTP_MODELS) {
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cleanKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sys }] },
            contents: [{ role: 'user', parts: [{ text }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 120,
              thinkingConfig: { thinkingLevel: 'MINIMAL' },
            },
          }),
        }
      );
      if (res.ok) {
        const raw = extractGeminiText(await res.json());
        const parsed = parseLine1(raw.split(/\r?\n/)[0] || '');
        if (parsed && parsed.tgtText) {
          return { srcLang: parsed.srcLang, srcText: text, tgtLang: parsed.tgtLang, tgtText: parsed.tgtText, provider: model };
        }
      } else if (res.status === 401 || res.status === 403) {
        throw new Error('Server GEMINI_API_KEY rejected');
      } else {
        lastErr = new Error(`Model ${model} returned HTTP ${res.status}`);
      }
    }
    throw lastErr || new Error('All Gemini models unavailable');
  }

  async function handleTranslate({ text, dir = 'auto' }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      const err = new Error('Missing "text" field');
      err.statusCode = 400;
      throw err;
    }
    if (cleanText.length > 2000) {
      const err = new Error('Text exceeds 2000 character limit');
      err.statusCode = 413;
      throw err;
    }
    if (cleanKey) {
      return translateWithGemini(cleanText, dir);
    }
    const srcLang = dir === 'auto' ? detectTextLang(cleanText) : (dir === 'vi-VN' ? 'vi-VN' : 'zh-TW');
    const tgtLang = oppositeLang(srcLang);
    const tgtText = await translateFree(cleanText, srcLang, tgtLang, { fetchImpl });
    return { srcLang, srcText: cleanText, tgtLang, tgtText, provider: 'free' };
  }

  function handleHealth() {
    return {
      ok: true,
      service: 'vietnam-trip-planner',
      hasServerGeminiKey: Boolean(cleanKey),
      timestamp: new Date().toISOString(),
    };
  }

  return { handleHealth, handleTranslate };
}
