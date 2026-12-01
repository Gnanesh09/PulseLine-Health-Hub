---
name: Mobile app conventions
description: Non-obvious rules for the Expo patient app (auth, private images, tab bar, fonts, how to verify signed-in screens).
---

- Mobile signs in with a Bearer token (Session responses include `token`), not the web cookie. Record page/thumb URLs are private and relative: always load them through the authed-image helper so the header is sent.
- Custom floating tab bar uses `Tabs` from `expo-router/js-tabs`; its BottomTabBarProps has `navigateToTab(routeKey)`, not `navigation`.
  **Why:** the user's reference screens use a dark floating pill bar; NativeTabs cannot do that.
- Fonts: Google Sans; swapping fonts must only need `constants/typography.ts`.
  **Why:** the user asked to be able to change fonts later easily.
- Every screen has skeleton loaders and uses PNG 3D illustrations, not only icons (user request).
- Verifying signed-in screens: the testing subagent and the Screenshot tool cannot sign in on the private Expo domain. Working method: get a token from `/api/auth/test-login`, launch `/repl/tools/bin/chromium` headless with remote debugging against the local Expo web port, set localStorage `pulseline.session.token`, then navigate and screenshot via CDP (Node's built-in WebSocket).
- Screens load several queries at once, so server "ensure X exists on read" helpers need a per-patient lock or they insert duplicates (this happened with today's medication schedule).
- Uploads from the phone: Expo's fetch rejects RN-style `{uri,name,type}` FormData parts ("Unsupported FormDataPart implementation"). Append an object with `name/type/size` and `bytes()`/`arrayBuffer()` (backed by expo-file-system `File`) instead.
  **Why:** this broke voice turns and photo uploads on real phones; web never showed it.
- Live call runs inside a hidden WebView (iframe on web) that loads the API's call-engine page; the page owns mic, PCM playback and the Deepgram socket and talks to RN via postMessage. The old turn-based screen stays as the "Step-by-step call" fallback.
  **Why:** expo-audio's iOS AudioStream forces the record-only session (no playback) and Expo Go has no PCM stream player. Not yet proven on a real phone's WebView.
- Mobile feature parity with the website is a standing requirement: when a patient feature lands on web, add it to the app too, in the existing app design (user request, Dec 2026).
- New accounts are sent from the tabs layout to the onboarding screen until `onboardingComplete`. Sign-up saves `onboardingStep: 1`, so both web and mobile treat "step 1 with no date of birth" as step 0.
