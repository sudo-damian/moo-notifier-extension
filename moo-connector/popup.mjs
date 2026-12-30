import { FRESH_MS, LIVE_KEY } from "./live-monitor.mjs";
import { parseConnection } from "./discord-transport.mjs";

const byId = id => document.getElementById(id);
const toggle = byId("toggle"), connect = byId("connect"), disconnect = byId("disconnect");
const code = byId("code"), feedback = byId("feedback"), cards = byId("characters");
const settings = byId("settings");
const permission = { origins: ["https://discord.com/*"] };
let state = null, busy = false, renderedCards = null;
byId("version").textContent = "v" + chrome.runtime.getManifest().version;

function pill(element, label, tone = "") {
    element.textContent = label;
    element.className = "pill" + (tone ? " " + tone : "");
}
function node(tag, className, value) {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = value;
    return el;
}
function render() {
    const monitor = state?.monitor, connection = state?.connection;
    const running = Boolean(monitor?.running), enabled = Boolean(connection?.enabled);
    const age = Date.now() - (monitor?.lastServerAt ?? 0);
    const fresh = running && monitor.fresh && age >= -1000 && age <= FRESH_MS;
    toggle.textContent = running ? "Stop monitoring" : enabled ? "Start monitoring" : "Start local monitoring";
    toggle.className = running ? "secondary" : "primary";
    toggle.disabled = busy || !state;
    connect.disabled = busy || running || !state;
    code.disabled = busy || running || !state;
    disconnect.disabled = busy || !state;
    pill(byId("monitor-status"), !state ? "Unavailable" : !running ? "Stopped" : fresh ? "Monitoring active" : "Waiting for data", fresh ? "good" : running ? "warn" : "");
    byId("freshness").textContent = fresh ? Math.max(0, Math.floor(age / 1000)) + "s ago" : "";
    byId("monitor-note").textContent = running && !fresh ? "Alerts paused until fresh data arrives." :
        running && fresh && !monitor.positions?.length ? "No valid online characters." :
        !running ? monitor?.note || "Open your Moo account page to start." : "";
    const positions = fresh ? monitor.positions ?? [] : [];
    const key = JSON.stringify(positions);
    if (key !== renderedCards) {
        const children = positions.map(c => {
            const card = node("article", "character", "");
            const top = node("div", "character-top", "");
            const status = node("span", "", "");
            pill(status, c.status, c.status === "EXPING" ? "good" : c.status === "SAFEZONE" ? "danger" : "warn");
            top.append(node("strong", "character-name", c.name), status);
            const bottom = node("div", "character-bottom", "");
            bottom.append(node("span", "", "Position"), node("span", "coords", c.x + ", " + c.y));
            card.append(top, node("p", "character-map", c.world + " | " + c.map), bottom);
            return card;
        });
        cards.replaceChildren(...children);
        renderedCards = key;
    }
    const last = running ? monitor.events?.[0] : null;
    byId("last-event").hidden = !last;
    byId("last-event").textContent = last ? "Last safe zone entry: " + last.name + " at " + new Date(last.timestamp).toLocaleTimeString() : "";
    pill(byId("connection-status"), enabled ? "Connected" : "Not connected", enabled ? "good" : "");
    byId("connection-note").textContent = enabled ?
        (running ? monitor.alerts ? fresh ? "Alerts on" : "Alerts paused" : "Alerts off" : "Alerts enabled on next start") + " | " + connection.lastResult :
        connection?.lastResult && connection.lastResult !== "Not connected" ? connection.lastResult + " | Reconnect in settings." :
        "Local monitoring only. Connect to receive Discord alerts.";
}
async function command(type, extra = {}) {
    const response = await chrome.runtime.sendMessage({ type, ...extra });
    if (!response?.ok) throw new Error("Request failed");
    state = response.state;
    render();
}
async function refresh() {
    try { await command("ui:get"); }
    catch { feedback.textContent = "Monitor unavailable. Reload the extension."; }
}
async function action(work) {
    if (busy) return;
    busy = true;
    feedback.textContent = "";
    render();
    try { await work(); }
    catch { feedback.textContent = "Operation failed. Check Help & Privacy."; }
    finally { busy = false; render(); }
}
toggle.addEventListener("click", () => action(async () => {
    if (state?.monitor?.running) {
        await command("live:stop");
    } else {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        await command("live:start", { tabId: tab?.id, alerts: state?.connection?.enabled === true });
    }
}));
connect.addEventListener("click", () => action(async () => {
    let entered = code.value;
    code.value = "";
    try {
        if (!parseConnection(entered).discordUserId) throw new Error();
    } catch {
        feedback.textContent = "Paste the complete private /connect code, not just the webhook URL.";
        return;
    }
    try {
        if (!await chrome.permissions.request(permission)) {
            feedback.textContent = "Discord permission declined.";
            return;
        }
        await command("discord:connect", { code: entered });
        settings.open = false;
        feedback.textContent = "Connected. Start monitoring to receive alerts.";
    } finally { entered = ""; }
}));
disconnect.addEventListener("click", () => action(async () => {
    code.value = "";
    await command("discord:disconnect");
    feedback.textContent = "Disconnected in this profile. Use /disconnect on Discord to revoke the webhook.";
}));
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "session" || !state) return;
    if (changes[LIVE_KEY]) {
        state = { ...state, monitor: changes[LIVE_KEY].newValue ?? null };
        render();
    }
    if (changes.releaseDiscord) refresh();
});
setInterval(render, 1000);
refresh();
