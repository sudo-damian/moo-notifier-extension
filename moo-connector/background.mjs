import { LIVE_MODE, LIVE_ALARM, createLiveController } from "./live-monitor.mjs";
import { parseConnection, sendLiveEventWebhook } from "./discord-transport.mjs";

const CONNECTION_KEY = "releaseDiscord";
const permission = { origins: ["https://discord.com/*"] };
let pending = Promise.resolve();
function serialize(fn) {
    const job = pending.then(fn);
    pending = job.catch(() => {});
    return job;
}
const readConnection = async () => (await chrome.storage.session.get(CONNECTION_KEY))[CONNECTION_KEY];
const writeConnection = async value => chrome.storage.session.set({ [CONNECTION_KEY]: value });

async function publicConnection() {
    const config = await readConnection();
    const enabled = Boolean(config?.webhook && config?.discordUserId &&
        await chrome.permissions.contains(permission));
    return { enabled, lastResult: config?.lastResult ?? "Not connected" };
}
async function disconnect() {
    await chrome.storage.session.remove(CONNECTION_KEY);
    await live.disableAlerts();
    return publicConnection();
}
async function deliver(event) {
    const config = await readConnection();
    if (event.mode !== LIVE_MODE || !config?.webhook || !config.discordUserId) return;
    if (!await chrome.permissions.contains(permission)) {
        await disconnect();
        return;
    }
    try {
        const result = await sendLiveEventWebhook(config.webhook, event, undefined, config.discordUserId);
        config.lastResult = result.ok ? "Last alert delivered" : "Discord HTTP " + result.status;
        if ([401, 403, 404].includes(result.status)) delete config.webhook;
    } catch {
        config.lastResult = "Delivery failed";
    }
    await writeConnection(config);
}
const live = createLiveController(chrome, async () => (await publicConnection()).enabled, deliver);
const view = async () => ({ monitor: await live.get(), connection: await publicConnection() });

async function handle(message) {
    switch (message?.type) {
        case "ui:get":
            return view();
        case "live:start":
            await live.start(message.tabId, message.alerts === true);
            return view();
        case "live:stop":
            await live.stop();
            return view();
        case "discord:connect": {
            if ((await live.get())?.running) throw new Error("Stop monitoring first");
            if (!await chrome.permissions.contains(permission)) throw new Error("Permission required");
            const config = parseConnection(message.code);
            if (!config.discordUserId) throw new Error("Member connection required");
            await writeConnection({ ...config, lastResult: "Ready; delivery not yet verified" });
            return view();
        }
        case "discord:disconnect":
            await disconnect();
            await chrome.permissions.remove(permission);
            return view();
        default:
            throw new Error("Unknown command");
    }
}
chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === LIVE_ALARM) serialize(live.tick).catch(() => {});
});
chrome.permissions.onRemoved.addListener(change => {
    if (change.origins?.includes("https://discord.com/*")) serialize(disconnect).catch(() => {});
});
chrome.tabs.onRemoved.addListener(tabId => {
    serialize(() => live.tabEnded(tabId)).catch(() => {});
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status === "loading" || change.discarded === true) {
        serialize(() => live.tabEnded(tabId)).catch(() => {});
    }
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (sender.tab) {
        if (message?.type !== "live:pulse") return false;
        serialize(() => live.pulse(message, sender)).then(active => respond({ active }))
            .catch(() => respond({ active: false }));
        return true;
    }
    if (sender.url !== chrome.runtime.getURL("popup.html") || message?.type === "live:pulse") return false;
    serialize(() => handle(message)).then(state => respond({ ok: true, state }))
        .catch(() => respond({ ok: false, error: "Operation unavailable" }));
    return true;
});
