import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { authApi } from "@/lib/api/endpoints";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { MeResponse } from "@/lib/api/types";
import { desktop } from "@/desktop/api";
import { useLoadedAppState } from "@/desktop/app-state";
import { navigate } from "@/router";
import { OnboardingFrame } from "./onboarding-frame";

type Step = { kind: "password" } | { kind: "code"; challenge: string };

/**
 * Sign in to the chosen server: name or e-mail and password (with the second step for two-factor sign-in) in the app,
 * single sign-on and the demo through the server's own sign-in page in a separate window.
 */
export function SignInScreen() {
  const state = useLoadedAppState();
  const queryClient = useQueryClient();
  const host = state.server ? new URL(state.server.origin).host : "";
  const [step, setStep] = useState<Step>({ kind: "password" });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);

  const oidc = useQuery({ queryKey: ["signin", "oidc", host], queryFn: authApi.oidc, retry: false, staleTime: 60_000 });
  const demo = useQuery({ queryKey: ["signin", "demo", host], queryFn: authApi.demo, retry: false, staleTime: 60_000 });

  useEffect(() => first.current?.focus(), [step.kind]);

  const signedIn = (session: { user: MeResponse["user"] } & Partial<MeResponse>) => {
    // The main process took the session token from the response; the player opens once it says so.
    queryClient.setQueryData(queryKeys.me, session);
    navigate("/", { replace: true });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (step.kind === "password") {
        if (!username.trim() || !password) {
          setError("Enter your user name or e-mail address and your password.");
          return;
        }
        signedIn(await authApi.login({ username: username.trim(), password, remember: true }));
      } else {
        signedIn(await authApi.login2fa({ challenge: step.challenge, code: code.trim() }));
      }
    } catch (e) {
      if (isApiError(e) && e.code === "two_factor_required") {
        const challenge = (e.details as { challenge?: string } | undefined)?.challenge;
        if (challenge) {
          setStep({ kind: "code", challenge });
          setCode("");
          return;
        }
      }
      if (isApiError(e) && e.code === "challenge_expired") {
        setStep({ kind: "password" });
        setError("That sign-in took too long. Enter your password again.");
        return;
      }
      setError(errorMessage(e, "Couldn’t sign in. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const otherWay = async () => {
    setError(null);
    const result = await desktop().signInWithBrowser();
    if (result.ok) navigate("/", { replace: true });
  };

  const tryDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      signedIn(await authApi.startDemo());
    } catch (e) {
      setError(errorMessage(e, "Couldn’t start the demo."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <OnboardingFrame
      footer={
        <button type="button" className="font-semibold text-fg hover:underline" onClick={() => navigate("/servers")}>
          Use another server
        </button>
      }
    >
      <h1 className="text-[26px] font-bold leading-tight tracking-tight">{step.kind === "code" ? "Enter your code" : "Sign in"}</h1>
      <p className="mt-1.5 text-muted">
        {step.kind === "code" ? "Open your authenticator app, or use one of your recovery codes." : <>to {host}</>}
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
          {error}
        </p>
      )}

      <form className="mt-6 grid gap-4" onSubmit={submit} noValidate>
        {step.kind === "password" ? (
          <>
            <div className="grid gap-1.5">
              <label htmlFor="username" className="text-sm font-semibold">
                User name or e-mail
              </label>
              <Input ref={first} id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="password" className="text-sm font-semibold">
                Password
              </label>
              <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          </>
        ) : (
          <div className="grid gap-1.5">
            <label htmlFor="code" className="text-sm font-semibold">
              Code
            </label>
            <Input ref={first} id="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
        )}
        <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>
          {step.kind === "code" ? "Continue" : "Sign in"}
        </Button>
        {step.kind === "code" && (
          <Button variant="ghost" onClick={() => setStep({ kind: "password" })}>
            Back
          </Button>
        )}
      </form>

      {step.kind === "password" && (
        <div className="mt-6 grid gap-2.5 border-t border-line pt-6">
          {oidc.data?.enabled && (
            <Button className="w-full" onClick={() => void otherWay()}>
              Continue with {oidc.data.provider_name || "single sign-on"}
            </Button>
          )}
          {demo.data?.enabled && (
            <Button className="w-full" onClick={() => void tryDemo()} disabled={busy}>
              Try the demo
            </Button>
          )}
          <Button variant="ghost" className="w-full" onClick={() => void otherWay()}>
            Sign in another way
          </Button>
        </div>
      )}
    </OnboardingFrame>
  );
}
