"use client";

import { type FormEvent, useState } from "react";
import { flashOnNextPage } from "@/components/flash-toast";
import { FieldError, FormError } from "@/components/form-message";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { authClient } from "@/lib/auth/auth-client";
import { signInSchema } from "@/lib/auth/auth-schemas";
import { signInErrorMessage } from "@/lib/auth/messages";
import { statusToneClasses } from "@/lib/core/status-tones";
import { authFieldClassName } from "../auth-field";

type Errors = { email?: string; password?: string; form?: string };

const errorClassName = `${statusToneClasses.danger} rounded-xl`;

export function SignInForm() {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  function fail(message: string) {
    setPending(false);
    setErrors({ form: message });
    toast.add({ title: message, type: "error" });
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Kept now: React clears currentTarget once this handler waits.
    const form = event.currentTarget;
    const parsed = signInSchema.safeParse(
      Object.fromEntries(new FormData(form)),
    );
    if (!parsed.success) {
      const found: Errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] === "email" ? "email" : "password";
        found[field] ??= issue.message;
      }
      setErrors(found);
      toast.add({
        title: parsed.error.issues[0]?.message ?? signInErrorMessage(undefined),
        type: "error",
      });
      return;
    }

    setPending(true);
    setErrors({});
    try {
      // Sent to Better Auth's endpoint, not to a Server Action: its rate limit
      // only counts HTTP requests.
      const { error } = await authClient.signIn.email(parsed.data);
      if (error) {
        fail(signInErrorMessage(error.status));
        return;
      }
    } catch {
      fail(signInErrorMessage(undefined));
      return;
    }
    // The browser may bring this page back when Back is pressed: leave nothing
    // typed in it for the next person holding the phone.
    form.reset();
    flashOnNextPage("signed-in");
    window.location.assign("/portal");
  }

  return (
    <div className="grid gap-5">
      <h1 className="font-heading text-[22px] font-bold text-primary lg:text-[28px]">
        Connexion
      </h1>
      {/* method="post": if the browser ever sends this form itself, the
          password must not end up in the address and in server logs. */}
      <form method="post" noValidate onSubmit={signIn} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="email">Adresse e-mail</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            placeholder="prenom@example.com"
            className={authFieldClassName}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "email-error" : undefined}
          />
          <FieldError id="email-error" message={errors.email} />
        </div>
        <PasswordField
          id="password"
          name="password"
          label="Mot de passe"
          autoComplete="current-password"
          className={authFieldClassName}
          error={errors.password}
        />
        <FormError message={errors.form} className={errorClassName} />
        <Button
          type="submit"
          className="mt-1 h-[54px] w-full rounded-xl text-base font-semibold"
          disabled={!hydrated || pending}
        >
          {pending ? "Connexion…" : "Se connecter"}
        </Button>
        <p className="text-center text-[13px] leading-relaxed text-muted-foreground lg:text-left">
          Mot de passe oublié ? Demandez un nouveau lien à un gestionnaire du
          club.
          <span className="hidden lg:inline">
            {" "}
            Il n’y a pas d’inscription libre : seul un gestionnaire crée les
            comptes.
          </span>
        </p>
      </form>
    </div>
  );
}
