const { invoke } = window.__TAURI__.core;
const $ = (selector) => document.querySelector(selector);
const form = $("form");
const panel = $("#panel");
const search = $("#search");
const accounts = JSON.parse(localStorage.getItem("profiles") || "[]");
const accountLimit = 20;
const sort = $("#sort");
sort.value = localStorage.getItem("sort") || "name";
if (!sort.value) sort.value = "name";
sort.onchange = () => {
  localStorage.setItem("sort", sort.value);
  render();
};

let panelTimer;
let today = calendarDay(new Date());

function atCapacity() {
  return accounts.length >= accountLimit;
}

let active;
let editing;
let switching = false;
let checkTimer;
let generation = 0;
let checking;
let lastAccount = accounts.find(account => account.id === localStorage.getItem("lastAccount")) ?? accounts[0];

function usageText(account) {
  if (checking === account) return "Checking usage\u2026";
  if (!account.checked) return account.failed ? "Usage unavailable" : "";
  const amount = account.used === "unlimited" ? "Unlimited" : account.used + "% used";
  return account.failed ? amount + " · Last known" : amount;
}

function quotaDetails(account) {
  if (!account) return "";
  const lines = [usageText(account), resetText(account, today)];
  if (account.checked) lines.push("Last checked · " + new Date(account.checked).toLocaleString("en"));
  if (account.tokens) lines.push("Additional tokens · " + account.tokens);
  if (account.reset) lines.push("Usage panel · " + new Date(account.reset.observed).toLocaleString("en"));
  return lines.filter(Boolean).join("\n");
}

function save() {
  localStorage.setItem("profiles", JSON.stringify(accounts));
  render();
}

function render() {
  const compact = document.body.classList.contains("compact");
  $("#quota").textContent = quotaDetails(editing);
  const query = search.value.trim().toLowerCase();
  const list = $("#list");
  list.replaceChildren();
  const matches = accounts.filter((account) => account.name.toLowerCase().includes(query));
  sortProfiles(matches, sort.value, today);
  for (const pinned of [true, false]) {
    const group = matches.filter((account) => account.pinned === pinned);
    if (!group.length) continue;
    const title = document.createElement("h3");
    title.textContent = pinned ? "Pinned" : "Accounts";
    list.append(title);
    for (const account of group) {
      const row = $("#row").content.firstElementChild.cloneNode(true);
      row.classList.toggle("active", account === active);
      const reset = row.querySelector(".reset");
      reset.textContent = resetText(account, today);
      if (reset.textContent === "Reset unknown" || reset.textContent === "Needs refresh") {
        reset.title = "Open Muse Settings → Usage to refresh";
      }
      row.querySelector("strong").textContent = account.name;
      const usage = row.querySelector("small");
      usage.textContent = usageText(account);
      usage.hidden = compact || !usage.textContent;
      const select = row.querySelector(".select");
      select.title = compact ? account.name : [account.name, quotaDetails(account)].filter(Boolean).join(" \u2014 ");
      select.setAttribute("aria-label", select.title);
      if (account === active) select.setAttribute("aria-current", "true");
      select.disabled = switching;
      select.onclick = () => openProfile(account);
      const pin = row.querySelector(".pin");
      pin.title = account.pinned ? "Unpin" : "Pin";
      pin.setAttribute("aria-label", pin.title);
      pin.setAttribute("aria-pressed", account.pinned);
      pin.onclick = () => {
        account.pinned = !account.pinned;
        save();
      };
      row.querySelector(".edit").onclick = () => edit(account);
      list.append(row);
    }
  }
  if (accounts.length && !matches.length) {
    const empty = document.createElement("p");
    empty.textContent = "No matching accounts";
    list.append(empty);
  }
  document.title = active ? active.name + " \u2014 Helia" : "Helia";
  $("article").hidden = !!active || switching || !form.hidden;
  $("h1").textContent = lastAccount ? "Welcome back." : "Welcome to Helia.";
  $("#hint").textContent = lastAccount
    ? "Pick up where you left off or choose another Muse account from the sidebar."
    : "Keep your Muse accounts in one place, each with its own sign-in.";
  $("#start span").textContent = lastAccount ? "Open " + lastAccount.name : "Add your first account";
  const full = atCapacity();
  $("#count").textContent = accounts.length + " / " + accountLimit;
  $("#add").disabled = full || switching;
  const label = full ? "Account limit reached" : "Add account";
  $("#add span").textContent = label;
  $("#add").title = label;
  $("#add").setAttribute("aria-label", label);
  $("#add svg").toggleAttribute("hidden", full);
}

function setCompact(compact) {
  document.body.classList.toggle("compact", compact);
  localStorage.setItem("compact", String(compact));
  const label = compact ? "Expand sidebar" : "Collapse sidebar";
  $("#collapse").title = label;
  $("#collapse").setAttribute("aria-label", label);
  if (compact) search.value = "";
  render();
}

