const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

function calendarDay(date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

// Compare calendar days only. A weekly date near New Year may belong to either year.
function resetDay(label, observed) {
  for (let offset = -1; offset <= 8; offset++) {
    const day = new Date(observed);
    day.setDate(day.getDate() + offset);
    if (label === months[day.getMonth()] + " " + day.getDate()) return calendarDay(day);
  }
  return null;
}

function readPanel(account, panel, now) {
  if (typeof panel.reset !== "string") return false;
  const day = resetDay(panel.reset, now);
  if (!day) return false;
  account.reset = { day, label: panel.reset, observed: now };
  account.tokens = typeof panel.tokens === "string" && /^\d+(\.\d+)?[KMBT]? tokens left$/.test(panel.tokens)
    ? panel.tokens : null;
  return true;
}

function resetText(account, today) {
  if (account.used === "unlimited") return "";
  if (!account.reset) return "Reset unknown";
  return account.reset.day < today ? "Needs refresh" : "Resets " + account.reset.label;
}

function sortProfiles(accounts, mode, today) {
  function rank(account) {
    if (account.used === "unlimited") return Infinity;
    const day = account.reset?.day;
    if (mode === "reset") return day >= today ? day : Infinity;
    if (!account.checked || !Number.isFinite(account.used) || day < today) return Infinity;
    return mode === "most" ? -account.used : account.used;
  }

  accounts.sort((a, b) => {
    const difference = mode === "name" ? 0 : rank(a) - rank(b);
    return difference || a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
  });
}
