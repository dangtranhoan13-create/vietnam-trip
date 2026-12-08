/* Pure domain parsers & constants for Live Voice Translate (zh-TW <-> vi-VN). */

export const TR_RATES = [0.85, 1.0, 1.15, 1.25, 1.4];
export const GEMINI_LIVE_MODEL = 'models/gemini-3.1-flash-live-preview';
export const GEMINI_HTTP_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
];

export const TR_LIVE_SYS =
  'You are a simultaneous voice interpreter strictly between Taiwan Mandarin (zh-TW, Traditional Chinese) and Vietnamese (vi-VN). ' +
  'When you hear Chinese or Mandarin, speak ONLY the complete natural Vietnamese translation. ' +
  'When you hear Vietnamese, speak ONLY the complete natural Taiwan Mandarin translation. ' +
  'Never explain, never answer questions yourself, never repeat the original language, and NEVER leave any foreign word untranslated.';

export const TR_AUDIO_SYS =
  'Live interpreter between Taiwan Mandarin (zh-TW, Traditional Chinese) and Vietnamese (vi-VN). ' +
  'Translate EVERY word completely into natural target language — NEVER leave source-language words untranslated. ' +
  'Output ONLY 2 lines:\nLine 1: <VI or TW>|<complete natural translation>\nLine 2: <accurate transcript of what was spoken>\n' +
  'If silence/noise/unintelligible, output EMPTY.';

export function cleanGeminiKey(k) {
  return String(k || '').replace(/^['"\s]+|['"\s]+$/g, '').trim();
}

export function langFlag(code) {
  return code === 'vi-VN' ? '🇻🇳' : '🇹🇼';
}

export function langName(code) {
  return code === 'vi-VN' ? 'Tiếng Việt' : '繁體中文';
}

export function oppositeLang(code) {
  return code === 'vi-VN' ? 'zh-TW' : 'vi-VN';
}

export function detectTextLang(text) {
  return /[\u4e00-\u9fff\u3400-\u4dbf]/.test(String(text || '')) ? 'zh-TW' : 'vi-VN';
}

export function nextRate(current) {
  const idx = TR_RATES.indexOf(current);
  return TR_RATES[(idx + 1) % TR_RATES.length];
}

export function parseLine1(line) {
  const s = String(line || '').replace(/^```[a-z]*\s*/i, '').trim();
  if (!s || /^EMPTY\b/i.test(s)) return null;
  const m = s.match(/^(VI|TW|vi-VN|zh-TW)\s*[:|｜]\s*(.+)$/i);
  if (m) {
    const isVi = /^vi/i.test(m[1]);
    return {
      tgtLang: isVi ? 'vi-VN' : 'zh-TW',
      srcLang: isVi ? 'zh-TW' : 'vi-VN',
      tgtText: m[2].replace(/^["']|["']$/g, '').trim(),
    };
  }
  const tgtLang = detectTextLang(s);
  return { tgtLang, srcLang: oppositeLang(tgtLang), tgtText: s };
}

export function parseTwoLines(raw) {
  const cleaned = String(raw || '').replace(/^```[a-z]*\s*/i, '').replace(/```$/i, '').trim();
  if (!cleaned || /^EMPTY\b/i.test(cleaned)) {
    return { srcLang: 'zh-TW', srcText: '', tgtLang: 'vi-VN', tgtText: '' };
  }
  const lines = cleaned.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const first = parseLine1(lines[0] || '');
  if (!first || !first.tgtText) {
    return { srcLang: 'zh-TW', srcText: '', tgtLang: 'vi-VN', tgtText: '' };
  }
  const srcLine = (lines[1] || '').replace(/^(TW|VI|zh-TW|vi-VN|src|transcript)\s*[:|｜]\s*/i, '').trim();
  return { srcLang: first.srcLang, srcText: srcLine, tgtLang: first.tgtLang, tgtText: first.tgtText };
}

export function extractGeminiText(data) {
  const outParts = data?.candidates?.[0]?.content?.parts || [];
  return outParts
    .filter(p => p && typeof p.text === 'string' && !p.thought)
    .map(p => p.text)
    .join('');
}
