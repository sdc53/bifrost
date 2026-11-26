# Draft PR: Sign in to Bifrost Apps embedded in another site (frame sign-in)

Not opened. Bifrost's CONTRIBUTING requires deliberate human review and an eligible basis
before any public contribution; the basis here is actual use (a HaloPSA Custom Tab that hosts a
Bifrost App for signed-in technicians). Remove this file from the branch before opening the PR.

## Problem

A Bifrost App shown inside another site's iframe cannot use a normal Bifrost session:

- browsers partition a third-party iframe's storage and do not send Bifrost's `SameSite=Lax`
  cookies to it, so being signed in to Bifrost in another tab does not carry over;
- SSO providers refuse to render inside frames, so `/login` cannot run in the iframe.

The HMAC embed route covers anonymous or app-scoped embeds, but it cannot carry a person's own
authority (#1407 / #1420 deliberately keep it to `agent_id`), so per-user features such as Chat
are unavailable to an embedded App.

## Change

- **API:** `POST /auth/frame-session` (personal, authenticated). For a caller with a normal human
  session it issues a **separate session family** through `issue_human_session`, returning access
  and refresh tokens in the body and setting no cookies. The parent site's origin must be in
  `BIFROST_FRAME_SIGNIN_ALLOWED_ORIGINS` (empty = feature off). Embed, impersonation, runtime,
  identity and session-less callers are refused. Rate-limited and audited
  (`auth.frame_session.issued`). Refresh, rotation, logout and the authority epoch work unchanged
  through the existing body path of `POST /auth/refresh`.
- **Client:**
  - When the SPA is signed out inside a cross-origin frame, `ProtectedRoute` shows a
    "Sign in to Bifrost" panel instead of redirecting to `/login`.
  - The button opens `/frame-signin?parent=...` top-level, which goes through normal sign-in,
    calls `/auth/frame-session`, and posts the tokens only to its same-origin opener; the frame
    accepts the message only from that origin and that popup.
  - The frame keeps the tokens in its own partitioned storage and refreshes by body.
  - Because no cookies reach the frame, the shell WebSocket and the App SDK sockets send the
    bearer as the `token` query, as embed tokens already do.
  - A framed session renders bare App content, like an embed session.

## Security notes

- The popup is a first-party, top-level page behind the normal sign-in; the frame never sees
  credentials, only tokens for a new session family of the same user.
- Tokens are posted with `targetOrigin = window.location.origin`; the receiver checks both
  `event.origin` and `event.source`.
- The allowlist is the boundary for which parents may host a signed-in App; no frame-ancestors
  policy is loosened.
- Ending the frame session revokes only that family (the epoch bump makes other access tokens
  refresh once, as for any logout).

## Tests

- `api/tests/unit/test_frame_session.py`, `api/tests/e2e/api/test_frame_session.py`
- `client/src/components/FrameSignIn.test.tsx`, `ProtectedRoute.test.tsx`,
  `client/src/lib/api-client.frame-signin.test.ts`, `auth-token.frame.test.ts`,
  `client/src/services/websocket.test.ts`, `client/src/lib/app-sdk/ws-client.test.ts`
- Access list, operation inventory and skill digest regenerated.

Validated in production behind a HaloPSA Custom Tab (sign-in popup, Chat, live approval cards).

## Additional cases (from production use)

- **Stale embed tokens.** A browser tab that previously loaded the App through the HMAC
  embed route keeps that embed token in its session storage across reloads. In another
  site's frame, if the embed token is refused, the App now drops it and reloads once into
  the "Sign in to Bifrost" prompt instead of stopping on the "Couldn't open this
  application" card. Covered by `auth-token.frame.test.ts` / `api-client.frame-signin.test.ts`.
- **Same-site embedding (not yet in this branch).** When the parent and Bifrost are the same
  site (e.g. `admin.example.com` framing `bifrost.example.com`), the frame shares Bifrost's
  cookies and storage with normal tabs. The frame should then use the existing Bifrost session
  when it can and only keep a separate frame session cross-site, and the bare, light
  presentation must key off "framed by another origin" rather than "holds a frame session".
  SpireTech's fork fixes this in d124438b4; it conflicts with this branch's marker cleanup and
  needs a hand port before the PR is opened.
