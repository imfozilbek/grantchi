// Signs Telegram Mini App initData the way Telegram does, for the local bot token.
import { createHmac } from "node:crypto";

export const BOT_TOKEN = "123456:local-fake-token";

export function initData(user = { id: 777001, first_name: "Dilnoza", language_code: "uz" }) {
  const p = new URLSearchParams({ user: JSON.stringify(user), auth_date: String(Math.floor(Date.now() / 1000)), query_id: "e2e" });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  p.set("hash", createHmac("sha256", secret).update(dcs).digest("hex"));
  return p.toString();
}
