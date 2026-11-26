"""Frame sign-in session family: issue, refresh by body, rotation, logout.

The test stack allows ``https://parent.example`` (docker-compose.test.yml).
"""

from __future__ import annotations

PARENT = "https://parent.example"


def _issue(client, headers, parent=PARENT):
    return client.post("/auth/frame-session", headers=headers, json={"parent_origin": parent})


def test_frame_session_is_a_separate_refreshable_session(private_client, platform_admin):
    issued = _issue(private_client, platform_admin.headers)
    assert issued.status_code == 200, issued.text
    tokens = issued.json()
    assert tokens["access_token"] != platform_admin.access_token
    assert "set-cookie" not in issued.headers

    me = private_client.get("/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert me.status_code == 200
    assert me.json()["email"] == platform_admin.email

    rotated = private_client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert rotated.status_code == 200, rotated.text
    new_tokens = rotated.json()
    assert new_tokens["refresh_token"] != tokens["refresh_token"]

    replay = private_client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert replay.status_code == 401

    private_client.cookies.clear()
    logout = private_client.post(
        "/auth/logout",
        headers={"Authorization": f"Bearer {new_tokens['access_token']}"},
        json={"refresh_token": new_tokens["refresh_token"]},
    )
    assert logout.status_code == 200, logout.text
    private_client.cookies.clear()
    after = private_client.post("/auth/refresh", json={"refresh_token": new_tokens["refresh_token"]})
    assert after.status_code == 401

    # Ending the frame session leaves the person's own session family alive. Any
    # revocation advances the authorization epoch, so existing access tokens must
    # refresh once (upstream behavior); the person's own refresh token still works.
    own = private_client.post("/auth/refresh", json={"refresh_token": platform_admin.refresh_token})
    assert own.status_code == 200, own.text
    platform_admin.set_tokens(own.json()["access_token"], own.json()["refresh_token"])
    still = private_client.get("/auth/me", headers=platform_admin.headers)
    assert still.status_code == 200


def test_frame_session_refuses_unlisted_parent(private_client, platform_admin):
    refused = _issue(private_client, platform_admin.headers, parent="https://evil.example")
    assert refused.status_code == 403


def test_frame_session_requires_sign_in(private_client):
    refused = _issue(private_client, {})
    assert refused.status_code == 401
