// frame sign-in refresh and auth failure.
import { afterEach, expect, it, vi } from "vitest";

import {
	ACCESS_TOKEN_KEY,
	FRAME_AUTH_REQUIRED_EVENT,
	FRAME_REFRESH_TOKEN_KEY,
} from "./auth-token";

function token(): string {
	const exp = Math.floor(Date.now() / 1000) + 3600;
	return `${btoa(JSON.stringify({ alg: "none" }))}.${btoa(JSON.stringify({ exp }))}.sig`;
}

function serialLocks() {
	Object.defineProperty(navigator, "locks", {
		configurable: true,
		value: {
			request: async <T>(_name: string, callback: () => Promise<T>) => callback(),
		},
	});
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	localStorage.clear();
	sessionStorage.clear();
	delete (navigator as unknown as { locks?: unknown }).locks;
	window.history.replaceState(null, "", "/");
});

it("refreshes a frame session through the body and keeps the rotated token", async () => {
	vi.resetModules();
	serialLocks();
	localStorage.setItem(FRAME_REFRESH_TOKEN_KEY, "frame-refresh-1");
	const fresh = token();
	const fetchMock = vi.fn(
		async () =>
			new Response(
				JSON.stringify({ access_token: fresh, refresh_token: "frame-refresh-2" }),
				{ status: 200 },
			),
	);
	vi.stubGlobal("fetch", fetchMock);
	const { refreshAccessToken } = await import("./api-client");

	await expect(refreshAccessToken()).resolves.toBe(true);
	const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
	expect(url).toBe("/api/auth/refresh");
	expect(JSON.parse(String(init.body))).toEqual({ refresh_token: "frame-refresh-1" });
	expect(localStorage.getItem(FRAME_REFRESH_TOKEN_KEY)).toBe("frame-refresh-2");
	expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe(fresh);
});

it("keeps the cookie refresh path when there is no frame session", async () => {
	vi.resetModules();
	serialLocks();
	const fetchMock = vi.fn(
		async () => new Response(JSON.stringify({ access_token: token() }), { status: 200 }),
	);
	vi.stubGlobal("fetch", fetchMock);
	const { refreshAccessToken } = await import("./api-client");

	await expect(refreshAccessToken()).resolves.toBe(true);
	const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
	expect(init.body).toBeUndefined();
	expect(localStorage.getItem(FRAME_REFRESH_TOKEN_KEY)).toBeNull();
});

it("asks a framed app to show frame sign-in instead of navigating to /login", async () => {
	vi.resetModules();
	vi.spyOn(window, "top", "get").mockReturnValue({} as Window);
	window.history.replaceState(null, "", "/apps/tech-support");
	const redirect = vi.spyOn(window.location, "href", "set").mockImplementation(() => {});
	const required = vi.fn();
	window.addEventListener(FRAME_AUTH_REQUIRED_EVENT, required);
	localStorage.setItem(FRAME_REFRESH_TOKEN_KEY, "frame-refresh");
	vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
	const { authFetch } = await import("./api-client");

	await expect(authFetch("/api/version")).rejects.toThrow();
	window.removeEventListener(FRAME_AUTH_REQUIRED_EVENT, required);
	expect(required).toHaveBeenCalled();
	expect(redirect).not.toHaveBeenCalled();
	expect(localStorage.getItem(FRAME_REFRESH_TOKEN_KEY)).toBeNull();
});

it("drops a refused embed token in another site's frame and reloads into frame sign-in", async () => {
	vi.resetModules();
	const reload = vi.fn();
	const realLocation = window.location;
	vi.spyOn(window, "location", "get").mockReturnValue(
		new Proxy(realLocation, { get: (target, prop) => (prop === "reload" ? reload : Reflect.get(target, prop, target)) }),
	);
	vi.spyOn(window, "top", "get").mockReturnValue({} as Window);
	sessionStorage.setItem("bifrost_embed_token", token());
	vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
	const { apiClient } = await import("./api-client");

	await apiClient.GET("/api/applications/{slug}", { params: { path: { slug: "tech-support" } } });
	expect(sessionStorage.getItem("bifrost_embed_token")).toBeNull();
	expect(reload).toHaveBeenCalledTimes(1);
});

it("drops an embed token bound to another App when the App lookup answers 404 in another site's frame", async () => {
	vi.resetModules();
	const reload = vi.fn();
	const realLocation = window.location;
	vi.spyOn(window, "location", "get").mockReturnValue(
		new Proxy(realLocation, { get: (target, prop) => (prop === "reload" ? reload : Reflect.get(target, prop, target)) }),
	);
	vi.spyOn(window, "top", "get").mockReturnValue({} as Window);
	sessionStorage.setItem("bifrost_embed_token", token());
	vi.stubGlobal("fetch", vi.fn(async () => new Response('{"detail":"Application \'tech-support\' not found"}', { status: 404 })));
	const { apiClient } = await import("./api-client");

	await apiClient.GET("/api/applications/{slug}", { params: { path: { slug: "tech-support" } } });
	expect(sessionStorage.getItem("bifrost_embed_token")).toBeNull();
	expect(reload).toHaveBeenCalledTimes(1);
});

it("keeps the embed token when an unrelated request answers 404", async () => {
	vi.resetModules();
	const reload = vi.fn();
	const realLocation = window.location;
	vi.spyOn(window, "location", "get").mockReturnValue(
		new Proxy(realLocation, { get: (target, prop) => (prop === "reload" ? reload : Reflect.get(target, prop, target)) }),
	);
	vi.spyOn(window, "top", "get").mockReturnValue({} as Window);
	sessionStorage.setItem("bifrost_embed_token", token());
	vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
	const { apiClient } = await import("./api-client");

	await apiClient.GET("/api/executions/{execution_id}", { params: { path: { execution_id: "00000000-0000-0000-0000-000000000001" } } });
	expect(sessionStorage.getItem("bifrost_embed_token")).not.toBeNull();
	expect(reload).not.toHaveBeenCalled();
});
