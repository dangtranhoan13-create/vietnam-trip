/* Translate UI Renderer — Direction Switch + Sentence-by-Sentence Smooth-Scroll Big Screen & Live Auto. */
import { langFlag, langName, oppositeLang, splitSentences } from './parsers.js';

export function renderFeedHtml(history, esc) {
  if (!history.length) {
    return `<div class="empty" style="margin:0">Conversation history will appear here.<br>Translated phrases are saved here for quick <b>🔊 Replay</b> and <b>⛶ Big</b> display.</div>`;
  }
  return `<div class="sec-head" style="margin-top:2px"><span>Recent (${history.length})</span><button type="button" class="btn sm ghost danger" data-action="tr-clear-hist">Clear</button></div>` +
    history.map((m, idx) => `<div class="tr-msg ${idx === 0 ? 'latest' : ''}">
      <div class="tr-msg-top">
        <span>${langFlag(m.srcLang)} → ${langFlag(m.tgtLang)}</span>
        <span>· ${esc(m.time)}${m.ms ? ` · ⚡ ${(m.ms / 1000).toFixed(1)}s` : ''}</span>
        <span class="sp"></span>
        <button type="button" class="btn sm" data-action="tr-replay" data-id="${m.id}" title="Play voice">🔊</button>
        <button type="button" class="btn sm" data-action="tr-big" data-id="${m.id}" title="Show large text">⛶ Big</button>
      </div>
      <div class="tr-src">${esc(m.srcText)}</div>
      <div class="tr-tgt">${esc(m.tgtText)}</div>
    </div>`).join('');
}

export function renderScriptLinesHtml({ lines, liveText, tgtLang, esc }) {
  const placeholder = tgtLang === 'zh-TW'
    ? 'Tap Start — 繁體中文 sentences appear one by one here'
    : 'Tap Start — Tiếng Việt sentences appear one by one here';

  const cleanLive = String(liveText || '').trim();
  const liveParts = cleanLive ? splitSentences(cleanLive) : [];
  if (!lines.length && !liveParts.length) {
    return `<div class="tr-screen-text empty" id="trScreenEmpty">${esc(placeholder)}</div>`;
  }

  let html = '';
  const lastIdx = lines.length - 1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cls = (i === lastIdx && !liveParts.length) ? 'tr-line latest' : 'tr-line past';
    html += `<div class="${cls}" data-line-id="${esc(line.id)}">${esc(line.text)}</div>`;
  }
  if (liveParts.length) {
    for (let i = 0; i < liveParts.length; i++) {
      const isLast = i === liveParts.length - 1;
      html += `<div class="tr-line ${isLast ? 'live' : 'past'}" data-live-part="${i}">${esc(liveParts[i])}</div>`;
    }
  }
  return html;
}

export function buildScreenMeta({ latestForTgt, muted, hasKey }) {
  const micBadge = hasKey ? 'Silent mic' : 'Browser mic';
  const modeBadge = muted ? 'Text only' : 'Voice ON';
  if (latestForTgt && latestForTgt.ms) {
    return `⚡ ${(latestForTgt.ms / 1000).toFixed(1)}s · ${micBadge} · ${modeBadge}`;
  }
  return `${muted ? '🔇' : '🔊'} ${micBadge} · ${modeBadge}`;
}

export function buildScreenActsHtml({ latestForTgt, faceToFace, hasLines }) {
  return `<button type="button" class="btn sm" data-action="tr-flip-180" title="Rotate screen 180° for person across the table">${faceToFace ? '↻ Normal' : '↻ 180°'}</button>` +
    (hasLines ? `<button type="button" class="btn sm" data-action="tr-clear-screen" title="Clear script screen">✕</button>` : '') +
    (latestForTgt ? `<button type="button" class="btn sm" data-action="tr-replay" data-id="${latestForTgt.id}" title="Speak aloud">🔊</button><button type="button" class="btn sm" data-action="tr-big" data-id="${latestForTgt.id}" title="Fullscreen text">⛶</button>` : '');
}

