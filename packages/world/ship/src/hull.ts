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

/** Three lengths of the same ship. */
export type Size = "s" | "m" | "l";
export const SIZES: readonly Size[] = ["s", "m", "l"];
/** Metres cut out before and behind the house, whole bays of 14.4. The rest of the plan is the long ship. */
const CUTS: Record<Size, { fore: number; aft: number }> = { l: { fore: 0, aft: 0 }, m: { fore: 14.4, aft: 14.4 }, s: { fore: 28.8, aft: 14.4 } };
/** Where the cuts start, between the stacks on deck and between what stands below. */
const FROM = { deck: [-42.69, 28.115], below: [-41.3, 17.35] };
/** On either side of these the hull is straight, whatever is cut. */
export const FORE_OF = -12, AFT_OF = 17.4;

/** The cut of the ship that was built last, everyone sails on one at a time. */
export const cut = { fore: 0, aft: 0 };
export function setSize(size: Size) { Object.assign(cut, CUTS[size]); }

const isBelow = (y: number) => y < DECK - .01;
/** Where `z` of the plan ends up, what's cut out ends at the seam. */
export function moved(z: number, y: number) {
    const [fore, aft] = isBelow(y) ? FROM.below : FROM.deck;
    if (z < fore) return z + cut.fore;
    if (z < fore + cut.fore) return fore + cut.fore;
    return z <= aft ? z : z < aft + cut.aft ? aft : z - cut.aft;
}
/** It's not on this ship. */
export function gone(z: number, y: number) {
    const [fore, aft] = isBelow(y) ? FROM.below : FROM.deck;
    return (z > fore && z < fore + cut.fore) || (z > aft && z < aft + cut.aft);
}
/** From where something is now back to the plan, for the shape of the hull and the rooms. */
export const plan = (z: number) => z < FORE_OF ? z - cut.fore : z > AFT_OF ? z + cut.aft : z;

/** Half the width of the hull at `z` of the plan and height `y`, 0 off its ends. The renderer has the same function in WGSL. */
export function hullWidth(z: number, y = DECK) {
    if (z < SHOULDER) z -= (DECK - Math.max(y, 0)) * RAKE * (SHOULDER - z) / (SHOULDER - BOW);
    if (z <= BOW || z > STERN) return 0;
    if (z < SHOULDER) return BEAM * (1 - ((SHOULDER - z) / (SHOULDER - BOW)) ** 2.1);
    if (z > QUARTER) return BEAM - ((z - QUARTER) / (STERN - QUARTER)) ** 2 * 2.2;
    return BEAM;
}

/** Moves a point in the water out of the hull, `margin` off its side. */
export function keepOut(point: { x: number; y: number; z: number }, margin: number) {
    const bow = BOW + cut.fore, stern = STERN - cut.aft;
    if (point.y < KEEL - margin || point.z < bow - margin || point.z > stern + margin) return;
    const z = plan(Math.max(bow, Math.min(stern, point.z))), side = hullWidth(z, point.y) + margin;
    if (Math.abs(point.x) >= side) return;
    if (point.z > stern - 2 && stern + margin - point.z < side - Math.abs(point.x)) point.z = stern + margin;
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
export function roomAt(x: number, y: number, at: number) {
    const z = plan(at);
    const index = ROOMS.findIndex(({ min, max }) => x > min[0] && x < max[0] && y > min[1] && y < max[1] && z > min[2] && z < max[2]);
    return index >= 0 && index < 2 && Math.abs(x) > hullWidth(z, y) - WALL + .1 ? 0 : index + 1;
}

/** Inside the hull, where there's no sea however low you are. */
export const dry = (x: number, at: number) => { const z = plan(at); return z > INSIDE[0] && z < INSIDE[1] && Math.abs(x) < hullWidth(z, 0) - WALL + .1; };
