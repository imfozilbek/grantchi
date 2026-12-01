import type { FetchLike } from "./http.js";

export type LinkStatus = "ok" | "broken" | "unknown";

/**
 * What an HTTP answer says about an official page. Only a page that is clearly gone
 * (404, 410) or a dead host counts as broken; sites that block bots (401, 403, 429)
 * or fail on their side (5xx) are "unknown", so a moderator is not sent chasing them.
 */
export function classify(status: number | "network"): LinkStatus {
  if (status === "network") return "broken";
  if (status < 400) return "ok";
  if (status === 404 || status === 410) return "broken";
  return "unknown";
}

export async function checkLink(url: string | null, fetchImpl: FetchLike = fetch): Promise<LinkStatus> {
  if (!url) return "unknown";
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      redirect: "follow",
      headers: { "user-agent": "GrantchiBot/0.1 (+https://grantchi.uz)" },
      signal: AbortSignal.timeout(20_000),
    });
    await res.body?.cancel();
    return classify(res.status);
  } catch (e) {
    // A timeout is not proof the page is gone.
    return (e as Error).name === "TimeoutError" ? "unknown" : classify("network");
  }
}

interface Approved {
  id: number;
  officialUrl: string | null;
}

/** Walks every approved card, checks its link and reports results to the Worker in batches of 40. */
export async function checkAllLinks(opts: { apiUrl: string; secret: string; fetchImpl?: FetchLike; log?: (s: string) => void }) {
  const f = opts.fetchImpl ?? fetch;
  const base = opts.apiUrl.replace(/\/$/, "");
  const headers = { authorization: `Bearer ${opts.secret}`, "content-type": "application/json" };
  const counts: Record<LinkStatus, number> = { ok: 0, broken: 0, unknown: 0 };
  let pending: { id: number; status: LinkStatus }[] = [];

  const flush = async () => {
    if (!pending.length) return;
    const res = await f(`${base}/api/internal/link-checks`, { method: "POST", headers, body: JSON.stringify({ results: pending }) });
    if (!res.ok) throw new Error(`link-checks failed: HTTP ${res.status}`);
    pending = [];
  };

  let after = 0;
  for (;;) {
    const res = await f(`${base}/api/internal/approved?after=${after}&limit=100`, { headers });
    if (!res.ok) throw new Error(`approved list failed: HTTP ${res.status}`);
    const page = (await res.json()) as { items: Approved[]; next: number | null };
    for (const item of page.items) {
      const status = await checkLink(item.officialUrl, f);
      counts[status]++;
      if (status === "broken") opts.log?.(`broken: #${item.id} ${item.officialUrl}`);
      pending.push({ id: item.id, status });
      if (pending.length >= 40) await flush();
    }
    if (page.next === null) break;
    after = page.next;
  }
  await flush();
  return counts;
}
