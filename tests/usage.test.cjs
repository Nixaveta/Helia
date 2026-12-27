const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");

const script = readFileSync("src/usage.js", "utf8");
async function check(responses, origin = "https://muse.ai") {
  const window = {};
  const context = {
    location: { origin },
    document: { querySelectorAll: () => [], scripts: [{ src: origin + "/_next/static/chunk.js" }] },
    AbortSignal,
    window,
    setTimeout() {},
    fetch: async () => ({ ok: true, text: async () => responses.shift() || "" }),
  };
  const immediate = vm.runInNewContext(script, context);
  if (immediate !== "pending") return immediate;
  await new Promise(resolve => setImmediate(resolve));
  return window.__HELIA_RESULT__;
}

test("read Muse subscription data without a visible meter", async () => {
  const stream = '0:["$",null]\n1:{"subscription":{"usage":{"state":"ACTIVE","percentUsed":42.4}}}';
  assert.equal(await check([stream]), 42);
  assert.equal(await check(['{"usage":{"percent_used":0}}']), 0);
  assert.equal(await check(['{"usage":{"quotaStatus":"DEPLETED"}}']), 100);
  assert.equal(await check(['{"usage":{"state":"UNLIMITED"}}']), "unlimited");
});

test("retry a changed subscription action reference", async () => {
  const chunk = '(0,x.createServerReference)("' + "a".repeat(42) + '",x,y,z,"fetchSubscriptionAction")';
  assert.equal(await check(["", chunk, '1:{"usage":{"percentUsed":72}}']), 72);
});

test("missing, invalid and off-site results do not produce usage", async () => {
  assert.equal(await check(["<html>Sign in</html>"]), null);
  assert.equal(await check(['{"usage":{"percentUsed":300}}']), null);
  const payload = ["unused"];
  assert.equal(await check(payload, "https://example.org"), null);
  assert.equal(payload.length, 1);
});
