---
name: Groq model availability
description: Which Groq models actually exist for this project's key, and why the pool is resolved against Groq's live /models list.
---
- As of 2026-11-29 the project's Groq key lists only gpt-oss-120b, gpt-oss-20b, qwen/qwen3.8-27b (accepts images; the only vision model) plus non-chat models. Llama 3.x and Llama-4 vision models return 404 model_not_found.
  **Why:** Groq retires models often; a hard-coded pool silently wasted calls on 404s.
  **How to apply:** never trust the static catalogue; the pool is filtered via Groq's /models (cached 10 min) and 404s park a model for hours. Recheck `/api/admin/ai/models` before demos.
- gpt-oss models reject array (image) message content; qwen3.8 rejects images smaller than 32px.
- Pinecone index is shared by dev and production; non-production namespaces are prefixed `dev-` because both databases reuse patient ids.
