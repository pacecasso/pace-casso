import assert from "node:assert/strict";
import { redis, redisConfigured } from "./redisRest";

const KEYS = ["PACE_KV_REST_API", "KV_REST_API", "UPSTASH_REDIS_REST"].flatMap((n) => [`${n}_URL`, `${n}_TOKEN`]);

async function main() {
  for (const k of KEYS) delete process.env[k];
  assert(!redisConfigured());
  const real = globalThis.fetch;
  let asked = "";
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    asked = `${String(url)} ${new Headers(init?.headers).get("authorization")}`;
    return Response.json({ result: 1 });
  }) as typeof fetch;
  try {
    Object.assign(process.env, { UPSTASH_REDIS_REST_URL: "https://c.test", UPSTASH_REDIS_REST_TOKEN: "c" });
    await redis(["DBSIZE"]);
    assert.equal(asked, "https://c.test Bearer c");
    Object.assign(process.env, { KV_REST_API_URL: "https://old.test/", KV_REST_API_TOKEN: "old" });
    await redis(["DBSIZE"]);
    assert.equal(asked, "https://old.test Bearer old");
    process.env.PACE_KV_REST_API_URL = "https://new.test";
    await redis(["DBSIZE"]);
    assert.equal(asked, "https://old.test Bearer old", "half a setting never mixes two databases");
    process.env.PACE_KV_REST_API_TOKEN = "new";
    await redis(["DBSIZE"]);
    assert.equal(asked, "https://new.test Bearer new", "the new account's database goes first");
  } finally {
    globalThis.fetch = real;
  }
  console.log("redis settings tests ok");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
