(() => {
  if (!["https://muse.ai", "https://www.muse.ai"].includes(location.origin)) return null;

  function findUsage(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 12) return null;
    const usage = node.usage;
    if (usage) {
      if (usage.state === "UNLIMITED") return "unlimited";
      const percent = usage.percentUsed ?? usage.percent_used;
      if (Number.isFinite(percent) && percent >= 0 && percent <= 100) return Math.round(percent);
      if ((usage.quotaStatus ?? usage.quota_status) === "DEPLETED") return 100;
    }
    for (const child of Object.values(node)) {
      const result = findUsage(child, depth + 1);
      if (result !== null) return result;
    }
    return null;
  }

  function parseSubscription(text) {
    for (const line of text.split("\n")) {
      const payload = line.replace(/^[\da-f]+:/i, "").trim();
      if (!payload.startsWith("{") && !payload.startsWith("[")) continue;
      try {
        const result = findUsage(JSON.parse(payload));
        if (result !== null) return result;
      } catch {
        // React streams can also include non-JSON records.
      }
    }
    return null;
  }

  function visibleMeter() {
    for (const meter of document.querySelectorAll('meter, [role="progressbar"], [role="meter"]')) {
      const label = meter.getAttribute("aria-label") || "";
      if (!/weekly (usage|allowance|tokens)/i.test(label) || !meter.getClientRects().length) continue;
      const value = meter.getAttribute("aria-valuenow") ?? meter.getAttribute("value");
      const max = Number(meter.getAttribute("aria-valuemax") ?? meter.getAttribute("max") ?? (meter.tagName === "METER" ? 1 : 100));
      if (!value?.trim() || !(max > 0)) continue;
      const percent = Math.round(Number(value) * 100 / max);
      if (percent >= 0 && percent <= 100) return /remaining|left/i.test(label) ? 100 - percent : percent;
    }
    return null;
  }

  // Muse's read-only fetchSubscriptionAction, as used by the reference client.
  // Stay inside this profile's origin. Only the usage value is returned to Helia.
  async function subscription(action, signal) {
    const response = await fetch("/", {
      method: "POST",
      mode: "same-origin",
      redirect: "error",
      headers: {
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
        "Next-Action": action,
      },
      body: JSON.stringify([{ includeAgreement: true }]),
      signal,
    });
    return response.ok ? parseSubscription(await response.text()) : null;
  }

  async function check() {
    const signal = AbortSignal.timeout(10000);
    const initial = "40e0249eeae158685b6a8d0c3b203f53dd4f2c7d63";
    const used = await subscription(initial, signal).catch(() => null);
    if (used !== null) return used;
    // A deployment can change the action reference. Use only scripts loaded by Muse.
    for (const script of document.scripts) {
      if (!script.src.startsWith(location.origin + "/_next/static/")) continue;
      const source = await fetch(script.src, { mode: "same-origin", cache: "force-cache", signal })
        .then(response => response.text()).catch(() => "");
      if (signal.aborted) break;
      const match = source.match(/createServerReference\)?\(\s*["']([a-f0-9]{32,64})["'][^;]{0,160}?["']fetchSubscriptionAction["']/i);
      if (match && match[1] !== initial) return subscription(match[1], signal);
    }
    return null;
  }

  const visible = visibleMeter();
  if (visible !== null) return visible;
  const key = "__HELIA_RESULT__";
  window[key] = "pending";
  check().catch(() => null).then(value => { window[key] = value; });
  setTimeout(() => { delete window[key]; }, 15000);
  return "pending";
})()
