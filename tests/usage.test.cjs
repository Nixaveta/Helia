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

test("sidebar labels and separators are valid UTF-8", () => {
  const source = readFileSync("ui/app.js", "utf8");
  assert.ok(!source.includes("\uFFFD"));
  const format = source.slice(source.indexOf("function usageText"), source.indexOf("function save"));
  const context = { checking: null, profile: { checked: Date.now(), used: 42, failed: true } };
  const label = vm.runInNewContext(format + "\nusageText(profile)", context);
  assert.match(label, /^42% used \u00b7 /);
});

const quota = vm.runInNewContext(readFileSync("ui/quota.js", "utf8") +
  "\n({ readPanel, resetText, sortProfiles })");

test("English Usage dialog separates weekly and additional usage and ignores chat", () => {
  const script = readFileSync("src/panel.js", "utf8");
  const visible = () => [1];
  const heading = { innerText: "Usage", getClientRects: visible };
  const dialog = {
    innerText: "Usage Free plan Weekly limit resets on Jan 1 8% used Additional tokens Never expires 0% used (31B tokens left)",
    getClientRects: visible,
    querySelectorAll: () => [heading],
  };
  const context = {
    location: { origin: "https://muse.ai" },
    document: { querySelectorAll: () => [dialog] },
  };
  const result = vm.runInNewContext(script, context);
  assert.deepEqual({ ...result }, { reset: "Jan 1", used: 8, tokens: "31B tokens left" });
  heading.innerText = "Chat";
  assert.equal(vm.runInNewContext(script, context), null);
  heading.innerText = "Usage";
  context.location.origin = "https://example.org";
  assert.equal(vm.runInNewContext(script, context), null);
});

test("date-only reset spans New Year and expires after the displayed day", () => {
  const profile = { name: "Legacy", color: "#aaaaaa", used: 0 };
  const now = new Date(2026, 11, 28).getTime();
  assert.equal(quota.resetText(profile, 20261228), "Reset unknown");
  assert.equal(quota.readPanel(profile, { reset: "Feb 31" }, now), false);
  assert.ok(quota.readPanel(profile, { reset: "Jan 1", tokens: "31B tokens left" }, now));
  assert.equal(profile.reset.day, 20270101);
  assert.equal(profile.tokens, "31B tokens left");
  assert.equal(quota.resetText(profile, 20270101), "Resets Jan 1");
  assert.equal(quota.resetText(profile, 20270102), "Needs refresh");
});

test("sort by usage or date with name ties and stale readings last", () => {
  const profiles = [
    { name: "D", used: 99, checked: 1, reset: { day: 20261227 } },
    { name: "B", used: 0, checked: 1, reset: { day: 20270101 } },
    { name: "A", used: 10, checked: 1, reset: { day: 20270101 } },
    { name: "C", used: 5, checked: 1, reset: { day: 20261231 } },
    { name: "E" },
  ];
  for (const [mode, expected] of Object.entries({ reset: "CABDE", least: "BCADE", most: "ACBDE", name: "ABCDE" })) {
    quota.sortProfiles(profiles, mode, 20261228);
    assert.equal(profiles.map(p => p.name).join(""), expected);
  }
});
