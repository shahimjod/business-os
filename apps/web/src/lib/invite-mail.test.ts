import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mail } from "./mailer";
import { sendInviteEmail } from "./invite-mail";

afterEach(() => vi.unstubAllEnvs());

describe("sendInviteEmail", () => {
  it("links to /invite/<token> on BETTER_AUTH_URL", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://app.example.com");
    const sent: Mail[] = [];
    await sendInviteEmail(async (m) => void sent.push(m), { to: "b@x.com", org: "Acme & Co", token: "tok_123-abc" });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("b@x.com");
    expect(sent[0]!.subject).toContain("Acme & Co");
    expect(sent[0]!.text).toContain("https://app.example.com/invite/tok_123-abc");
    expect(sent[0]!.html).toContain('href="https://app.example.com/invite/tok_123-abc"');
    expect(sent[0]!.html).toContain("Acme &#38; Co");
  });

  it("encodes the token as a single path segment", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://app.example.com/");
    const sent: Mail[] = [];
    await sendInviteEmail(async (m) => void sent.push(m), { to: "b@x.com", org: "A", token: "a/b?c" });
    expect(sent[0]!.text).toContain("https://app.example.com/invite/a%2Fb%3Fc");
  });
});
