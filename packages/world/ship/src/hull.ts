import type { Point3 } from "@web-shooter/mover";

/** The main deck, m over the calm sea (y 0). */
export const DECK = 9;
/** The floor under deck. */
export const FLOOR = 1.2;
export const CEILING = DECK - .4;
export const KEEL = -9;
export const BEAM = 16;
/** The bow points to -z. */
export const BOW = -82;
export const STERN = 68;
/** Where the hull starts to get narrow, toward the bow and the stern. */
export const SHOULDER = -44;
export const QUARTER = 50;
export const WALL = .5;
/** The hollow part between these. */
export const INSIDE: [number, number] = [-66, 58];
/** Bulkhead between the hold and the engine room. */
export const BULKHEAD = 2.2;
/** How far the stem falls back per metre down. */
export const RAKE = .55;
/** Up to the bridge: seven containers high. */
export const BRIDGE = DECK + 18.2;

/** m/s she makes, the sea goes by toward +z. */
export const SPEED = 1.5;

/** Half the width of the hull at `z` and height `y`, 0 off its ends. The renderer has the same function in WGSL. */
export function hullWidth(z: number, y = DECK) {
    if (z < SHOULDER) z -= (DECK - Math.max(y, 0)) * RAKE * (SHOULDER - z) / (SHOULDER - BOW);
    if (z <= BOW || z > STERN) return 0;
    if (z < SHOULDER) return BEAM * (1 - ((SHOULDER - z) / (SHOULDER - BOW)) ** 2.1);
    if (z > QUARTER) return BEAM - ((z - QUARTER) / (STERN - QUARTER)) ** 2 * 2.2;
    return BEAM;
}

/** Moves a point in the water out of the hull, `margin` off its side. */
export function keepOut(point: { x: number; y: number; z: number }, margin: number) {
    if (point.y < KEEL - margin || point.z < BOW - margin || point.z > STERN + margin) return;
    const z = Math.max(BOW, Math.min(STERN, point.z)), side = hullWidth(z, point.y) + margin;
    if (Math.abs(point.x) >= side) return;
    if (point.z > STERN - 2 && STERN + margin - point.z < side - Math.abs(point.x)) point.z = STERN + margin;
    else point.x = point.x < 0 ? -side : side;
}

type Room = { name: "hold" | "engine" | "house" | "bridge"; min: Point3; max: Point3 };

/** The rooms you can be in. Lamps light only their own. */
export const ROOMS: Room[] = [
    { name: "hold", min: [-BEAM, FLOOR - .2, INSIDE[0] - .1], max: [BEAM, CEILING + .02, BULKHEAD + .1] },
    { name: "engine", min: [-BEAM, FLOOR - .2, BULKHEAD + .1], max: [BEAM, CEILING + .02, INSIDE[1] + .1] },
    { name: "house", min: [-12.35, DECK - .05, 3.6], max: [12.35, DECK + 2.5, 13.4] },
    { name: "bridge", min: [-8.9, BRIDGE - .05, 4.1], max: [8.9, BRIDGE + 2.9, 12.9] },
];

/** The room a point is in, 1 is the first of `ROOMS`, 0 is outside. */
export function roomAt(x: number, y: number, z: number) {
    const index = ROOMS.findIndex(({ min, max }) => x > min[0] && x < max[0] && y > min[1] && y < max[1] && z > min[2] && z < max[2]);
    return index >= 0 && index < 2 && Math.abs(x) > hullWidth(z, y) - WALL + .1 ? 0 : index + 1;
}

/** Inside the hull, where there's no sea however low you are. */
export const dry = (x: number, z: number) => z > INSIDE[0] && z < INSIDE[1] && Math.abs(x) < hullWidth(z, 0) - WALL + .1;
