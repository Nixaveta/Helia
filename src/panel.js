(() => {
  if (!["https://muse.ai", "https://www.muse.ai"].includes(location.origin)) return null;

  // Restrict the read to Settings. A conversation can quote the same quota labels.
  for (const dialog of document.querySelectorAll('dialog[open], [role="dialog"]')) {
    if (!dialog.getClientRects().length) continue;
    const headings = dialog.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]');
    const usage = Array.from(headings).find(el => el.innerText.trim() === "Usage");
    if (!usage || !usage.getClientRects().length) continue;

    const text = dialog.innerText.replace(/\s+/g, " ");
    const reset = text.match(/\bWeekly limit resets on ([A-Z][a-z]{2} \d{1,2})\b/);
    if (!reset) continue;
    const [weekly, extra] = text.split("Additional tokens");
    const percent = weekly.match(/\b(\d{1,3})% used\b/);
    const tokens = extra?.match(/\b\d+(?:\.\d+)?[KMBT]? tokens left\b/);
    return {
      reset: reset[1],
      used: percent ? Number(percent[1]) : null,
      tokens: tokens?.[0] ?? null,
    };
  }
  return null;
})()
