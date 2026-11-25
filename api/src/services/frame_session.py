"""Sign a person in to a Bifrost App rendered inside another site's iframe.

Browsers partition a third-party iframe's storage and do not send Bifrost's
``SameSite=Lax`` session cookies to it, so a framed App never sees the person's
normal Bifrost session. The client opens a top-level Bifrost window that is
signed in normally (SSO included), asks this service for a separate session
family, and hands the tokens to the iframe with an origin-checked
``postMessage``. The iframe then refreshes through the existing body path of
``POST /auth/refresh``, so rotation, revocation, logout and the authorization
epoch apply exactly as for any browser session.

Only parents listed in ``BIFROST_FRAME_SIGNIN_ALLOWED_ORIGINS`` qualify. The
parent origin is reported by Bifrost's own code running in the iframe (from
``location.ancestorOrigins`` or the referrer); a hostile page cannot change
that code, and it cannot receive the tokens itself because the popup posts
only to its own origin.
"""

from __future__ import annotations

from urllib.parse import urlsplit

from shared.browser_impersonation import is_browser_impersonation
from shared.human_sessions import SessionTokens, issue_human_session
from src.config import get_settings
from src.core.principal import UserPrincipal


class FrameSessionRefused(Exception):
    """The caller or parent origin may not receive a frame session."""


def normalize_origin(value: str) -> str | None:
    """Return ``scheme://host[:port]`` for an http(s) origin, else None."""
    try:
        parts = urlsplit(value.strip())
    except ValueError:
        return None
    if parts.scheme not in ("https", "http") or not parts.hostname:
        return None
    if parts.username or parts.password:
        return None
    if parts.path not in ("", "/") or parts.query or parts.fragment:
        return None
    host = parts.hostname.lower()
    default_port = 443 if parts.scheme == "https" else 80
    port = f":{parts.port}" if parts.port and parts.port != default_port else ""
    return f"{parts.scheme}://{host}{port}"


def parent_origin_allowed(parent_origin: str) -> bool:
    origin = normalize_origin(parent_origin)
    if origin is None:
        return False
    allowed = {
        normalized
        for raw in get_settings().frame_signin_allowed_origins_list
        if (normalized := normalize_origin(raw)) is not None
    }
    return origin in allowed


def ensure_frame_session_caller(principal: UserPrincipal) -> None:
    """Only a person's own interactive session may start a frame session."""
    if principal.embed:
        raise FrameSessionRefused("Embed sessions cannot start a frame session")
    if is_browser_impersonation(principal):
        raise FrameSessionRefused("Support sessions cannot start a frame session")
    if principal.engine_execution_id or principal.service_id:
        raise FrameSessionRefused("Run credentials cannot start a frame session")
    if principal.auth_session_id is None:
        raise FrameSessionRefused("A signed-in browser session is required")


async def issue_frame_session(principal: UserPrincipal, parent_origin: str) -> SessionTokens:
    """Issue a new human session family for a framed App on an allowed parent."""
    ensure_frame_session_caller(principal)
    if not parent_origin_allowed(parent_origin):
        raise FrameSessionRefused("This site is not allowed to embed Bifrost")
    return await issue_human_session(principal.user_id)
