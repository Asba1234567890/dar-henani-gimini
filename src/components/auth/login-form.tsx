"use client";

import { useRef, useState } from "react";
import { signInWithPopup } from "firebase/auth";
import { ExternalLink, Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldGroup } from "@/components/ui/input";
import { auth, googleAuthProvider } from "@/lib/firebase";
import { useI18n } from "@/lib/i18n/provider";

export function LoginBrandTagline() {
  const { t } = useI18n();
  return (
    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
      {t("nav.tagline")}
    </p>
  );
}

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cookiesBlocked, setCookiesBlocked] = useState(false);
  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const busy = pending || googlePending;

  async function finishRedirect(redirectTo: string) {
    try {
      const check = await fetch("/api/auth/session", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const sessionData = (await check.json().catch(() => ({}))) as {
        authenticated?: boolean;
      };
      if (!sessionData.authenticated) {
        setCookiesBlocked(true);
        setError(t("login.cookiesBlocked"));
        return false;
      }
    } catch {
      // Proceed to navigation if the verification ping itself had a transient error.
    }
    window.location.assign(redirectTo || "/dashboard");
    return true;
  }

  async function handleGoogleSignIn() {
    if (busy) return;
    setError(null);
    setCookiesBlocked(false);
    setGooglePending(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      const res = await fetch("/api/auth/firebase", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ next: nextPath }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error || t("login.googleSignInFailed"));
        setGooglePending(false);
        return;
      }

      const redirected = await finishRedirect(data.redirectTo || "/dashboard");
      if (!redirected) setGooglePending(false);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(t("login.googleSignInFailed"));
      }
      setGooglePending(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setCookiesBlocked(false);

    // Read directly from FormData / DOM refs so mobile Safari & Chrome autofill always work
    // even when autofill does not trigger React onChange events.
    const formData = new FormData(e.currentTarget);
    const identifier = String(
      formData.get("identifier") ?? identifierRef.current?.value ?? ""
    ).trim();
    const password = String(formData.get("password") ?? passwordRef.current?.value ?? "");

    if (!identifier || !password) {
      setError(t("login.invalidCredentials"));
      return;
    }

    setPending(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ identifier, password, next: nextPath }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error || t("login.invalidCredentials"));
        setPending(false);
        return;
      }

      const redirected = await finishRedirect(data.redirectTo || "/dashboard");
      if (!redirected) setPending(false);
    } catch {
      setError(t("common.somethingWentWrong"));
      setPending(false);
    }
  }

  return (
    <div className="space-y-5">
      <Button
        type="button"
        variant="primary"
        className="w-full"
        onClick={handleGoogleSignIn}
        disabled={busy}
      >
        {googlePending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <LogIn className="h-4 w-4" />
        )}
        {googlePending ? t("login.signingIn") : t("login.googleSignIn")}
      </Button>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-border" />
        <span className="mx-3 flex-shrink text-xs uppercase tracking-wider text-muted-foreground">
          {t("login.orDivider")}
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FieldGroup>
          <Label htmlFor="identifier">{t("login.identifier")}</Label>
          <Input
            ref={identifierRef}
            id="identifier"
            name="identifier"
            type="text"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            disabled={busy}
            required
          />
        </FieldGroup>
        <FieldGroup>
          <Label htmlFor="password">{t("login.password")}</Label>
          <Input
            ref={passwordRef}
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            disabled={busy}
            required
          />
        </FieldGroup>

        {error && (
          <div
            role="alert"
            className="space-y-2 rounded-[var(--radius-sm)] bg-error/10 px-3 py-2.5 text-sm text-error"
          >
            <p>{error}</p>
            {cookiesBlocked && (
              <a
                href="/login"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t("login.openInBrowser")}
              </a>
            )}
          </div>
        )}

        <Button
          type="submit"
          variant="outline"
          className="w-full border-primary/40 bg-primary/5 font-semibold text-primary hover:bg-primary/10"
          disabled={busy}
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          {pending ? t("login.signingIn") : t("login.submit")}
        </Button>
      </form>
    </div>
  );
}