function edit(account) {
  if (!account && atCapacity()) return;
  setCompact(false);
  editing = account;
  $("form h2").textContent = account ? "Edit account" : "Add account";
  $("#name").value = account?.name ?? "";
  $("form .primary").textContent = account ? "Save changes" : "Add and open Muse";
  $("#quota").textContent = quotaDetails(account);
  form.hidden = false;
  $("article").hidden = true;
  $("#name").focus();
}

function closeEditor() {
  form.hidden = true;
  $("article").hidden = !!active || switching;
}

form.onsubmit = (event) => {
  event.preventDefault();
  const name = $("#name").value.trim();
  if (!name || switching || (!editing && atCapacity())) return;
  const account = editing ?? { id: crypto.randomUUID(), pinned: false };
  account.name = name;
  if (!editing) accounts.push(account);
  if (!lastAccount) lastAccount = account;
  search.value = "";
  save();
  closeEditor();
  if (!editing) openProfile(account);
};

async function checkUsage(profile, version, retry = true) {
  if (version !== generation) return;
  checking = profile;
  render();
  const previousCheck = profile.checked;
  let used = null;
  try {
    used = await invoke("usage", { id: profile.id, panelOnly: false });
  } catch {
    // A navigation during sign-in can interrupt the first read.
  }
  if (version !== generation) return;
  checking = null;
  if (profile.checked !== previousCheck) {
    render();
    return;
  }
  profile.failed = used === null;
  if (used === null) {
    if (retry) checkTimer = setTimeout(() => checkUsage(profile, version, false), 20000);
  } else {
    profile.used = used;
    profile.checked = Date.now();
  }
  save();
}

async function watchPanel(profile, version, previous = null) {
  if (version !== generation) return;
  const data = await invoke("usage", { id: profile.id, panelOnly: true }).catch(() => null);
  if (version !== generation) return;
  const now = Date.now();
  const changed = data && (data.reset !== previous?.reset || data.used !== previous?.used ||
    data.tokens !== previous?.tokens);
  if (changed && readPanel(profile, data, now)) {
    if (Number.isInteger(data.used) && data.used >= 0 && data.used <= 100) {
      profile.used = data.used;
      profile.checked = now;
      profile.failed = false;
      clearTimeout(checkTimer);
    }
    save();
  }
  panelTimer = setTimeout(() => watchPanel(profile, version, data), 2000);
}

function showError(message) {
  setCompact(false);
  $("#error").textContent = message;
  $("#error").hidden = false;
}

async function openProfile(account) {
  if (switching || account === active) return;
  clearTimeout(checkTimer);
  clearTimeout(panelTimer);
  const version = ++generation;
  checking = null;
  switching = true;
  active = null;
  $("#error").hidden = true;
  render();
  const { left, top } = panel.getBoundingClientRect();
  try {
    await invoke("open_profile", { id: account.id, left, top });
    active = account;
    resize();
    lastAccount = account;
    localStorage.setItem("lastAccount", account.id);
    watchPanel(account, version);
    checkTimer = setTimeout(() => checkUsage(account, version), 5000);
  } catch {
    showError("Muse could not open. Select the account to retry.");
  } finally {
    switching = false;
    render();
  }
}

function resize() {
  if (!active) return;
  const { left, top, width, height } = panel.getBoundingClientRect();
  invoke("resize_muse", { left, top, width, height }).catch(() => showError("Could not resize Muse."));
}

new ResizeObserver(resize).observe(panel);
$("#start").onclick = () => lastAccount ? openProfile(lastAccount) : edit();
$("#add").onclick = () => edit();
$("#cancel").onclick = closeEditor;
$("#collapse").onclick = () => setCompact(!document.body.classList.contains("compact"));
setCompact(accounts.length > 0 && localStorage.getItem("compact") === "true");
search.oninput = render;

const about = $("dialog");
const check = $("#check");
$("#about").onclick = () => about.showModal();
$("#back").onclick = () => about.close();
invoke("app_version").then(version => {
  $("#version").textContent = "Version " + version + " · Windows x64";
});

async function checkUpdates() {
  if (check.disabled) return;
  check.disabled = true;
  $("#status").textContent = "Checking for updates…";
  $("#about").classList.remove("failed");
  $("#about").title = "About Helia";
  try {
    const version = await invoke("check_updates");
    if (version) {
      $("#status").textContent = "Version " + version + " is ready. Close and reopen Helia to use it.";
      $("#update").textContent = "Restart for " + version;
      check.hidden = true;
    } else {
      $("#status").textContent = "Helia is up to date.";
    }
  } catch (error) {
    $("#status").textContent = String(error);
    $("#about").classList.add("failed");
    $("#about").title = "About Helia · Update check failed";
  } finally {
    $("#checked").textContent = "Last checked · " + new Date().toLocaleString("en", {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    });
    check.disabled = false;
  }
}

check.onclick = checkUpdates;
checkUpdates();

setInterval(() => {
  const day = calendarDay(new Date());
  if (today !== day) {
    today = day;
    render();
  }
}, 30000);
