// Better Auth's configuration (docs/DECISIONS.md, 023). Server only.
import { APIError, BASE_ERROR_CODES, betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/auth/auth-schemas";
import { signInStillAllowed } from "@/lib/auth/auth-sign-in-check";
import { db } from "@/lib/core/db";
import { parseEnv } from "@/lib/core/env";
import { safeLogLine } from "@/lib/core/log";

const DAY_IN_SECONDS = 24 * 60 * 60;
export const SESSION_DAYS = 60;
export const SIGN_IN_LIMIT = { window: 60, max: 10 };

const env = parseEnv(process.env);

export const auth = betterAuth({
  // Origins are checked against it, and https:// makes cookies Secure.
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql" }),
  telemetry: { enabled: false },

  emailAndPassword: {
    enabled: true,
    // Only admins create accounts.
    disableSignUp: true,
    minPasswordLength: PASSWORD_MIN_LENGTH,
    maxPasswordLength: PASSWORD_MAX_LENGTH,
  },

  user: {
    additionalFields: {
      // input: false, so no request to the library can set them.
      role: {
        type: ["ADMIN", "COACH"],
        required: false,
        defaultValue: "COACH",
        input: false,
      },
      deactivatedAt: { type: "date", required: false, input: false },
    },
  },

  session: {
    // Counted from sign-in. No renewal: rendering a page cannot renew the
    // cookie, so the database and the phone would disagree.
    expiresIn: SESSION_DAYS * DAY_IN_SECONDS,
    disableSessionRefresh: true,
    // Every check reads the database, so ending a session works at once.
    cookieCache: { enabled: false },
  },

  rateLimit: {
    // Off in development by default.
    enabled: true,
    // In the database: serverless instances share no memory.
    storage: "database",
    // Per client address. Coaches may share the gym's Wi-Fi, so the library's
    // default of 3 in 10 seconds is too low.
    customRules: { "/sign-in/email": SIGN_IN_LIMIT },
  },

  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { deactivatedAt: true },
          });
          if (!user || user.deactivatedAt) {
            return false;
          }
          // Not kept: the app has no use for them.
          return { data: { ipAddress: null, userAgent: null } };
        },
        // The library does not read the account again between checking the
        // password and saving the session, so a reset or a deactivation could
        // land in between (docs/DECISIONS.md, 027). The cookie is only sent if
        // this returns: any failure here opens no session.
        after: async (session, context) => {
          let allowed = false;
          try {
            allowed =
              context !== null &&
              (await signInStillAllowed(db, {
                userId: session.userId,
                body: context.body,
                verifyPassword: context.context.password.verify,
              }));
          } finally {
            if (!allowed) {
              await db.session.deleteMany({ where: { id: session.id } });
            }
          }
          if (!allowed) {
            // The same answer as a wrong password.
            throw APIError.from(
              "UNAUTHORIZED",
              BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD,
            );
          }
        },
      },
    },
  },

  advanced: {
    // Always check where a request comes from. Unless this is set, the library
    // skips the check when NODE_ENV is "test" or any TEST variable is set.
    disableOriginCheck: false,
  },

  // Unexpected errors are thrown to the caller, which logs their kind only. By
  // default, the library's router prints the whole error object.
  onAPIError: { throw: true },
  logger: {
    level: "warn",
    // The other arguments can be error objects that hold query values.
    log: (level, message) => {
      const write = level === "error" ? console.error : console.warn;
      write(`[auth] ${safeLogLine(message)}`);
    },
  },
});

// The same hashing as the one Better Auth checks passwords with.
export async function hashPassword(password: string) {
  const context = await auth.$context;
  return context.password.hash(password);
}
