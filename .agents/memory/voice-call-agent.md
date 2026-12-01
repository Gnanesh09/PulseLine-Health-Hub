---
name: Live voice call (Deepgram Voice Agent)
description: Provider behaviour and safety decisions for call mode that the code alone doesn't explain.
---
- Deepgram `agent.think` takes an ordered array and retries each turn down it, emitting a `Warning`. Groq gpt-oss-20b hits TPM 429s within a few turns, so keep Deepgram's managed LLM last.
  **How to apply:** treat think Warnings as a traced fallback, not a failure.
- `AgentStartedSpeaking` is not reliably sent; treat incoming agent audio as the speaking signal.
- Red-flag regexes are advice-grade (they match questions and negations). Anything that auto-writes on a match (call SOS) must also pass the clear-current-emergency check; otherwise ask once.
  **Why:** review found "benefits" matched "fits" and "I have no chest pain" would auto-dispatch.
- No mic in the sandbox: Chromium's fake-audio-capture flag with a Deepgram TTS wav drives a real call end to end.
- In the call-engine page, never await AudioContext.resume() unguarded: without a user tap it never resolves (WebView/headless), and the call hung on "Calling...". Race it with a short timeout.
- Testing a spoken call: Deepgram TTS a question to a 16 kHz wav, pad with leading silence, and pass it via Chromium's fake-audio-capture file flag with %noloop.
