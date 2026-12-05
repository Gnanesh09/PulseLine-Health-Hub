---
name: Live voice call (ElevenLabs + Groq)
description: Provider behaviour and safety decisions for call mode that the code alone doesn't explain.
---
- In-app voice is ElevenLabs only; Deepgram was removed at the user's request (Dec 2026). The server owns listen -> think -> speak so barge-in can abort the exact LLM request and audio stream, and approvals/guardrails stay identical to chat.
- Scribe sends the utterance's `language_code` in a separate message right *after* the plain commit. Language must be decided per utterance (wait briefly for it); a code carried over from the previous turn once made English turns reply in Hinglish.
  **How to apply:** never let a speech-to-text language code override clear current-turn text; use it only for short or ambiguous utterances.
- Devanagari vowel signs are combining marks (\p{M}); a "real word" test of consecutive \p{L} misses short Hindi words like "रुको". Short words can also commit with no partial, so a commit must also send `user_speaking` (clients only stop queued playback on that event).
- Groq free tier: gpt-oss-20b and -120b both hit tokens-per-minute 429s after a burst of turns. Calls wait briefly and retry once when every model is rate limited; test scripts must pace calls.
- ElevenLabs PCM chunks can have odd byte lengths; carry the odd byte so 16-bit samples never split.
- Red-flag regexes are advice-grade (they match questions and negations). Anything that auto-writes on a match (call SOS) must also pass the clear-current-emergency check; otherwise ask once.
  **Why:** review found "benefits" matched "fits" and "I have no chest pain" would auto-dispatch.
- In the call-engine page, never await AudioContext.resume() unguarded: without a user tap it never resolves (WebView/headless). Race it with a short timeout.
- The ElevenLabs Replit integration is one key per workspace, added by a workspace admin on the Integrations page.
