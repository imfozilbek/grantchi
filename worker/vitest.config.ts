import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            INGEST_SECRET: "test-secret",
            ACCESS_TEAM_DOMAIN: "grantchi-test",
            ACCESS_AUD: "test-aud",
            BOT_TOKEN: "123:test-bot-token",
            BOT_WEBHOOK_SECRET: "hook-secret",
            APP_URL: "https://grantchi.uz/app/",
            BOT_USERNAME: "grantchi_test_bot",
            CHANNEL_ID: "@grantchi_test",
          },
        },
      }),
    ],
    test: { setupFiles: ["./test/setup.ts"] },
  };
});
