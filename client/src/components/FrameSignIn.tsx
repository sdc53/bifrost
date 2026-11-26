// frame sign-in.
import { useEffect, useRef, useState } from "react";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { refreshAccessToken } from "@/lib/api-client";
import {
	FRAME_SESSION_MESSAGE,
	getFrameParentOrigin,
	setFrameSession,
} from "@/lib/auth-token";

const POPUP_FEATURES = "popup,width=520,height=680";

interface FrameSessionMessage {
	type: typeof FRAME_SESSION_MESSAGE;
	access_token: string;
	refresh_token: string;
}

function isFrameSessionMessage(data: unknown): data is FrameSessionMessage {
	if (!data || typeof data !== "object") return false;
	const candidate = data as Record<string, unknown>;
	return (
		candidate.type === FRAME_SESSION_MESSAGE &&
		typeof candidate.access_token === "string" &&
		typeof candidate.refresh_token === "string"
	);
}

/**
 * Shown in place of a protected page when Bifrost runs inside another site's
 * iframe without a session. Sign-in happens in a top-level Bifrost window
 * (SSO providers refuse to render in frames); that window hands this frame a
 * separate session family over an origin-checked postMessage.
 */
/**
 * Adopt the session the sign-in window produced.
 *
 * A same-site parent (e.g. a PSA on psa.example.com framing
 * bifrost.example.com) sends this frame Bifrost's normal cookies and shares its
 * storage with every other Bifrost tab, so the normal session the window just
 * signed in to already works here: use it, and never write a second session
 * into storage those tabs share. Only a parent whose frame does not get the
 * normal session (cross-site, partitioned) keeps the frame session.
 */
async function adoptSession(message: FrameSessionMessage, onSignedIn: () => void) {
	if (!(await refreshAccessToken())) {
		setFrameSession(message.access_token, message.refresh_token);
	}
	onSignedIn();
}

export function FrameSignIn({
	onSignedIn = () => window.location.reload(),
}: {
	onSignedIn?: () => void;
}) {
	const popupRef = useRef<Window | null>(null);
	const [waiting, setWaiting] = useState(false);
	const [blocked, setBlocked] = useState(false);
	const parentOrigin = getFrameParentOrigin();

	useEffect(() => {
		const handleMessage = (event: MessageEvent) => {
			if (event.origin !== window.location.origin) return;
			if (!popupRef.current || event.source !== popupRef.current) return;
			if (!isFrameSessionMessage(event.data)) return;
			popupRef.current = null;
			void adoptSession(event.data, onSignedIn);
		};
		window.addEventListener("message", handleMessage);
		return () => window.removeEventListener("message", handleMessage);
	}, [onSignedIn]);

	const openSignIn = () => {
		if (!parentOrigin) return;
		const url = `/frame-signin?parent=${encodeURIComponent(parentOrigin)}`;
		const popup = window.open(url, "bifrost-frame-signin", POPUP_FEATURES);
		popupRef.current = popup;
		setBlocked(popup === null);
		setWaiting(popup !== null);
	};

	return (
		<div className="flex min-w-0 justify-center p-4 sm:py-12">
			<Card className="w-full max-w-md">
				<CardContent className="flex flex-col items-center gap-4 px-4 py-6 text-center sm:px-6">
					<LogIn className="h-10 w-10 text-muted-foreground" />
					<h1 className="text-xl font-semibold">Sign in to Bifrost</h1>
					<p className="text-sm text-muted-foreground">
						{parentOrigin
							? "Sign in opens in a small Bifrost window. If you are already signed in, it closes by itself."
							: "This page cannot tell which site is showing it, so it cannot sign you in here. Open it in its own tab instead."}
					</p>
					{parentOrigin && (
						<Button className="h-11 w-full" onClick={openSignIn}>
							{waiting ? "Waiting for sign in..." : "Sign in to Bifrost"}
						</Button>
					)}
					{blocked && (
						<p className="text-sm text-destructive">
							The sign-in window was blocked. Allow pop-ups for this site and try again.
						</p>
					)}
				</CardContent>
			</Card>
		</div>
	);
}
