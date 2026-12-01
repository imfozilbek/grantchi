import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { signInitData } from "../src/telegram";

const ISSUER = "https://grantchi-test.cloudflareaccess.com";
const req = (url: string, init?: RequestInit) => new Request(url, init) as Request<unknown, IncomingRequestCfProperties>;
async function call(path: string, init: RequestInit = {}) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(req(`https://grantchi.uz${path}`, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const tma = async (id: number) => `tma ${await signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Malika" }) }, env.BOT_TOKEN!)}`;

let token: string;
let jwks: { keys: unknown[] };
beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }] };
  token = await new SignJWT({ email: "m@x" }).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(ISSUER).setAudience("test-aud").setIssuedAt().setExpirationTime("1h").sign(privateKey);
});
afterEach(() => vi.restoreAllMocks());

describe("success stories", () => {
  it("accepts one waiting story per user, shows it after approval", async () => {
    const real = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
      String(input instanceof Request ? input.url : input) === `${ISSUER}/cdn-cgi/access/certs` ? Response.json(jwks) : real(input, init),
    );
    const auth = await tma(4001);
    const send = (body: unknown) => call("/api/me/stories", { method: "POST", headers: { authorization: auth }, body: JSON.stringify(body) });
    const text = "GKS stipendiyasini yutdim. Eng muhimi — motivatsion xatni erta boshlash va tavsiyanomalarni oldindan so‘rash.";

    expect((await send({ program: "GKS", year: 2026, text: "qisqa" })).status).toBe(400);
    expect((await send({ program: "GKS", year: 1990, text })).status).toBe(400);
    expect((await send({ program: "GKS 2026", year: 2026, text })).status).toBe(200);
    expect((await send({ program: "Yana", year: 2026, text })).status).toBe(409);

    await caches.default.delete(new Request("https://grantchi.uz/__cache/stories"));
    expect(((await (await call("/api/stories")).json()) as { items: unknown[] }).items).toEqual([]);

    const admin = (path: string, init: RequestInit = {}) => call(path, { ...init, headers: { "cf-access-jwt-assertion": token } });
    const queue = (await (await admin("/api/admin/stories")).json()) as { items: { id: number; author: string }[] };
    expect(queue.items[0]?.author).toBe("Malika");
    expect(await (await admin(`/api/admin/stories/${queue.items[0]!.id}`, { method: "POST", body: JSON.stringify({ action: "approve" }) })).json()).toEqual({ id: queue.items[0]!.id, status: "approved" });

    const pub = (await (await call("/api/stories")).json()) as { items: { program: string; text: string }[] };
    expect(pub.items).toHaveLength(1);
    expect(pub.items[0]).toMatchObject({ program: "GKS 2026", text });
  });
});
