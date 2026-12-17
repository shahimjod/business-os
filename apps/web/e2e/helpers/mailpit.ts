const API = process.env.MAILPIT_API ?? "http://localhost:8025";

type Summary = { ID: string };
type Message = { Subject: string; HTML: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Newest message sent to `address` (polls up to 15 s). Links are the decoded hrefs from the HTML body. */
export async function latestEmailTo(address: string): Promise<{ subject: string; html: string; links: string[] }> {
  const query = encodeURIComponent(`to:"${address}"`);
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${API}/api/v1/search?query=${query}&limit=1`);
    if (!res.ok) throw new Error(`mailpit search failed: ${res.status}`);
    const { messages } = (await res.json()) as { messages: Summary[] };
    if (messages[0]) {
      const msg = (await (await fetch(`${API}/api/v1/message/${messages[0].ID}`)).json()) as Message;
      const links = [...msg.HTML.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replace(/&#38;|&amp;/g, "&"));
      return { subject: msg.Subject, html: msg.HTML, links };
    }
    await sleep(500);
  }
  throw new Error(`no email to ${address}`);
}
