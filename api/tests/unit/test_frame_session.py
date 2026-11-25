"""Frame sign-in: caller and parent-origin checks (src/services/frame_session.py)."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from src.core.principal import UserPrincipal
from src.services import frame_session
from src.services.frame_session import (
    FrameSessionRefused,
    ensure_frame_session_caller,
    issue_frame_session,
    normalize_origin,
    parent_origin_allowed,
)


def _human(**overrides) -> UserPrincipal:
    values = dict(
        user_id=uuid4(),
        email="tech@example.com",
        organization_id=uuid4(),
        is_active=True,
        auth_session_id=uuid4(),
    )
    values.update(overrides)
    return UserPrincipal(**values)


@pytest.fixture
def allowed(monkeypatch):
    def _set(value: str) -> None:
        settings = SimpleNamespace(
            frame_signin_allowed_origins_list=[o.strip() for o in value.split(",") if o.strip()]
        )
        monkeypatch.setattr(frame_session, "get_settings", lambda: settings)

    return _set


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("https://Spire.HaloPSA.com", "https://spire.halopsa.com"),
        ("https://spire.halopsa.com/", "https://spire.halopsa.com"),
        ("https://spire.halopsa.com:443", "https://spire.halopsa.com"),
        ("http://halo.test:8080", "http://halo.test:8080"),
        ("https://spire.halopsa.com/ticket?id=1", None),
        ("https://user:pw@spire.halopsa.com", None),
        ("javascript:alert(1)", None),
        ("spire.halopsa.com", None),
        ("", None),
    ],
)
def test_normalize_origin(raw, expected):
    assert normalize_origin(raw) == expected


def test_parent_origin_allowed_matches_normalized_list(allowed):
    allowed("https://spire.halopsa.com/, http://halo.test")
    assert parent_origin_allowed("https://SPIRE.halopsa.com")
    assert parent_origin_allowed("http://halo.test")
    assert not parent_origin_allowed("https://evil.example")
    assert not parent_origin_allowed("https://spire.halopsa.com.evil.example")


def test_empty_allowlist_disables_frame_sign_in(allowed):
    allowed("")
    assert not parent_origin_allowed("https://spire.halopsa.com")


def test_human_session_is_accepted():
    ensure_frame_session_caller(_human())


@pytest.mark.parametrize(
    "overrides",
    [
        {"embed": True},
        {"impersonated_by_user_id": uuid4(), "impersonation_session_id": uuid4()},
        {"engine_execution_id": str(uuid4())},
        {"service_id": str(uuid4())},
        {"auth_session_id": None},
    ],
)
def test_non_interactive_callers_are_refused(overrides):
    with pytest.raises(FrameSessionRefused):
        ensure_frame_session_caller(_human(**overrides))


@pytest.mark.asyncio
async def test_issue_frame_session_issues_a_new_session_family(monkeypatch, allowed):
    allowed("https://spire.halopsa.com")
    issued = AsyncMock(return_value="tokens")
    monkeypatch.setattr(frame_session, "issue_human_session", issued)
    principal = _human()

    assert await issue_frame_session(principal, "https://spire.halopsa.com") == "tokens"
    issued.assert_awaited_once_with(principal.user_id)


@pytest.mark.asyncio
async def test_issue_frame_session_refuses_unlisted_parent(monkeypatch, allowed):
    allowed("https://spire.halopsa.com")
    issued = AsyncMock()
    monkeypatch.setattr(frame_session, "issue_human_session", issued)

    with pytest.raises(FrameSessionRefused):
        await issue_frame_session(_human(), "https://evil.example")
    issued.assert_not_awaited()
