import { hash, verify } from "@node-rs/argon2";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { account, appDb, session, user, verification, type Db } from "@orbit/db";
import { createOrganization, orgNameSchema } from "@orbit/module-org/service";
import { linkMail, sendMail, type SendMail } from "./mailer";

const normalizeEmail = (e: string) => e.trim().toLowerCase();

type CreateOrg = (input: { userId: string; name: string }) => Promise<unknown>;

/** Fixed public origin: links in emails must never be derived from the request's Host header. */
function baseUrl(): string {
  const url = process.env.BETTER_AUTH_URL;
  if (url) return url;
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_URL must be set in production");
  return "http://localhost:3000";
}

export function createAuth(db: Db, mail: SendMail = sendMail, createOrg: CreateOrg = createOrganization) {
  const baseURL = baseUrl();
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins: [new URL(baseURL).origin],
    // Map onto the hand-written tables in @orbit/db; Better Auth never generates or migrates them.
    database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification }, transaction: true }),
    advanced: { database: { generateId: () => uuidv7() } },
    session: {
      additionalFields: { activeTenantId: { type: "string", required: false, input: false } },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      password: { hash: (p) => hash(p), verify: ({ hash: h, password }) => verify(h, password) }, // @node-rs/argon2 defaults to argon2id
      sendResetPassword: ({ user: u, url }) =>
        mail(linkMail(u.email, "Reset your Orbit password", "Use this link to choose a new password.", url)),
    },
    emailVerification: {
      autoSignInAfterVerification: true, // the verification link lands the new user on Home, signed in
      sendVerificationEmail: ({ user: u, url }) =>
        mail(linkMail(u.email, "Verify your Orbit email", "Confirm your email address to finish signing up.", url)),
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = ctx.body as Record<string, unknown> | undefined;
        if (!body || typeof body !== "object") return;
        if (ctx.path === "/sign-up/email" && !orgNameSchema.safeParse(body.orgName).success) {
          throw new APIError("BAD_REQUEST", { message: "Organization name is required", code: "ORG_NAME_REQUIRED" });
        }
        if (typeof body.email === "string") return { context: { body: { ...body, email: normalizeEmail(body.email) } } };
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Backstop for any create path that skipped the request hook; the DB CHECK is the last line.
          before: async (u) => ({ data: { ...u, email: normalizeEmail(u.email) } }),
          // Runs after Better Auth commits the user + account, so it cannot share that transaction.
          // On failure remove the user (cascades account/session) so no org-less user remains, then fail signup.
          after: async (u, ctx) => {
            try {
              await createOrg({ userId: u.id, name: (ctx?.body as { orgName?: string } | undefined)?.orgName ?? "" });
            } catch (e) {
              try {
                await db.delete(user).where(eq(user.id, u.id));
              } catch (cleanup) {
                console.error(`signup: failed to remove user ${u.id} after organization creation failed`, cleanup);
              }
              throw e; // always the original error
            }
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export const auth = createAuth(appDb());
