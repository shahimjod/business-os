/** Fixed public origin: links in emails must never be derived from the request's Host header. */
export function baseUrl(): string {
  const url = process.env.BETTER_AUTH_URL;
  if (url) return url;
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_URL must be set in production");
  return "http://localhost:3000";
}
