import { updateFleet } from "./fleet-monitor.mjs";
import { installLiveObserver, stopLiveObserver } from "./live-observer.mjs";

export const LIVE_MODE = "live-position";
export const LIVE_KEY = "liveMonitor";
export const LIVE_ALARM = "moo-live-monitor";
export const FRESH_MS = 15000;

export function isAccountPage(url) {
    try {
        const u = new URL(url);
        return u.origin === "https://mooclassic.com" &&
            ["/account", "/account/"].includes(u.pathname) &&
            !u.username && !u.password;
    } catch { return false; }
}

// Runs in an isolated world. No network, page changes, cookies or storage.
export function readAccountCards(runId = null) {
    if (location.origin !== "https://mooclassic.com" ||
        !["/account", "/account/"].includes(location.pathname) ||
        document.readyState === "loading") return null;

    const cards = document.querySelectorAll(".wsa-live-grid > article.wsa-live");
    if (cards.length > 128) return null;

    const one = (card, selector) => {
        const found = card.querySelectorAll(selector);
        return found.length === 1
            ? (found[0].textContent || "").trim() : "";
    };
    const characters = [];
    for (const card of cards) {
        const name = one(card, ".wsa-live-name a strong");
        const worlds = [...card.querySelectorAll(".wsa-hero small[translate]")]
            .map(e => (e.textContent || "").trim().match(/\b(1x|50x)$/)?.[1])
            .filter(Boolean);
        const world = worlds.length === 1 ? worlds[0] : null;
        const map = one(card, ".wsa-place > b[translate]");
        const xy = one(card, ".wsa-place > span[translate]")
            .match(/^(\d{1,5})\s*,\s*(\d{1,5})$/);
        if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(name) ||
            !world || !map || map.length > 80 || !xy) continue;
        const x = Number(xy[1]), y = Number(xy[2]);
        if (x > 65535 || y > 65535) continue;
        characters.push({ name, world, map, x, y });
    }
    if (runId === null) return characters;
    const observer = globalThis.__mooLiveObserver;
    return {
        rows: characters,
        signal: observer?.runId === runId ? observer.signal : null
    };
}

export function validateLiveCharacters(rows) {
    if (!Array.isArray(rows) || rows.length > 128) {
        throw new Error("Invalid local snapshot");
    }
    return rows.map(c => {
        if (!c || Object.keys(c).sort().join(",") !== "map,name,world,x,y" ||
            typeof c.name !== "string" ||
            !/^[\p{L}\p{N}_-]{1,32}$/u.test(c.name) ||
            !["1x", "50x"].includes(c.world) ||
            typeof c.map !== "string" || !c.map || c.map.length > 80 ||
            ![c.x, c.y].every(n => Number.isInteger(n) && n >= 0 && n <= 65535)) {
            throw new Error("Invalid local character");
        }
        return { name: c.name, world: c.world, map: c.map, x: c.x, y: c.y };
    });
}

export function advanceLive(previous, rows, now = Date.now()) {
    const snapshot = updateFleet(previous, validateLiveCharacters(rows), now);
    const newEvents = snapshot.newEvents.map(e => ({ ...e, mode: LIVE_MODE }));
    return {
        ...previous, ...snapshot, newEvents,
        events: [...newEvents, ...(previous?.events ?? [])].slice(0, 20),
        note: rows.length ? "DOM read successful" : "No valid online cards"
    };
}

// Only a recent successful resource timing sample permits transition detection.
export function advanceFreshLive(previous, rows, signal, now = Date.now()) {
    validateLiveCharacters(rows);
    const fresh = signal?.status === 200 && Number.isFinite(signal.at) &&
        signal.at > 0 && signal.at <= now + 1000 && now - signal.at <= FRESH_MS &&
        Number.isSafeInteger(signal.epoch) && signal.epoch >= 0;
    if (!fresh) {
        return {
            ...previous, fresh: false, positions: [], newEvents: [], updatedAt: now,
            note: "Waiting for fresh server status - alerts paused"
        };
    }
    const continuous = previous?.fresh === true &&
        previous.epoch === signal.epoch && signal.at >= previous.lastServerAt &&
        signal.at - previous.lastServerAt <= FRESH_MS &&
        now >= previous.updatedAt && now - previous.lastServerAt <= FRESH_MS;
    const next = advanceLive(continuous ? previous : { ...previous, positions: [] }, rows, now);
    return {
        ...next, fresh: true, epoch: signal.epoch, lastServerAt: signal.at,
        note: continuous ? next.note : "Fresh baseline - no alert"
    };
}

