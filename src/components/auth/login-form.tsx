"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { signInWithPopup } from "firebase/auth";
import { Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldGroup } from "@/components/ui/input";
import { login } from "@/app/(auth)/login/actions";
import { auth, googleAuthProvider } from "@/lib/firebase";
import { useI18n } from "@/lib/i18n/provider";

export function LoginBrandTagline() {
  const { t } = useI18n();
  return <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("nav.tagline")}</p>;
}

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [googlePending, setGooglePending] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const busy = pending || googlePending;

  async function handleGoogleSignIn() {
    if (busy) return;
    setError(null);
    setGooglePending(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      const res = await fetch("/api/auth/firebase", {
        method: "POST",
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

      router.replace(data.redirectTo || "/dashboard");
      router.refresh();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(t("login.googleSignInFailed"));
      }
      setGooglePending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await login({ identifier, password, next: nextPath });
        if (result && !result.ok) {
          setError(result.error);
        }
      } catch (err) {
        const digest = (err as { digest?: string })?.digest;
        if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) throw err;
        setError(t("common.somethingWentWrong"));
      }
    });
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
        {googlePending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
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
            id="identifier"
            name="identifier"
            autoComplete="username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            disabled={busy}
            required
          />
        </FieldGroup>
        <FieldGroup>
          <Label htmlFor="password">{t("login.password")}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            required
          />
        </FieldGroup>

        {error && (
          <p role="alert" className="rounded-[var(--radius-sm)] bg-error/10 px-3 py-2 text-sm text-error">
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="secondary"
          className="w-full"
          disabled={busy || !identifier || !password}
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          {pending ? t("login.signingIn") : t("login.submit")}
        </Button>
      </form>
    </div>
  );
}