function renderInstantBigScreen({ state, hasKey, esc }) {
  const srcLang = state.dualLang === 'zh-TW' ? 'zh-TW' : 'vi-VN';
  const tgtLang = oppositeLang(srcLang);
  const latestForTgt = state.history.find(h => h.tgtLang === tgtLang) || null;
  const lines = (state.screenLines || []).filter(l => l.tgtLang === tgtLang);
  const liveText = (state.liveTarget && state.liveTargetLang === tgtLang && !state.liveTargetFinal)
    ? state.liveTarget
    : '';
  const hasLines = lines.length > 0 || Boolean(liveText);

  const phaseCls = !state.active
    ? ''
    : (state.phase === 'listening' || state.phase === 'hearing' ? 'listening'
      : state.phase === 'translating' ? 'translating'
        : state.phase === 'speaking' ? 'speaking' : '');

  const pillText = !state.active
    ? 'Ready'
    : state.phase === 'hearing' ? 'Hearing…'
      : state.phase === 'listening' ? `Listening (${srcLang === 'vi-VN' ? 'VN' : 'TW'})…`
        : state.phase === 'translating' ? 'Translating…'
          : state.phase === 'speaking' ? 'Speaking…' : 'Ready';

  const metaText = buildScreenMeta({ latestForTgt, muted: state.muted, hasKey });

  return `<div class="tr-dir-bar">
      <div class="tr-dir-switch" role="tablist" aria-label="Translation direction">
        <button type="button" class="${srcLang === 'vi-VN' ? 'on' : ''}" data-action="tr-set-dir" data-lang="vi-VN">🇻🇳 VN → 🇹🇼 中文</button>
        <button type="button" class="${srcLang === 'zh-TW' ? 'on' : ''}" data-action="tr-set-dir" data-lang="zh-TW">🇹🇼 中文 → 🇻🇳 VN</button>
      </div>
      <button type="button" class="tr-spk-toggle ${state.muted ? 'off' : 'on'}" data-action="tr-mute" title="Turn translated voice ON or OFF (Text Only)">
        ${state.muted ? '🔇 Text Only' : '🔊 Speaker ON'}
      </button>
    </div>
    ${state.error ? `<div class="tr-status rec" id="trStatus">${esc(state.error)}</div>` : '<div class="tr-status" id="trStatus" hidden></div>'}
    <div class="tr-big-screen ${state.faceToFace ? 'flipped' : ''} ${phaseCls}" id="trBigScreen">
      <div class="tr-screen-head">
        <div class="tr-screen-lang">
          <span class="fl">${langFlag(tgtLang)}</span>
          <span>${langName(tgtLang)}</span>
        </div>
        <span class="tr-screen-pill" id="trScreenPill">${phaseCls === 'listening' ? '<span class="tr-dot"></span>' : ''}${esc(pillText)}</span>
      </div>
      <div class="tr-screen-stage">
        <div class="tr-screen-body ${hasLines ? 'has-lines' : ''}" id="trScriptBody">
          <div class="tr-script-list ${hasLines ? '' : 'empty-wrap'}" id="trScriptList">${renderScriptLinesHtml({ lines, liveText, tgtLang, esc })}</div>
        </div>
        <button type="button" class="tr-scroll-jump" id="trScrollJump" data-action="tr-scroll-bottom" hidden>↓ Latest</button>
      </div>
      <div class="tr-screen-foot">
        <button type="button" class="tr-listen-btn ${state.active ? 'on' : ''}" id="trListenBtn" data-action="tr-instant-toggle">
          ${state.active ? '⏹ Stop' : '🎙️ Start'}
        </button>
        <span class="tr-screen-meta" id="trScreenMeta">${esc(metaText)}</span>
        <div class="tr-screen-acts" id="trScreenActs">
          ${buildScreenActsHtml({ latestForTgt, faceToFace: state.faceToFace, hasLines })}
        </div>
      </div>
    </div>`;
}

