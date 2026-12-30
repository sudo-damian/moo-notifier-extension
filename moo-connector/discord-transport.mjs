import { classifyCalibrated } from "./fleet-monitor.mjs";
import { LIVE_MODE } from "./live-monitor.mjs";

export function validateWebhook(value) {
    if (typeof value !== "string" || value.length > 512) {
        throw new Error("Invalid webhook");
    }

    const url = new URL(value.trim());

    if (
        url.origin !== "https://discord.com" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !/^\/api\/webhooks\/\d{10,25}\/[A-Za-z0-9._-]{20,200}$/.test(
            url.pathname
        )
    ) {
        throw new Error("Invalid webhook");
    }

    return url.href;
}

export function validateDiscordUserId(value) {
    if (value === null || value === undefined) return null;

    if (
        typeof value !== "string" ||
        !/^[1-9][0-9]{9,19}$/.test(value) ||
        BigInt(value) >= 2n ** 64n
    ) {
        throw new Error("Invalid Discord user ID");
    }

    return value;
}

export function parseConnection(value) {
    if (typeof value !== "string" || value.length > 1024) {
        throw new Error("Invalid connection");
    }

    const trimmed = value.trim();

    // Legacy manual webhook support: no personal mention.
    if (!trimmed.startsWith("{")) {
        return {
            webhook: validateWebhook(trimmed),
            discordUserId: null
        };
    }

    const data = JSON.parse(trimmed);

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        data.v !== 1 ||
        Object.keys(data).sort().join(",") !==
            "discordUserId,v,webhook"
    ) {
        throw new Error("Invalid connection code");
    }

    const userId = validateDiscordUserId(data.discordUserId);

    if (!userId) {
        throw new Error("Missing Discord user ID");
    }

    return {
        webhook: validateWebhook(data.webhook),
        discordUserId: userId
    };
}

export function withRecipient(message, userId = null) {
    const id = validateDiscordUserId(userId);

    if (id === null) return message;

    return {
        ...message,
        content: `<@${id}>` +
            (message.content ? ` ${message.content}` : ""),
        allowed_mentions: {
            parse: [],
            users: [id]
        }
    };
}

async function sendWebhook(webhook, message, fetchFn) {
    const response = await fetchFn(validateWebhook(webhook), {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(message),
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(10000)
    });

    return {
        ok: response.ok,
        status: response.status
    };
}

export function liveEventMessage(event) {
    const zone = classifyCalibrated(event);
    if (event?.mode !== LIVE_MODE || event.type !== "DEATH_SUSPECTED" ||
        typeof event.name !== "string" ||
        !/^[\p{L}\p{N}_-]{1,32}$/u.test(event.name) ||
        zone.status !== "SAFEZONE" || event.zoneId !== zone.zoneId) {
        throw new Error("Invalid live event");
    }
    return {
        allowed_mentions: { parse: [] },
        embeds: [{
            title: "DEATH SUSPECTED",
            description: "Entered calibrated safe zone. Death is inferred, not confirmed.",
            color: 15158332,
            fields: [
                { name: "Character", value: event.name },
                { name: "World", value: event.world },
                { name: "Map", value: event.map },
                { name: "Coordinates", value: String(event.x) + ", " + String(event.y) },
                { name: "Status", value: "SAFEZONE" }
            ]
        }]
    };
}

export function sendLiveEventWebhook(webhook, event, fetchFn = globalThis.fetch, userId) {
    const recipient = validateDiscordUserId(userId);
    if (!recipient) throw new Error("Member connection required");
    return sendWebhook(webhook, withRecipient(liveEventMessage(event), recipient), fetchFn);
}
