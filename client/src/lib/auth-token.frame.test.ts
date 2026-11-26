// frame sign-in token storage.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	abandonFramedEmbedSession,
	ACCESS_TOKEN_KEY,
	EMBED_TOKEN_KEY,
	FRAME_REFRESH_TOKEN_KEY,
	clearAuthTokens,
	getActiveToken,
	getFrameParentOrigin,
	getFrameRefreshToken,
	isFrameSignInContext,
	isFramedByAnotherOrigin,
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
			"https://psa.example.com/ticket?id=1",
		);
		expect(getFrameParentOrigin()).toBe("https://psa.example.com");
	});

	it("returns null without a referrer", () => {
		vi.spyOn(document, "referrer", "get").mockReturnValue("");
		expect(getFrameParentOrigin()).toBeNull();
	});
});

describe("framed sign-in presentation", () => {
	it("applies inside another origin's frame, whichever session the frame runs on", () => {
		expect(isFramedByAnotherOrigin()).toBe(false);
		framed();
		vi.spyOn(document, "referrer", "get").mockReturnValue("https://admin.example.com/ticket");
		expect(isFramedByAnotherOrigin()).toBe(true);
		setFrameSession("access", "refresh");
		expect(isFramedByAnotherOrigin()).toBe(true);
	});

	it("does not apply to Bifrost's own same-origin frames", () => {
		framed();
		vi.spyOn(document, "referrer", "get").mockReturnValue(`${window.location.origin}/apps/x/edit`);
		expect(isFramedByAnotherOrigin()).toBe(false);
	});
});

describe("abandonFramedEmbedSession", () => {
	it("does nothing outside a frame or without an embed token", () => {
		const reload = vi.fn();
		const realLocation = window.location;
	vi.spyOn(window, "location", "get").mockReturnValue(
		new Proxy(realLocation, { get: (target, prop) => (prop === "reload" ? reload : Reflect.get(target, prop, target)) }),
	);
		sessionStorage.setItem(EMBED_TOKEN_KEY, "embed");
		expect(abandonFramedEmbedSession()).toBe(false);
		expect(sessionStorage.getItem(EMBED_TOKEN_KEY)).toBe("embed");
		expect(reload).not.toHaveBeenCalled();
	});

	it("drops a refused embed token in another site's frame and reloads once", () => {
		const reload = vi.fn();
		const realLocation = window.location;
	vi.spyOn(window, "location", "get").mockReturnValue(
		new Proxy(realLocation, { get: (target, prop) => (prop === "reload" ? reload : Reflect.get(target, prop, target)) }),
	);
		framed();
		sessionStorage.setItem(EMBED_TOKEN_KEY, "embed");
		sessionStorage.setItem("userId", "system");
		expect(abandonFramedEmbedSession()).toBe(true);
		expect(sessionStorage.getItem(EMBED_TOKEN_KEY)).toBeNull();
		expect(sessionStorage.getItem("userId")).toBeNull();
		expect(isFrameSignInContext()).toBe(true);
		sessionStorage.setItem(EMBED_TOKEN_KEY, "embed-again");
		expect(abandonFramedEmbedSession()).toBe(false);
		expect(reload).toHaveBeenCalledTimes(1);
	});
});