export function renderTranslateView(el, { state, hasKey, canInstant, useAuto, esc, onKeySubmit, onTypeSubmit, onScriptScroll }) {
  const speedLbl = (state.rate === 1 ? '1' : String(state.rate)) + '×';
  const pauseLbl = state.pauseMs <= 650 ? '⚡ 0.5s' : '🐢 0.9s';

  let h = `<div class="tr-wrap">
    <div class="tr-top">
      <div>
        <h2 style="font-size:20px;margin:0">🌐 Live Translate</h2>
        <div class="tr-badges" style="margin-top:4px">
          <span class="cal-pill accent">🇹🇼 繁體中文 ↔ 🇻🇳 Tiếng Việt</span>
          <button type="button" class="tr-mode-btn ${hasKey ? 'auto' : ''}" data-action="tr-toggle-key" title="Configure free Gemini API key for silent live mic">
            ${hasKey ? '🔑 Gemini Key ON' : '⚡ Add Gemini Key'}
          </button>
        </div>
      </div>
      <div class="tr-ctrls">
        ${hasKey ? `<button type="button" class="btn sm" data-action="tr-pause" title="Sentence pause sensitivity">${pauseLbl}</button>` : ''}
        <button type="button" class="btn sm" data-action="tr-cont" title="Keep listening after each sentence">${state.continuous ? '🔁 Continuous' : '1️⃣ Single'}</button>
        <button type="button" class="btn sm" data-action="tr-speed" title="Voice speed (0.85× to 1.4×)">${speedLbl}</button>
        ${useAuto ? `<button type="button" class="btn sm" data-action="tr-mute" title="Toggle voice output">${state.muted ? '🔇' : '🔊'}</button>` : ''}
      </div>
    </div>`;

  if (state.keyOpen) {
    h += `<form class="tr-key-box" id="trKeyForm">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
        <b>🎙️ Gemini Live Auto-Detect (Free API Key)</b>
        <button type="button" class="btn sm ghost" data-action="tr-toggle-key">✕</button>
      </div>
      <p class="hint" style="margin:0 0 8px">
        Silent real-time mic streaming on <b>Android & iPhone</b> (no Android Speech beep) via Gemini Live.
        Get a free key at <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener">aistudio.google.com/api-keys</a>.
        Saved on this device only (never uploaded to Firestore) and bundled into your Phone Setup Link.
      </p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <input type="${state.keyReveal ? 'text' : 'password'}" class="inp" id="trKeyInput" value="${esc(state.key)}" placeholder="AIza... or AQ...." style="flex:1;min-width:180px" autocomplete="off" spellcheck="false">
        <button type="button" class="btn sm" data-action="tr-reveal-key" title="Show or hide key">${state.keyReveal ? '🙈' : '👁️'}</button>
        <button type="submit" class="btn sm primary" ${state.keyTesting ? 'disabled' : ''}>${state.keyTesting ? 'Testing…' : 'Save & Test'}</button>
        ${hasKey ? '<button type="button" class="btn sm" data-action="copy-pair-link" title="Copy 1-tap link to send this key to your phone">🔗 Phone link</button>' : ''}
        ${hasKey ? '<button type="button" class="btn sm danger" data-action="tr-clear-key">Clear</button>' : ''}
      </div>
      ${state.keyStatus ? `<p class="hint" style="margin:8px 0 0;font-weight:700;color:${state.keyOk ? 'var(--accent)' : 'var(--danger)'}">${esc(state.keyStatus)}</p>` : ''}
    </form>`;
  }

  if (hasKey && canInstant) {
    h += `<div class="tr-toolbar">
      <div class="tr-eng-switch" role="tablist" aria-label="Translation mode">
        <button type="button" class="${!useAuto ? 'on' : ''}" data-action="tr-engine" data-engine="instant" title="Direction-locked silent sentence-by-sentence Big Screen">🔇 Silent Screen</button>
        <button type="button" class="${useAuto ? 'on' : ''}" data-action="tr-engine" data-engine="auto" title="1-button auto-detect TW ↔ VN">🎙️ Live Auto</button>
      </div>
      ${useAuto ? `<button type="button" class="tr-stop" id="trStopBtn" data-action="tr-stop" ${state.active ? '' : 'hidden'}>⏹ Stop</button>` : ''}
    </div>`;
  }

  if (useAuto) {
    h += `<div class="tr-stage">
      <div class="tr-status" id="trStatus"></div>
      <div class="tr-mic-row">
        <button type="button" class="tr-mic" id="trMicBtn" data-action="tr-start">
          <span class="m-ico">🎙️</span><span class="m-lbl">Start</span>
        </button>
        ${!(hasKey && canInstant) ? `<button type="button" class="tr-stop" id="trStopBtn" data-action="tr-stop" ${state.active ? '' : 'hidden'}>⏹ Stop</button>` : ''}
      </div>
      <div class="tr-interim" id="trInterim">${esc(state.interim)}</div>
      <div class="hint" style="margin-top:-4px">Streams audio silently — pause ~${(state.pauseMs <= 650 ? 0.5 : 0.9).toFixed(1)} s or tap mic to send / interrupt immediately.</div>
    </div>`;
  } else {
    h += renderInstantBigScreen({ state, hasKey, esc });
  }

  h += `<form class="tr-type" id="trTypeForm">
      <select id="trTypeDir" aria-label="Direction">
        <option value="auto" ${state.typeDir === 'auto' ? 'selected' : ''}>Auto</option>
        <option value="zh-TW" ${state.typeDir === 'zh-TW' ? 'selected' : ''}>🇹🇼→🇻🇳</option>
        <option value="vi-VN" ${state.typeDir === 'vi-VN' ? 'selected' : ''}>🇻🇳→🇹🇼</option>
      </select>
      <input id="trTypeInput" placeholder="Type 繁體中文 or Tiếng Việt to translate & speak…" autocomplete="off">
      <button type="submit" class="btn sm primary">Send</button>
    </form>
    <div class="tr-feed" id="trFeed">${renderFeedHtml(state.history, esc)}</div>
  </div>`;

  el.innerHTML = h;

  const kf = el.querySelector('#trKeyForm');
  if (kf) kf.addEventListener('submit', e => {
    e.preventDefault();
    const inp = el.querySelector('#trKeyInput');
    onKeySubmit((inp && inp.value) || '');
  });
  const tf = el.querySelector('#trTypeForm');
  if (tf) tf.addEventListener('submit', e => {
    e.preventDefault();
    onTypeSubmit();
  });
  const sb = el.querySelector('#trScriptBody');
  if (sb && onScriptScroll) sb.addEventListener('scroll', onScriptScroll, { passive: true });
}

export function openBigTextDialog(turn, esc) {
  if (!turn || typeof document === 'undefined') return;
  const body = document.querySelector('#bigTextBody');
  const dlg = document.querySelector('#bigTextDlg');
  if (!body || !dlg) return;
  body.innerHTML = `<div class="kicker">${langFlag(turn.srcLang)} ${langName(turn.srcLang)} → ${langFlag(turn.tgtLang)} ${langName(turn.tgtLang)}</div>
    <div class="big-text-main">${esc(turn.tgtText)}</div>
    <div class="big-text-sub">${esc(turn.srcText)}</div>
    <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
      <button type="button" class="btn primary" data-action="tr-replay" data-id="${turn.id}">🔊 Speak again</button>
      <button type="button" class="btn" data-action="tr-close-big">Close</button>
    </div>`;
  if (!dlg.open) dlg.showModal();
}
