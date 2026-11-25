// SPIRETECH-LOCAL (pending upstream PR): frame sign-in panel.
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "@/test-utils";
import { FRAME_REFRESH_TOKEN_KEY, FRAME_SESSION_MESSAGE } from "@/lib/auth-token";
import { FrameSignIn } from "./FrameSignIn";

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
	sessionStorage.clear();
});

function withParent(origin: string) {
	vi.spyOn(document, "referrer", "get").mockReturnValue(`${origin}/ticket`);
}

function post(data: unknown, source: unknown, origin = window.location.origin) {
	window.dispatchEvent(
		new MessageEvent("message", { data, origin, source: source as MessageEventSource }),
	);
}

describe("FrameSignIn", () => {
	it("opens the sign-in window for the parent site and adopts its session", () => {
		withParent("https://spire.halopsa.com");
		const popup = {} as Window;
		const open = vi.spyOn(window, "open").mockReturnValue(popup);
		const onSignedIn = vi.fn();
		renderWithProviders(<FrameSignIn onSignedIn={onSignedIn} />);

		fireEvent.click(screen.getByRole("button", { name: "Sign in to Bifrost" }));
		expect(open).toHaveBeenCalledWith(
			"/frame-signin?parent=https%3A%2F%2Fspire.halopsa.com",
			"bifrost-frame-signin",
			expect.stringContaining("popup"),
		);

		post({ type: FRAME_SESSION_MESSAGE, access_token: "a", refresh_token: "r" }, popup);
		expect(onSignedIn).toHaveBeenCalledTimes(1);
		expect(localStorage.getItem(FRAME_REFRESH_TOKEN_KEY)).toBe("r");
	});

	it("ignores messages from another origin or another window", () => {
		withParent("https://spire.halopsa.com");
		const popup = {} as Window;
		vi.spyOn(window, "open").mockReturnValue(popup);
		const onSignedIn = vi.fn();
		renderWithProviders(<FrameSignIn onSignedIn={onSignedIn} />);
		fireEvent.click(screen.getByRole("button", { name: "Sign in to Bifrost" }));

		const message = { type: FRAME_SESSION_MESSAGE, access_token: "a", refresh_token: "r" };
		post(message, popup, "https://evil.example");
		post(message, {} as Window);
		expect(onSignedIn).not.toHaveBeenCalled();
		expect(localStorage.getItem(FRAME_REFRESH_TOKEN_KEY)).toBeNull();
	});

	it("explains a blocked pop-up", () => {
		withParent("https://spire.halopsa.com");
		vi.spyOn(window, "open").mockReturnValue(null);
		renderWithProviders(<FrameSignIn onSignedIn={vi.fn()} />);
		fireEvent.click(screen.getByRole("button", { name: "Sign in to Bifrost" }));
		expect(screen.getByText(/pop-ups/)).toBeInTheDocument();
	});

	it("offers no sign-in when the parent site is unknown", () => {
		vi.spyOn(document, "referrer", "get").mockReturnValue("");
		renderWithProviders(<FrameSignIn onSignedIn={vi.fn()} />);
		expect(screen.queryByRole("button", { name: "Sign in to Bifrost" })).toBeNull();
	});
});
