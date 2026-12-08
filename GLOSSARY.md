# Domain & Architecture Glossary

Shared vocabulary for **Vietnam Trip Planner** following deep-module design (`codebase-design`):

- **Planner Module** (`frontend/modules/planner/app.js`): Deep module owning the trip itinerary, days, places, Leaflet map, ticket vault (IndexedDB), budget/fees, checklist, Firebase cloud sync, and exports.
- **Translate Module** (`frontend/modules/translate/index.js`): Deep module owning bilingual voice and text translation (`zh-TW` ↔ `vi-VN`), preferences, history, and the Apple-style 2-area split UI. Exposed to the Planner through a 6-method interface (`getKey`, `setKey`, `getKeyState`, `render`, `handleAction`, `stop`).
- **Translation Seam** (`frontend/modules/translate/adapters/`): Real seam with three concrete adapters behind the Translate Module:
  - **Instant Speech Adapter** (`instant-speech.js`): Browser `SpeechRecognition` + Google Translate / MyMemory (~0.1–0.3 s), locked to the touched language area until the user touches the opposite area.
  - **Gemini Live Adapter** (`gemini-live.js`): Persistent WebSocket (`BidiGenerateContent`) streaming 16 kHz PCM audio and playing native 24 kHz PCM replies (~0.7 s).
  - **Gemini HTTP Adapter** (`gemini-http.js`): Hedged parallel SSE fallback with 90 s per-model cooldown and key verification.
- **Audio Engine** (`frontend/modules/translate/audio-codec.js`): Encapsulates iOS/Android `AudioContext` + `speechSynthesis` unlock, 16 kHz PCM downsampling, 24 kHz gapless PCM playback at `0.85×–1.4×`, and Taiwan/Vietnamese voice selection.
- **Backend Server** (`backend/server.js`, `backend/routes/translate.js`): Optional zero-dependency Node.js host serving the static PWA and `/api/health` + `/api/translate` routes for local dev or self-hosted deployments.
- **Ticket Vault**: Local IndexedDB attachment store synced with Firebase Storage for offline boarding passes, QR codes, and PDFs.
- **Phone Pairing Link**: Base64URL `#sync=...` hash bundling Firebase config and/or on-device Gemini key without ever writing the Gemini key to Firestore.
