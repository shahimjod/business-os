// Safety guard for every QA run: where it may point and which accounts it may use.
// Plain TypeScript with erasable syntax only, so Node runs it directly (`node qa/scripts/x.ts`).

export type Env = Record<string, string | undefined>;
export type Role = "owner" | "admin" | "member" | "viewer";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
// The first DNS label must name a test environment, e.g. staging.example.com (not app.staging.example.com).
const TEST_LABEL = /^(staging|stage|dev|test|qa|preview|sandbox)(-[a-z0-9]+)?$/;

/** Throws unless `baseUrl` is a local dev host, or an allow-listed host whose first label marks a test environment. */
export function assertSafeTarget(baseUrl: string, env: Env): URL {
  if (env.NODE_ENV === "production") throw new Error("QA refused: NODE_ENV=production");
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("QA refused: cannot parse base URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`QA refused: protocol ${url.protocol}`);
  const host = url.hostname.toLowerCase();
  if (LOCAL_HOSTS.includes(host) || host.endsWith(".localhost")) return url;

  const allowed = (env.QA_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(host)) throw new Error(`QA refused: host "${host}" is not allowed (local only, or list it in QA_ALLOWED_HOSTS)`);
  if (!TEST_LABEL.test(host.split(".")[0])) throw new Error(`QA refused: host "${host}" is not named as a test environment`);
  return url;
}

export function qaBaseUrl(env: Env): string {
  return env.QA_BASE_URL || `http://localhost:${env.QA_PORT || "3100"}`;
}

/** Test accounts. The password only ever comes from env; it is never written to files or logs. */
export function qaAccounts(env: Env): { password: string; emails: Record<Role, string> } {
  const password = env.QA_PASSWORD || env.DEMO_PASSWORD;
  if (!password) throw new Error("QA needs QA_PASSWORD or DEMO_PASSWORD in the environment");
  const pick = (role: Role) => env[`QA_EMAIL_${role.toUpperCase()}`] || `demo-${role}@orbit.local`;
  return { password, emails: { owner: pick("owner"), admin: pick("admin"), member: pick("member"), viewer: pick("viewer") } };
}
