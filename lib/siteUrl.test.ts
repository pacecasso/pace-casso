import assert from "node:assert";
import { siteUrlFrom } from "./siteUrl";

const live = "https://www.pacecasso.com";
assert.equal(siteUrlFrom(undefined, true), live);
assert.equal(siteUrlFrom("https://pace-casso-abc123.vercel.app", true), live, "a private Vercel address is never shared");
assert.equal(siteUrlFrom("http://localhost:3000", true), live, "nor a developer's own computer");
assert.equal(siteUrlFrom("https://www.pacecasso.com/", true), live);
assert.equal(siteUrlFrom(undefined, false), "http://localhost:3000");
console.log("siteUrl tests ok");