export function createLiveController(api, ready, deliver) {
    const get = async () => (await api.storage.session.get(LIVE_KEY))[LIVE_KEY] ?? null;
    const save = async state => {
        await api.storage.session.set({ [LIVE_KEY]: state });
        return state;
    };
    async function stop(note = "Stopped") {
        const previous = await get();
        const stopped = await save({ running: false, alerts: false, note });
        await api.alarms.clear(LIVE_ALARM);
        if (previous?.runId) {
            try { await observerCommand(previous, stopLiveObserver); } catch {}
        }
        return stopped;
    }
    async function disableAlerts() {
        const state = await get();
        if (state?.running && state.alerts) {
            await save({ ...state, alerts: false });
        }
    }
    async function observerCommand(state, func) {
        let timer;
        try {
            const results = await Promise.race([
                api.scripting.executeScript({
                    target: { tabId: state.tabId, documentIds: [state.documentId] },
                    world: "ISOLATED", func, args: [state.runId]
                }),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error("Observer timeout")), 8000);
                })
            ]);
            return results.length === 1 && results[0].frameId === 0 &&
                results[0].documentId === state.documentId && results[0].result === true;
        } finally { clearTimeout(timer); }
    }

    async function capture(tabId, requireActive = false, runId = null) {
        let timer;
        try {
            return await Promise.race([
                (async () => {
                    const tab = await api.tabs.get(tabId);
                    if (!isAccountPage(tab.url) || (requireActive && !tab.active)) {
                        throw new Error("Wrong tab");
                    }
                    const result = await api.scripting.executeScript({
                        target: { tabId, frameIds: [0] },
                        world: "ISOLATED",
                        func: readAccountCards, args: [runId]
                    });
                    if (result.length !== 1 || result[0].frameId !== 0 ||
                        typeof result[0].documentId !== "string") {
                        throw new Error("Invalid page");
                    }
                    const snapshot = result[0].result;
                    return {
                        documentId: result[0].documentId,
                        rows: validateLiveCharacters(runId === null ? snapshot : snapshot?.rows),
                        signal: runId === null ? null : snapshot?.signal
                    };
                })(),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Error("Read timeout")), 8000);
                })
            ]);
        } finally { clearTimeout(timer); }
    }

    async function start(tabId, alerts) {
        if ((await get())?.running) return get();
        if (!Number.isInteger(tabId) || tabId < 0) return stop("Select the account tab");
        if (alerts && !await ready()) {
            return stop("Save your /connect code first, or start without alerts");
        }
        try {
            const sample = await capture(tabId, true);
            const state = advanceFreshLive({
                running: true, mode: LIVE_MODE, tabId,
                documentId: sample.documentId, alerts: alerts === true,
                runId: crypto.randomUUID(), events: []
            }, sample.rows, null);
            // Persist identity before observer can wake the worker.
            await save(state);
            if (!await observerCommand(state, installLiveObserver)) {
                return stop("Freshness observer unavailable. Update browser and start again");
            }
            await api.alarms.create(LIVE_ALARM, { periodInMinutes: 0.5 });
            return state;
        } catch { return stop("Open Moo /account/ and start again"); }
    }

    async function tick() {
        const state = await get();
        if (!state?.running) {
            await api.alarms.clear(LIVE_ALARM);
            return state;
        }
        let next;
        try {
            const sample = await capture(state.tabId, false, state.runId);
            if (sample.documentId !== state.documentId) {
                return stop("Page reloaded. Start again");
            }
            next = advanceFreshLive(state, sample.rows, sample.signal);
        } catch { return stop("Account tab unavailable. Start again"); }

        if (next.alerts && !await ready()) next.alerts = false;
        // Persist first: a failed/restarted delivery is not retried.
        await save(next);
        if (next.alerts) {
            for (const event of next.newEvents) {
                if (!await ready()) break;
                await deliver(event);
            }
            if (!await ready()) {
                next.alerts = false;
                await save(next);
            }
        }
        return next;
    }

    async function tabEnded(tabId) {
        const state = await get();
        if (state?.running && state.tabId === tabId) {
            return stop("Account tab closed or navigated. Start again");
        }
    }

    async function pulse(message, sender) {
        const state = await get();
        if (!state?.running || sender.tab?.id !== state.tabId ||
            sender.frameId !== 0 || sender.documentId !== state.documentId ||
            !isAccountPage(sender.url) || message.runId !== state.runId) return false;
        // Never accept coordinates, external destinations or commands from page messages.
        return Boolean((await tick())?.running);
    }

    return { get, start, tick, stop, disableAlerts, tabEnded, pulse };
}
