import type { ConnectResult, PickerState, SavedServer } from "../shared/ipc";

interface PickerApi {
  state(): Promise<PickerState>;
  connect(input: string): Promise<ConnectResult>;
  remove(origin: string): Promise<PickerState>;
}

declare global {
  interface Window {
    sonaraPicker: PickerApi;
  }
}

const api = window.sonaraPicker;

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found as T;
}

const form = el<HTMLFormElement>("connect-form");
const input = el<HTMLInputElement>("address");
const connectButton = el<HTMLButtonElement>("connect");
const fieldError = el<HTMLParagraphElement>("address-error");
const failureBox = el<HTMLElement>("failure");
const failureTitle = el<HTMLHeadingElement>("failure-title");
const failureMessage = el<HTMLParagraphElement>("failure-message");
const retryButton = el<HTMLButtonElement>("retry");
const prefillBox = el<HTMLElement>("prefill");
const prefillMessage = el<HTMLParagraphElement>("prefill-message");
const savedSection = el<HTMLElement>("saved");
const list = el<HTMLUListElement>("server-list");
const status = el<HTMLParagraphElement>("status");
const footer = el<HTMLElement>("footer");

let busy = false;
let retryOrigin: string | null = null;

function host(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

function setBusy(value: boolean, label = "Connecting…"): void {
  busy = value;
  connectButton.setAttribute("aria-busy", String(value));
  connectButton.querySelector(".button-label")!.textContent = value ? label : "Connect";
  for (const button of document.querySelectorAll<HTMLButtonElement>("button")) button.disabled = value;
  input.readOnly = value;
  if (value) status.textContent = label;
}

function showFieldError(message: string | null): void {
  fieldError.hidden = !message;
  fieldError.textContent = message ?? "";
  input.setAttribute("aria-invalid", String(Boolean(message)));
}

function showFailure(origin: string | null, title: string, message: string): void {
  retryOrigin = origin;
  failureTitle.textContent = title;
  failureMessage.textContent = message;
  retryButton.hidden = !origin;
  failureBox.hidden = false;
}

function hideFailure(): void {
  failureBox.hidden = true;
  retryOrigin = null;
}

const REMOVE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

function serverItem(server: SavedServer, current: string | null): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "server";

  const open = document.createElement("button");
  open.type = "button";
  open.className = "server-open";
  const name = document.createElement("span");
  name.className = "server-host";
  name.textContent = host(server.origin);
  const meta = document.createElement("span");
  meta.className = "server-meta";
  const parts: string[] = [];
  if (server.version) parts.push(`Sonara ${server.version}`);
  if (server.origin === current) parts.push("last opened");
  meta.textContent = parts.join(" · ");
  if (server.origin.startsWith("http:")) {
    const insecure = document.createElement("span");
    insecure.className = "insecure";
    insecure.textContent = `${parts.length ? " · " : ""}Not encrypted`;
    meta.append(insecure);
  }
  open.append(name, meta);
  open.addEventListener("click", () => void connect(server.origin));

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "server-remove";
  remove.setAttribute("aria-label", `Remove ${host(server.origin)}`);
  remove.title = "Remove";
  remove.innerHTML = REMOVE_ICON;
  remove.addEventListener("click", () => void removeServer(server.origin));

  item.append(open, remove);
  return item;
}

function render(state: PickerState): void {
  footer.textContent = `Sonara for ${state.platformName} ${state.appVersion}`;
  list.replaceChildren(...state.servers.map((s) => serverItem(s, state.current)));
  savedSection.hidden = state.servers.length === 0;
}

async function connect(address: string): Promise<void> {
  if (busy) return;
  showFieldError(null);
  hideFailure();
  setBusy(true, `Connecting to ${host(address.includes("://") ? address : `https://${address}`)}…`);
  let result: ConnectResult;
  try {
    result = await api.connect(address);
  } catch {
    result = { ok: false, kind: "unreachable", message: "Something went wrong. Try again." };
  }
  if (result.ok) {
    // The window is about to load the server; keep the button busy until it does.
    status.textContent = `Opening ${host(result.origin)}…`;
    return;
  }
  setBusy(false);
  if (result.kind === "invalid") {
    showFieldError(result.message);
    input.focus();
    return;
  }
  const saved = /^https?:\/\//.test(address) ? address : null;
  showFailure(saved, `Couldn’t connect to ${host(saved ?? `https://${address}`)}`, result.message);
  (saved ? retryButton : input).focus();
}

async function removeServer(origin: string): Promise<void> {
  if (busy) return;
  const state = await api.remove(origin);
  render(state);
  if (retryOrigin === origin) hideFailure();
  status.textContent = `Removed ${host(origin)}.`;
  (list.querySelector<HTMLButtonElement>(".server-open") ?? input).focus();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void connect(input.value);
});
input.addEventListener("input", () => {
  if (!fieldError.hidden) showFieldError(null);
});
retryButton.addEventListener("click", () => {
  if (retryOrigin) void connect(retryOrigin);
});

async function init(): Promise<void> {
  const state = await api.state();
  render(state);
  if (state.failure) {
    showFailure(state.failure.origin, `Couldn’t open ${host(state.failure.origin)}`, state.failure.message);
    retryButton.focus();
  } else if (state.prefill) {
    input.value = state.prefill;
    prefillMessage.textContent = "A link asked Sonara to connect to this server. Check that you know the address, then select Connect.";
    prefillBox.hidden = false;
    connectButton.focus();
  } else {
    input.focus();
  }
}

void init();
