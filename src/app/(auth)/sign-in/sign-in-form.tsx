"use client";

import { type FormEvent, useState } from "react";
import { flashOnNextPage } from "@/components/flash-toast";
import { FieldError, FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { authClient } from "@/lib/auth/auth-client";
import { signInSchema } from "@/lib/auth/auth-schemas";
import { signInErrorMessage } from "@/lib/auth/messages";

type Errors = { email?: string; password?: string; form?: string };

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
    <>
      <CardHeader>
        <h1 className="text-center font-heading text-lg font-semibold">
          Connexion
        </h1>
      </CardHeader>
      <CardContent>
        {/* method="post": if the browser ever sends this form itself, the
            password must not end up in the address and in server logs. */}
        <form method="post" noValidate onSubmit={signIn} className="grid gap-4">
          <FormError message={errors.form} />
          <div className="grid gap-2">
            <Label htmlFor="email">Adresse e-mail</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              className="h-11"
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
            error={errors.password}
          />
          <Button
            type="submit"
            className="h-11 w-full"
            disabled={!hydrated || pending}
          >
            {pending ? "Connexion…" : "Se connecter"}
          </Button>
          <Hint>
            Mot de passe oublié ? Demandez un nouveau lien à un gestionnaire.
          </Hint>
        </form>
      </CardContent>
    </>
  );
}
