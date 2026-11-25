// SPIRETECH-LOCAL (pending upstream PR): frame sign-in. See SPIRETECH-LOCAL.md.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { authFetch } from "@/lib/api-client";
import { FRAME_SESSION_MESSAGE } from "@/lib/auth-token";

type Status = "working" | "done" | "no-opener" | "error";

/**
 * Top-level window opened by FrameSignIn. It runs behind the normal sign-in
 * (ProtectedRoute), requests a separate session for the framed App and posts
 * it to the opener, which must be this same origin. Then it closes.
 */
export function FrameSignInPage() {
	const [searchParams] = useSearchParams();
	const parentOrigin = searchParams.get("parent") ?? "";
	const [status, setStatus] = useState<Status>(() =>
		window.opener ? "working" : "no-opener",
	);
	const [error, setError] = useState<string | null>(null);
	const started = useRef(false);

	useEffect(() => {
		if (started.current || !window.opener) return;
		started.current = true;
		void (async () => {
			try {
				const response = await authFetch("/api/auth/frame-session", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ parent_origin: parentOrigin }),
				});
				if (!response.ok) {
					const body = await response.json().catch(() => ({}));
					throw new Error(body.detail || "Sign in could not be completed");
				}
				const tokens = await response.json();
				window.opener?.postMessage(
					{
						type: FRAME_SESSION_MESSAGE,
						access_token: tokens.access_token,
						refresh_token: tokens.refresh_token,
					},
					window.location.origin,
				);
				setStatus("done");
				window.close();
			} catch (caught) {
				setError(caught instanceof Error ? caught.message : String(caught));
				setStatus("error");
			}
		})();
	}, [parentOrigin]);

	const message = {
		working: "Signing you in...",
		done: "You are signed in. You can close this window.",
		"no-opener": "You can close this window.",
		error: error ?? "Sign in could not be completed.",
	}[status];

	return (
		<div className="flex min-h-[100dvh] items-center justify-center bg-background p-4">
			<Card className="w-full max-w-sm">
				<CardContent className="px-4 py-6 text-center">
					<p className="text-sm">{message}</p>
				</CardContent>
			</Card>
		</div>
	);
}
