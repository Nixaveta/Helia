(() => {
  if (!["https://muse.ai", "https://www.muse.ai"].includes(location.origin)) return null;
  // Only read explicit usage indicators. Never infer usage from chat text.
  for (const meter of document.querySelectorAll('meter, [role="progressbar"], [role="meter"]')) {
    const label = meter.getAttribute("aria-label") || "";
    if (!/weekly (usage|allowance|tokens)/i.test(label) || !meter.getClientRects().length) continue;
    const value = meter.getAttribute("aria-valuenow") ?? meter.getAttribute("value");
    const max = Number(meter.getAttribute("aria-valuemax") ?? meter.getAttribute("max") ?? (meter.tagName === "METER" ? 1 : 100));
    if (!value?.trim() || !(max > 0)) continue;
    const percent = Math.round(Number(value) * 100 / max);
    if (percent >= 0 && percent <= 100) {
      return /remaining|left/i.test(label) ? 100 - percent : percent;
    }
  }
  return null;
})()
