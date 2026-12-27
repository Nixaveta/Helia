const { invoke } = window.__TAURI__.core;
const $ = (selector) => document.querySelector(selector);
const form = $("form");
const panel = $("#panel");
const search = $("#search");
const accounts = JSON.parse(localStorage.getItem("profiles") || "[]");
let active;
let editing;
let switching = false;
let checkTimer;
let generation = 0;
let checking;
let failed;
let lastAccount = accounts.find(account => account.id === localStorage.getItem("lastAccount")) ?? accounts[0];

function usageText(account) {
  if (checking === account) return "Checking usage\u2026";
  if (!account.checked) return failed === account ? "Usage unavailable" : "";
  const date = new Date(account.checked);
  const current = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleString("en", current ? { timeStyle: "short" } : { month: "short", day: "numeric" });
  const amount = account.used === "unlimited" ? "Unlimited" : account.used + "% used";
  return amount + (failed === account ? " \xb7 Last known " : " \xb7 ") + time;
}


function save() {
  localStorage.setItem("profiles", JSON.stringify(accounts));
  render();
}

function render() {
  const query = search.value.trim().toLowerCase();
  const list = $("#list");
  list.replaceChildren();
  const matches = accounts.filter((account) => account.name.toLowerCase().includes(query));
  for (const pinned of [true, false]) {
    const group = matches.filter((account) => account.pinned === pinned);
    if (!group.length) continue;
    const title = document.createElement("h3");
    title.textContent = pinned ? "Pinned" : "Accounts";
    list.append(title);
    for (const account of group) {
      const row = $("#row").content.firstElementChild.cloneNode(true);
      row.classList.toggle("active", account === active);
      const avatar = row.querySelector(".avatar");
      avatar.style.background = account.color;
      const [r, g, b] = account.color.slice(1).match(/../g).map((hex) => parseInt(hex, 16));
      avatar.style.color = 0.299 * r + 0.587 * g + 0.114 * b > 145 ? "#181928" : "white";
      avatar.textContent = Array.from(account.name)[0].toUpperCase();
      row.querySelector("strong").textContent = account.name;
      const usage = row.querySelector("small");
      usage.textContent = usageText(account);
      usage.hidden = !usage.textContent;
      const select = row.querySelector(".select");
      select.title = [account.name, usage.textContent].filter(Boolean).join(" \u2014 ");
      select.setAttribute("aria-label", select.title);
      if (account === active) select.setAttribute("aria-current", "true");
      // Native WebView2 content covers the area outside the compact rail.
      // Keep the name inside it, on the side of the avatar with more room.
      function placeLabel() {
        const bounds = select.getBoundingClientRect();
        row.classList.toggle("above", bounds.top > window.innerHeight / 2);
      }
      select.onpointerenter = placeLabel;
      select.onfocus = placeLabel;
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
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.textContent = accounts.length ? "No matching accounts" : "No accounts yet";
    list.append(empty);
  }
  document.title = active ? active.name + " \u2014 Helia" : "Helia";
  $("article").hidden = !!active || switching;
  $("h1").textContent = lastAccount ? "Welcome back" : "Welcome to Helia";
  $("#hint").textContent = lastAccount
    ? "Continue with your last account or choose another from the sidebar."
    : "Add an account and sign in to Muse. Each account keeps its own browser profile on this PC.";
  $("#start").textContent = lastAccount ? "Open " + lastAccount.name : "Add your first account";
}

function setCompact(compact) {
  document.body.classList.toggle("compact", compact);
  localStorage.setItem("compact", String(compact));
  const label = compact ? "Expand sidebar" : "Collapse sidebar";
  $("#collapse").title = label;
  $("#collapse").setAttribute("aria-label", label);
  if (compact) {
    search.value = "";
    render();
  }
}

function edit(account) {
  setCompact(false);
  editing = account;
  $("h2").textContent = account ? "Edit account" : "Add account";
  $("#name").value = account?.name ?? "";
  $("#color").value = account?.color ?? "#a99aff";
  form.hidden = false;
  $("#add").hidden = true;
  $("#name").focus();
}

function closeEditor() {
  form.hidden = true;
  $("#add").hidden = false;
}

form.onsubmit = (event) => {
  event.preventDefault();
  const name = $("#name").value.trim();
  if (!name || switching) return;
  const account = editing ?? { id: crypto.randomUUID(), pinned: false };
  account.name = name;
  account.color = $("#color").value;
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
  let used = null;
  try {
    used = await invoke("usage", { id: profile.id });
  } catch {
    // A navigation during sign-in can interrupt the first read.
  }
  if (version !== generation) return;
  checking = null;
  if (used === null) {
    failed = profile;
    if (retry) checkTimer = setTimeout(() => checkUsage(profile, version, false), 20000);
  } else {
    failed = null;
    profile.used = used;
    profile.checked = Date.now();
  }
  save();
}

function showError(message) {
  setCompact(false);
  $("#error").textContent = message;
  $("#error").hidden = false;
}

async function openProfile(account) {
  if (switching || account === active) return;
  clearTimeout(checkTimer);
  const version = ++generation;
  checking = null;
  failed = null;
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
render();
