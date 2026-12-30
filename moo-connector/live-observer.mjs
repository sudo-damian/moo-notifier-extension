// Injected functions are self-contained and run in the selected isolated world.
export function installLiveObserver(runId) {
    if (location.origin !== "https://mooclassic.com" ||
        !["/account", "/account/"].includes(location.pathname)) return false;
    const key = "__mooLiveObserver";
    globalThis[key]?.dispose();
    if (typeof PerformanceObserver !== "function" ||
        typeof PerformanceResourceTiming === "undefined" ||
        !("responseStatus" in PerformanceResourceTiming.prototype)) return false;

    const ttl = 15000;
    let disposed = false, pending = false, dirty = false;
    let timer, expiry, lastPulse = 0, grids = [];
    let resource, mutations;
    const state = {
        runId, signal: null,
        dispose() {
            disposed = true;
            clearTimeout(timer);
            clearTimeout(expiry);
            resource?.disconnect();
            mutations?.disconnect();
            if (globalThis[key] === state) delete globalThis[key];
        }
    };
    globalThis[key] = state;

    function wake() {
        if (disposed) return;
        dirty = true;
        if (pending || timer !== undefined) return;
        timer = setTimeout(async () => {
            timer = undefined;
            if (disposed || pending || !dirty) return;
            dirty = false;
            pending = true;
            lastPulse = Date.now();
            try {
                const reply = await chrome.runtime.sendMessage({ type: "live:pulse", runId });
                if (reply?.active === false) state.dispose();
            } catch {
                // A later resource or watchdog can recover a transient worker error.
            } finally {
                pending = false;
                if (dirty && !disposed) wake();
            }
        }, Math.max(400, lastPulse + 1000 - Date.now()));
    }
    function bindGrids() {
        const next = [...document.querySelectorAll(".wsa-live-grid")];
        if (next.length === grids.length && next.every((g, i) => g === grids[i])) return;
        mutations.disconnect();
        grids = next;
        for (const grid of grids) {
            mutations.observe(grid, { childList: true, subtree: true, characterData: true });
        }
    }
    try {
        mutations = new MutationObserver(() => {
            if (state.signal?.status === 200 && Date.now() - state.signal.at <= ttl) wake();
        });
        bindGrids();
        resource = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
                let url;
                try { url = new URL(entry.name); } catch { continue; }
                if (url.origin !== location.origin ||
                    url.pathname !== "/auth/character-status" ||
                    !["fetch", "xmlhttprequest"].includes(entry.initiatorType)) continue;
                const at = performance.timeOrigin + entry.responseEnd;
                if (!Number.isFinite(at) || at <= 0 ||
                    at < (state.signal?.at ?? 0)) continue;
                const status = Number.isInteger(entry.responseStatus) ? entry.responseStatus : 0;
                const previous = state.signal;
                const epoch = (previous?.epoch ?? 0) +
                    (previous && (previous.status !== 200 || status !== 200 ||
                        at - previous.at > ttl) ? 1 : 0);
                state.signal = { status, at, epoch };
                clearTimeout(expiry);
                expiry = setTimeout(wake, Math.max(0, at + ttl + 1 - Date.now()));
                bindGrids();
                wake();
            }
        });
        resource.observe({ type: "resource", buffered: false });
        return true;
    } catch {
        state.dispose();
        return false;
    }
}

export function stopLiveObserver(runId) {
    const observer = globalThis.__mooLiveObserver;
    if (observer?.runId === runId) observer.dispose();
    return true;
}
