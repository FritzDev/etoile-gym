// Shared by the forms in the browser, Server Actions and scripts run with Node:
// no server-only code here. Messages are shown to users, so they are in French.
import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

const tooLong = `Le mot de passe doit contenir au plus ${PASSWORD_MAX_LENGTH} caractères.`;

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

// A new password. It is not trimmed: spaces are part of it.
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, {
    error: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`,
  })
  .max(PASSWORD_MAX_LENGTH, { error: tooLong });

export const signInSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, { error: "Saisissez votre mot de passe." })
    .max(PASSWORD_MAX_LENGTH, { error: tooLong }),
});

// 32 random bytes in base64url.
export const activationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const activationSchema = z.object({
  token: activationTokenSchema,
  password: newPasswordSchema,
});
