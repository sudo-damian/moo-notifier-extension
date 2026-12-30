import { CALIBRATED_ZONES } from "./calibrated-zones.mjs";

const coordinate = n =>
    Number.isInteger(n) && n >= 0 && n <= 65535;

const cross = (a, b, p) =>
    (b[0] - a[0]) * (p[1] - a[1]) -
    (b[1] - a[1]) * (p[0] - a[0]);

function onSegment(a, b, p) {
    return cross(a, b, p) === 0 &&
        p[0] >= Math.min(a[0], b[0]) &&
        p[0] <= Math.max(a[0], b[0]) &&
        p[1] >= Math.min(a[1], b[1]) &&
        p[1] <= Math.max(a[1], b[1]);
}

function intersects(a, b, c, d) {
    const p = cross(a, b, c);
    const q = cross(a, b, d);
    const r = cross(c, d, a);
    const s = cross(c, d, b);

    return (p * q < 0 && r * s < 0) ||
        onSegment(a, b, c) || onSegment(a, b, d) ||
        onSegment(c, d, a) || onSegment(c, d, b);
}

export function validatePolygon(points) {
    if (
        !Array.isArray(points) ||
        points.length < 3 || points.length > 128 ||
        points.some(p => !Array.isArray(p) ||
            p.length !== 2 || !p.every(coordinate))
    ) {
        throw new Error("Invalid polygon coordinates");
    }

    if (
        new Set(points.map(p => p.join(","))).size !== points.length
    ) {
        throw new Error("Duplicate polygon vertices");
    }

    let area = 0;

    for (let i = 0; i < points.length; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        const c = points[(i + 2) % points.length];

        if (cross(a, b, c) === 0) {
            throw new Error("Redundant polygon vertex");
        }

        area += a[0] * b[1] - b[0] * a[1];

        for (let j = i + 1; j < points.length; j++) {
            if (
                j === i + 1 ||
                (i === 0 && j === points.length - 1)
            ) continue;

            if (intersects(
                a, b,
                points[j],
                points[(j + 1) % points.length]
            )) {
                throw new Error("Self-intersecting polygon");
            }
        }
    }

    if (area === 0) throw new Error("Empty polygon");

    return points;
}

export function pointInPolygon(points, x, y) {
    validatePolygon(points);

    if (!coordinate(x) || !coordinate(y)) return false;

    const p = [x, y];
    let inside = false;

    for (
        let i = 0, j = points.length - 1;
        i < points.length;
        j = i++
    ) {
        const a = points[j];
        const b = points[i];

        if (onSegment(a, b, p)) return true;

        if (
            (a[1] > y) !== (b[1] > y) &&
            x < a[0] + (b[0] - a[0]) *
                (y - a[1]) / (b[1] - a[1])
        ) {
            inside = !inside;
        }
    }

    return inside;
}

export function classifyCalibrated(
    character,
    zones = CALIBRATED_ZONES
) {
    const unknown = {
        status: "UNKNOWN",
        zoneId: null
    };

    if (
        !character ||
        !coordinate(character.x) ||
        !coordinate(character.y)
    ) {
        return unknown;
    }

    const matching = zones.filter(zone =>
        zone.world === character.world &&
        zone.map === character.map
    );

    if (!matching.length) return unknown;

    const zone = matching.find(item =>
        pointInPolygon(
            item.polygon,
            character.x,
            character.y
        )
    );

    return zone
        ? { status: "SAFEZONE", zoneId: zone.id }
        : { status: "EXPING", zoneId: null };
}

function identity(c) {
    if (
        !c ||
        typeof c.world !== "string" ||
        !c.world ||
        typeof c.name !== "string" ||
        !c.name
    ) {
        throw new Error("Invalid character identity");
    }

    return JSON.stringify([c.world, c.name]);
}

export function updateFleet(
    previous,
    characters,
    now = Date.now(),
    zones = CALIBRATED_ZONES
) {
    if (
        !Array.isArray(characters) ||
        characters.length > 128 ||
        !Number.isFinite(now)
    ) {
        throw new Error("Invalid fleet snapshot");
    }

    const fresh =
        Array.isArray(previous?.positions) &&
        Number.isFinite(previous.updatedAt) &&
        now >= previous.updatedAt &&
        now - previous.updatedAt <= 120000;

    const before = new Map(
        fresh
            ? previous.positions.map(c => [identity(c), c])
            : []
    );

    const seen = new Set();
    const positions = [];
    const newEvents = [];

    for (const raw of characters) {
        const key = identity(raw);

        if (seen.has(key)) {
            throw new Error("Duplicate character identity");
        }

        seen.add(key);

        const c = {
            world: raw.world,
            name: raw.name,
            map: typeof raw.map === "string" ? raw.map : "",
            x: coordinate(raw.x) ? raw.x : null,
            y: coordinate(raw.y) ? raw.y : null
        };

        const position = {
            ...c,
            ...classifyCalibrated(c, zones)
        };

        positions.push(position);

        if (
            before.get(key)?.status === "EXPING" &&
            position.status === "SAFEZONE"
        ) {
            newEvents.push({
                ...position,
                type: "DEATH_SUSPECTED",
                timestamp: now
            });
        }
    }

    return {
        positions,
        newEvents,
        updatedAt: now
    };
}
