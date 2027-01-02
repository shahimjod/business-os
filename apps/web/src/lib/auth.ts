import { hash, verify } from "@node-rs/argon2";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { appDb, authSchema, user, type Db } from "@orbit/db";
import { createOrganization, isInvited, orgNameSchema } from "@orbit/module-org/service";
import { baseUrl } from "./base-url";
import { linkMail, sendMail, type SendMail } from "./mailer";
import { SHOWN_USER_HEADER } from "./shown-user";

const normalizeEmail = (e: string) => e.trim().toLowerCase();

/**
 * Client IP comes ONLY from this header, which the reverse proxy (Caddy) always overwrites with the TCP peer.
 * X-Forwarded-For is never read. The app port must never be reachable except through that proxy.
 */
export const TRUSTED_IP_HEADER = process.env.TRUSTED_IP_HEADER || "x-real-ip";

const MAX_NAME = 100;

type CreateOrg = (input: { userId: string; name: string; timeZone?: unknown }) => Promise<unknown>;

/** `rateLimit` overrides Better Auth's default (on only when NODE_ENV=production); tests force it on. */
export function createAuth(
  db: Db,
  mail: SendMail = sendMail,
  createOrg: CreateOrg = createOrganization,
  opts: { rateLimit?: boolean } = {},
) {
  const baseURL = baseUrl();
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins: [new URL(baseURL).origin],
    // Map onto the hand-written tables in @orbit/db; Better Auth never generates or migrates them.
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema, transaction: true }),
    // Counters live in Postgres so every web process shares them (no Redis).
    rateLimit: { enabled: opts.rateLimit, storage: "database" },
    advanced: {
      // The limit is also how many sessions "sign out others" ends at once; the default is 100.
      database: { generateId: () => uuidv7(), defaultFindManyLimit: 10_000 },
      ipAddress: { ipAddressHeaders: [TRUSTED_IP_HEADER] },
    },
    session: {
      additionalFields: { activeTenantId: { type: "string", required: false, input: false } },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true, // a reset by the mailbox owner ends any pre-hijack session
      password: { hash: (p) => hash(p), verify: ({ hash: h, password }) => verify(h, password) }, // @node-rs/argon2 defaults to argon2id
      sendResetPassword: ({ user: u, url }) =>
        mail(linkMail(u.email, "Reset your Orbit password", "Use this link to choose a new password.", url)),
    },
    emailVerification: {
      sendOnSignIn: true, // correct password + unverified: mail a fresh link, so an expired link is never a dead end
      sendVerificationEmail: ({ user: u, url }) =>
        mail(linkMail(u.email, "Verify your Orbit email", "Confirm your email address to finish signing up.", url)),
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const shownUser = ctx.headers?.get(SHOWN_USER_HEADER);
        if (shownUser && shownUser !== (await getSessionFromCtx(ctx))?.user.id) {
          throw new APIError("CONFLICT", { message: "Another user is signed in", code: "USER_SWITCHED" });
        }
        const body = ctx.body as Record<string, unknown> | undefined;
        if (!body || typeof body !== "object") return;
        if (ctx.path === "/sign-up/email" && body.inviteToken !== undefined) {
          const email = typeof body.email === "string" ? normalizeEmail(body.email) : "";
          if (!(await isInvited({ token: body.inviteToken, email }))) {
            throw new APIError("BAD_REQUEST", { message: "Invalid invitation", code: "INVITATION_INVALID" });
          }
        } else if (ctx.path === "/sign-up/email" && !orgNameSchema.safeParse(body.orgName).success) {
          throw new APIError("BAD_REQUEST", { message: "Organization name is required", code: "ORG_NAME_REQUIRED" });
        }
        if (ctx.path === "/update-user" && "image" in body) {
          throw new APIError("BAD_REQUEST", { message: "Pictures are not supported", code: "IMAGE_NOT_ALLOWED" });
        }
        if (ctx.path === "/update-user" && body.name !== undefined) {
          const name = typeof body.name === "string" ? body.name.trim() : "";
          if (!name || name.length > MAX_NAME) throw new APIError("BAD_REQUEST", { message: "Invalid name", code: "INVALID_NAME" });
          return { context: { body: { ...body, name } } };
        }
        if (typeof body.email === "string") return { context: { body: { ...body, email: normalizeEmail(body.email) } } };
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // A password change replaces the session; the new one stays in the organization shown.
          before: async (s, ctx) => {
            if (ctx?.path !== "/change-password") return;
            const shown = (ctx.context.session?.session as { activeTenantId?: string | null } | undefined)?.activeTenantId;
            return { data: { ...s, activeTenantId: shown ?? null } };
          },
        },
      },
      user: {
        create: {
          // Backstop for any create path that skipped the request hook; the DB CHECK is the last line.
          before: async (u) => ({ data: { ...u, email: normalizeEmail(u.email) } }),
          // Runs after Better Auth commits the user + account, so it cannot share that transaction.
          // On failure remove the user (cascades account/session) so no org-less user remains, then fail signup.
          after: async (u, ctx) => {
            const body = ctx?.body as { orgName?: string; inviteToken?: unknown; timeZone?: unknown } | undefined;
            // Invited (checked in the request hook): joins that organization after the email is verified.
            if (ctx?.path === "/sign-up/email" && body?.inviteToken !== undefined) return;
            try {
              await createOrg({ userId: u.id, name: body?.orgName ?? "", timeZone: body?.timeZone });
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
