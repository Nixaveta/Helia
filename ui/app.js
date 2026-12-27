const { invoke } = window.__TAURI__.core;
const $ = (selector) => document.querySelector(selector);
const form = $("form");
const panel = $("#panel");
const search = $("#search");
const accounts = JSON.parse(localStorage.getItem("profiles") || "[]");
const accountLimit = 20;
const palette = [
  ["Apricot", "#ffb16e"], ["Mint", "#84dfc0"], ["Lilac", "#baa4fb"],
  ["Sky", "#92caff"], ["Rose", "#ff9eac"], ["Lemon", "#e4de84"],
];
function atCapacity() {
  return accounts.length >= accountLimit;
}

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

function paintAvatar(avatar, name, color) {
  avatar.style.background = color;
  const [r, g, b] = color.slice(1).match(/../g).map(hex => parseInt(hex, 16));
  avatar.style.color = 0.299 * r + 0.587 * g + 0.114 * b > 145 ? "#18181b" : "white";
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]);
  avatar.textContent = initials.join("").toUpperCase() || "+";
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
      paintAvatar(row.querySelector(".avatar"), account.name, account.color);
      if (account.checked && Number.isFinite(account.used)) {
        const meter = row.querySelector(".meter");
        meter.style.setProperty("--used", account.used + "%");
        meter.hidden = false;
      }
      row.querySelector("strong").textContent = account.name;
      const usage = row.querySelector("small");
      usage.textContent = usageText(account);
      usage.hidden = !usage.textContent;
      const select = row.querySelector(".select");
      select.title = [account.name, usage.textContent].filter(Boolean).join(" \u2014 ");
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
  if (compact) {
    search.value = "";
    render();
  }
}

function preview() {
  const color = $("#color").value;
  paintAvatar($(".preview .avatar"), $("#name").value, color);
  for (const chip of document.querySelectorAll(".colors button")) {
    chip.setAttribute("aria-pressed", chip.value === color);
  }
}

for (const [label, color] of palette) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.title = label;
  chip.setAttribute("aria-label", label);
  chip.style.background = color;
  chip.value = color;
  chip.onclick = () => {
    $("#color").value = color;
    preview();
  };
  $(".colors label").before(chip);
}
$("#name").oninput = $("#color").oninput = preview;

function edit(account) {
  if (!account && atCapacity()) return;
  setCompact(false);
  editing = account;
  $("h2").textContent = account ? "Edit account" : "Add account";
  $("#name").value = account?.name ?? "";
  $("#color").value = account?.color ?? palette[accounts.length % palette.length][1];
  $("form .primary").textContent = account ? "Save changes" : "Add and open Muse";
  preview();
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
