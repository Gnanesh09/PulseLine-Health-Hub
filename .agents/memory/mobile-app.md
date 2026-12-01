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
