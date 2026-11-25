// SPIRETECH-LOCAL (pending upstream PR): frame sign-in token storage.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	ACCESS_TOKEN_KEY,
	EMBED_TOKEN_KEY,
	FRAME_REFRESH_TOKEN_KEY,
	clearAuthTokens,
	getActiveToken,
	getFrameParentOrigin,
	getFrameRefreshToken,
	isFrameSignInContext,
	isFramedSignInSession,
	setFrameRefreshToken,
	setFrameSession,
} from "./auth-token";

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
	sessionStorage.clear();
});

function framed() {
	vi.spyOn(window, "top", "get").mockReturnValue({} as Window);
}

describe("frame sign-in storage", () => {
	it("stores the handed-over session in this frame's storage and drops an embed token", () => {
		sessionStorage.setItem(EMBED_TOKEN_KEY, "embed");
		setFrameSession("access", "refresh");

		expect(getActiveToken()).toBe("access");
		expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe("access");
		expect(getFrameRefreshToken()).toBe("refresh");
		expect(sessionStorage.getItem(EMBED_TOKEN_KEY)).toBeNull();
	});

	it("keeps the rotated refresh token", () => {
		setFrameSession("access", "refresh-1");
		setFrameRefreshToken("refresh-2");
		expect(localStorage.getItem(FRAME_REFRESH_TOKEN_KEY)).toBe("refresh-2");
	});

	it("clears the frame refresh token on sign-out", () => {
		setFrameSession("access", "refresh");
		clearAuthTokens();
		expect(getFrameRefreshToken()).toBeNull();
		expect(getActiveToken()).toBeNull();
	});
});

describe("frame sign-in context", () => {
	it("is off in a top-level window", () => {
		expect(isFrameSignInContext()).toBe(false);
	});

	it("is on in a frame without an embed token", () => {
		framed();
		expect(isFrameSignInContext()).toBe(true);
	});

	it("is off in a frame that holds an HMAC embed token", () => {
		framed();
		sessionStorage.setItem(EMBED_TOKEN_KEY, "embed");
		expect(isFrameSignInContext()).toBe(false);
	});

	it("reads the parent origin from the referrer when ancestorOrigins is unavailable", () => {
		vi.spyOn(document, "referrer", "get").mockReturnValue(
			"https://spire.halopsa.com/ticket?id=1",
		);
		expect(getFrameParentOrigin()).toBe("https://spire.halopsa.com");
	});

	it("returns null without a referrer", () => {
		vi.spyOn(document, "referrer", "get").mockReturnValue("");
		expect(getFrameParentOrigin()).toBeNull();
	});
});

describe("framed sign-in presentation", () => {
	it("is a framed session only inside another site's frame with a frame session", () => {
		expect(isFramedSignInSession()).toBe(false);
		setFrameSession("access", "refresh");
		expect(isFramedSignInSession()).toBe(false);
		framed();
		expect(isFramedSignInSession()).toBe(true);
		localStorage.clear();
		expect(isFramedSignInSession()).toBe(false);
	});
});
