import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { signInitData } from "../src/telegram";

const req = (url: string, init?: RequestInit) => new Request(url, init) as Request<unknown, IncomingRequestCfProperties>;
async function call(path: string, init: RequestInit = {}, e: typeof env = env) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(req(`https://grantchi.uz${path}`, init), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const withPrice = { ...env, PREMIUM_STARS: "100" };
const auth = async (id: number) =>
  `tma ${await signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "P" }) }, env.BOT_TOKEN!)}`;
const hook = (update: unknown, e: typeof env = withPrice) =>
  call("/api/bot/webhook", { method: "POST", headers: { "x-telegram-bot-api-secret-token": "hook-secret" }, body: JSON.stringify(update) }, e);

const calls: { method: string; body: Record<string, unknown> }[] = [];
function mockTelegram() {
  calls.length = 0;
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith("https://api.telegram.org/")) {
      const method = url.split("/").pop()!;
      calls.push({ method, body: JSON.parse(String(init?.body)) });
      return Response.json({ ok: true, result: method === "createInvoiceLink" ? "https://t.me/$invoice123" : {} });
    }
    return real(input, init);
  });
}
afterEach(() => vi.restoreAllMocks());

describe("Premium with Telegram Stars", () => {
  it("is off until a price is set", async () => {
    const a = await auth(3001);
    expect((await call("/api/me/premium/invoice", { method: "POST", headers: { authorization: a } })).status).toBe(503);
    const me = (await (await call("/api/me", { headers: { authorization: a } })).json()) as { premiumStars: number | null };
    expect(me.premiumStars).toBeNull();
  });

  it("creates a 30-day Stars subscription invoice", async () => {
    mockTelegram();
    const a = await auth(3002);
    const res = await call("/api/me/premium/invoice", { method: "POST", headers: { authorization: a } }, withPrice);
    expect(await res.json()).toEqual({ link: "https://t.me/$invoice123", stars: 100 });
    expect(calls[0]?.body).toMatchObject({ currency: "XTR", prices: [{ amount: 100 }], subscription_period: 2592000 });
  });

  it("accepts only the right pre-checkout and activates Premium on payment", async () => {
    mockTelegram();
    await hook({ pre_checkout_query: { id: "q1", from: { id: 3003 }, currency: "XTR", total_amount: 100, invoice_payload: "premium-30d" } });
    await hook({ pre_checkout_query: { id: "q2", from: { id: 3003 }, currency: "XTR", total_amount: 1, invoice_payload: "premium-30d" } });
    expect(calls.filter((c) => c.method === "answerPreCheckoutQuery").map((c) => c.body.ok)).toEqual([true, false]);

    const a = await auth(3003);
    await call("/api/me", { headers: { authorization: a } });
    const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
    await hook({
      message: {
        chat: { id: 3003, type: "private" },
        from: { id: 3003 },
        successful_payment: { currency: "XTR", total_amount: 100, invoice_payload: "premium-30d", subscription_expiration_date: exp, telegram_payment_charge_id: "c1" },
      },
    });
    const me = (await (await call("/api/me", { headers: { authorization: a } })).json()) as { user: { premium: boolean; premiumUntil: string } };
    expect(me.user.premium).toBe(true);
    expect(me.user.premiumUntil).toBe(new Date(exp * 1000).toISOString());
    expect(String(calls.at(-1)?.body.text)).toContain("Premium faollashdi");
  });
});
