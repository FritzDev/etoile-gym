// Shared by the forms in the browser, Server Actions and scripts run with Node:
// no server-only code here. Messages are shown to users, so they are in French.
import { z } from "zod";
import {
  passwordCommonMessage,
  passwordPersonalMessage,
  passwordRepeatedMessage,
  passwordSequentialMessage,
  passwordTooLongMessage,
  passwordTooShortMessage,
} from "./messages.ts";
import {
  containsAccountInfo,
  hasRepeatedPattern,
  hasSequentialPattern,
  isCommonPassword,
  PASSWORD_MAX_LENGTH,
  type PasswordAccount,
} from "./password-strength.ts";

export { PASSWORD_MAX_LENGTH };
export const PASSWORD_MIN_LENGTH = 12;

// ASCII only, so lowercasing here and in the database give the same result.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email({ error: "Saisissez une adresse e-mail valide." })
      .max(254, { error: "L’adresse e-mail est trop longue." }),
  );

export const nameSchema = z
  .string()
  .trim()
  .min(1, { error: "Saisissez un nom." })
  .max(100, { error: "Le nom doit contenir au plus 100 caractères." });

function newPasswordProblem(password: string, account?: PasswordAccount) {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return passwordTooShortMessage;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return passwordTooLongMessage;
  }
  if (isCommonPassword(password)) {
    return passwordCommonMessage;
  }
  if (hasRepeatedPattern(password)) {
    return passwordRepeatedMessage;
  }
  if (hasSequentialPattern(password)) {
    return passwordSequentialMessage;
  }
  if (account && containsAccountInfo(password, account)) {
    return passwordPersonalMessage;
  }
  return null;
}

// A new password. It is not trimmed: spaces are part of it. The same rules
// serve the form and the Server Action; the account's name and email are only
// known on the server, once the token has been read.
export function newPasswordSchemaFor(account?: PasswordAccount) {
  return z.string().superRefine((password, ctx) => {
    const message = newPasswordProblem(password, account);
    if (message) {
      ctx.addIssue({ code: "custom", message });
    }
  });
}

export const newPasswordSchema = newPasswordSchemaFor();

export const signInSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, { error: "Saisissez votre mot de passe." })
    .max(PASSWORD_MAX_LENGTH, { error: passwordTooLongMessage }),
});

// 32 random bytes in base64url.
export const activationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const activationSchema = z.object({
  token: activationTokenSchema,
  password: newPasswordSchema,
});

export function activationSchemaFor(account: PasswordAccount) {
  return z.object({
    token: activationTokenSchema,
    password: newPasswordSchemaFor(account),
  });
}
