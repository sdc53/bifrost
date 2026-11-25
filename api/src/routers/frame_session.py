"""Frame sign-in: a separate session for a Bifrost App inside another site's iframe.

See ``src/services/frame_session.py`` for the flow and its security boundary.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, Field

from shared.human_sessions import HumanSessionUnavailable
from src.core.auth import CurrentActiveUser
from src.core.db_deps import DbSession
from src.core.log_safety import log_safe
from src.core.rate_limit import auth_limiter, get_client_ip
from src.services.audit import emit_audit
from src.services.frame_session import (
    FrameSessionRefused,
    issue_frame_session,
    normalize_origin,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])


class FrameSessionRequest(BaseModel):
    parent_origin: str = Field(..., max_length=255, description="Origin of the site framing the App")


class FrameSessionResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


@router.post("/frame-session", response_model=FrameSessionResponse)
async def create_frame_session(
    body: FrameSessionRequest,
    request: Request,
    current_user: CurrentActiveUser,
    db: DbSession,
) -> FrameSessionResponse:
    """Issue tokens for a framed App. Sets no cookies; the caller relays them."""
    await auth_limiter.check("frame-session", get_client_ip(request))
    try:
        tokens = await issue_frame_session(current_user, body.parent_origin)
    except FrameSessionRefused as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except HumanSessionUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The account cannot sign in",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    parent = normalize_origin(body.parent_origin)
    logger.info(f"Frame session issued for {log_safe(current_user.email)} on {log_safe(parent or '')}")
    await emit_audit(
        db,
        "auth.frame_session.issued",
        resource_type="user",
        resource_id=current_user.user_id,
        details={"parent_origin": parent},
    )
    return FrameSessionResponse(access_token=tokens.access_token, refresh_token=tokens.refresh_token)
