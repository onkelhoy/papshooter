import type { Ladder, Point3 } from "@web-shooter/mover";

import { Builder } from "./builder";
import { cargo, holdCargo } from "./cargo";
import { house } from "./house";
import { BOW, BRIDGE, CEILING, cut, DECK, FLOOR, gone, hullWidth, INSIDE, KEEL, RAKE, setSize, SHOULDER, STERN, WALL, type Size } from "./hull";
import { of } from "./materials";
import { ball, disc, skin, tube } from "./shapes";
import { shorten } from "./shorten";
import type { Container, Lamp, Ship, Spawn } from "./types";
import { bulkhead, engineRoom, holdStores, ribs } from "./under";

const PAINT = { deck: of("plates", "#6d3a37"), hull: of("hull", "#b0165c"), red: of("hull", "#6d2323"), white: "#dfe3e0", rail: "#d9dddb", floor: of("plates", "#7b8583"), inner: "#aab3ad", dark: "#4a5356", yellow: "#e0a51c" };

/** Openings in the deck: x from / to, z from / to. */
type Hole = [number, number, number, number];
const HATCH: Hole = [-4.9, 4.9, -26, -14];
const FORE_STAIRS: Hole = [-1.1, 1.1, -65, -57];
const AFT_STAIRS: Hole = [8, 10, 47.6, 55.6];
const STAIRS = [FORE_STAIRS, AFT_STAIRS];

/** Boarding ladders on the hull, both sides, so no spot in the water is far from one. */
const BOARDING = [-58, -41.6, -20, 2.8, 24, 44.6, 62];
/** The ones that are whole on this ship. */
const boardings = () => BOARDING.filter(z => !cut.fore || ![DECK, FLOOR].some(y => gone(z - 1, y) || gone(z + 1, y)));

/** Builds the whole map. A size is always the same ship, so every player has the same one. The small one has nothing below deck. */
export function buildShip(size: Size = "l"): Ship {
    setSize(size);
    const closed = size === "s", holes = closed ? [] : [HATCH, ...STAIRS], vents: Point3[] = [];
    const b = new Builder(), ladders: Ladder[] = [], lamps: Lamp[] = [], containers: Container[] = [];

    hull(b, holes);
    decks(b, holes);
    rails(b);
    boarding(b, ladders);
    cargo(b, containers, ladders);
    foredeck(b, ladders, vents);
    house(b, lamps);
    aftdeck(b, vents);
    if (closed) for (const hole of STAIRS) cover(b, hole);
    else
    {
        ribs(b, lamps);
        bulkhead(b);
        holdCargo(b, containers);
        holdStores(b);
        engineRoom(b);
        hatch(b, ladders);
    }
    pipes(b, closed);
    // small lamps in the side passages, they do something once it gets dark
    for (const s of [-1, 1]) for (const z of [-37, -31, -22, -16, -10, -1, 18, 27, 36, 41])
    {
        b.mesh.add(tube("#59656a", [s * 14.2, DECK + 2.5, z], [s * 14.2, DECK + 2.56, z], .13, .13, 18)).add(ball(of("glow", "#ffdca0"), [s * 14.2, DECK + 2.48, z], [.09, .06, .09], 16));
        lamps.push({ at: [s * 14.2, DECK + 2.25, z], colour: [1, .74, .42], radius: 7.5, night: true });
    }
    lamps.push({ at: [0, DECK + 7.4, -75], colour: [1, .95, .85], radius: 22, night: true }, { at: [0, DECK + 8, 57], colour: [1, .9, .72], radius: 24, night: true });

    const up = BRIDGE, walked = ({ at }: { at: Point3 }) => !closed || at[1] >= DECK;
    const spawns: Spawn[] = [
        { at: [14, DECK, -38], yaw: Math.PI },
        { at: [-14, DECK, 34], yaw: 0 },
        { at: [4, DECK, -70], yaw: Math.PI },
        { at: [-6, DECK, 60], yaw: 0 },
        { at: [3.4, DECK, 8.4], yaw: Math.PI / 2 },
        { at: [0, FLOOR, -48], yaw: Math.PI },
        { at: [7, FLOOR, 8], yaw: Math.PI },
        { at: [4, FLOOR, 52], yaw: 0 },
        { at: [-14, DECK, -50], yaw: Math.PI },
        { at: [14, DECK, 46], yaw: 0 },
    ];
    // on benches, desks and crates, where someone would have laid them
    const guns: Ship["guns"] = [
        { gun: "ithaca-m37", at: [-7.2, DECK + 1.02, 12.85] },
        { gun: "stg-44", at: [-6.3, DECK + 1.02, 12.85] },
        { gun: "m1911", at: [-5.4, DECK + 1.02, 12.85] },
        { gun: "stg-44", at: [6.4, up + 1.02, 10.1] },
        { gun: "ithaca-m37", at: [8, FLOOR + .42, -22] },
        { gun: "stg-44", at: [7.4, DECK + 1.02, -58] },
        { gun: "ithaca-m37", at: [12.4, FLOOR + 1.35, 45] },
    ];
    return shorten({
        size, vents, bow: BOW, stern: STERN,
        mesh: b.mesh.build(), solids: b.solids, pipes: b.pipes, props: b.props, containers, ladders, lamps,
        funnel: [0, DECK + 15.6, 51],
        captain: [{ at: [0, up, 7.6], yaw: 0 }, { at: [-3.9, up, 6.6], yaw: 0 }, { at: [5.8, up, 8.9], yaw: Math.PI }, { at: [-6.6, up, 7.4], yaw: Math.PI / 2 }],
        spawns: spawns.filter(walked), guns: guns.filter(walked),
        horn: [.95, up + 1.1, 6.62],
    });
}

// ---------------------------------------------------------------------- the hull

const range = (from: number, to: number, count: number) => Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);

/** Cuts the ship in slices along z, fine where it's round and at the edges of the holes. */
function slices(holes: Hole[]) {
    const cuts = new Set<number>([...range(BOW, SHOULDER, 38), ...range(SHOULDER, 50, 12), ...range(50, STERN, 9), ...INSIDE, ...holes.flatMap(([, , from, to]) => [from, to])]);
    const sorted = [...cuts].sort((a, b) => a - b);
    return sorted.slice(1).map((to, i) => [sorted[i], to] as const).filter(([a, b]) => b - a > .001);
}

function hull(b: Builder, holes: Hole[]) {
    // the skin: smooth from the stem to the transom, red below the waterline
    const zs = [...range(BOW, SHOULDER, 60), ...range(SHOULDER, 50, 10).slice(1), ...range(50, STERN, 14).slice(1)];
    for (const s of [-1, 1])
    {
        const strip = (low: number, high: number, rows: number, colour: string, out = 0) => b.mesh.add(skin(range(low, high, rows).map(y => zs.map((z): Point3 => {
            // the stem leans back below the deck, so each height has its own front
            const front = BOW + stemBack(y), at = Math.max(z, front);
            return [s * (hullWidth(at, y) + out), y, at];
        })), colour));
        strip(KEEL, 1.1, 5, PAINT.red);
        strip(1.1, 1.35, 1, PAINT.white, .004);
        strip(1.35, DECK, 8, PAINT.hull);
    }
    b.mesh.add(ball(PAINT.red, [0, -2.6, BOW + 6], [2, 2.5, 6.5], 32));

    for (const [z0, z1] of slices(holes))
    {
        // leaning sides: two boxes, one at the water and one at the deck
        const inside = z0 >= INSIDE[0] && z1 <= INSIDE[1], middle = (z0 + z1) / 2;
        const lean = hullWidth(middle, 4), wide = hullWidth(middle), inner = inside ? hullWidth(middle, FLOOR) - WALL : 0;
        for (const s of [-1, 1])
        {
            const solid = (side: number, low: number, high: number) => { if (side > inner) b.solids.push({ min: [Math.min(s * inner, s * side), low, z0], max: [Math.max(s * inner, s * side), high, z1], surface: "metal" }); };
            solid(hullWidth(middle, 1), KEEL, 3);
            solid(lean, 3, 6.4);
            solid(wide, 6.4, DECK);
        }
    }
    const inner = range(INSIDE[0], INSIDE[1], 60);
    for (const s of [-1, 1]) b.mesh.add(skin([FLOOR, CEILING].map(y => inner.map((z): Point3 => [s * (hullWidth(z, FLOOR) - WALL), y, z])), PAINT.inner));

    // the flat stern
    const w = hullWidth(STERN);
    for (const [low, high, colour] of [[KEEL, 1.1, PAINT.red], [1.1, 1.35, PAINT.white], [1.35, DECK, PAINT.hull]] as const) b.mesh.quad([-w, low, STERN], [w, low, STERN], [w, high, STERN], [-w, high, STERN], colour);
}

/** Where the stem is at height `y`, metres behind the bow at deck height. */
const stemBack = (y: number) => { const back = (DECK - Math.max(y, 0)) * RAKE; return back / (1 + back / (SHOULDER - BOW)); };

/** The main deck with its holes, and the floor under it. */
function decks(b: Builder, open: Hole[]) {
    for (const [z0, z1] of slices(open))
    {
        const w0 = hullWidth(z0), w1 = hullWidth(z1), side = hullWidth((z0 + z1) / 2);
        const holes = open.filter(([, , from, to]) => z0 >= from - .001 && z1 <= to + .001).sort((a, c) => a[0] - c[0]);

        // strips between the holes, the outer ends follow the hull
        let left: [number, number, number] = [-w0, -w1, -side];
        const strips: [typeof left, typeof left][] = [];
        for (const [from, to] of holes)
        {
            strips.push([left, [from, from, from]]);
            left = [to, to, to];
        }
        strips.push([left, [w0, w1, side]]);
        for (const [[a0, a1, a], [c0, c1, c]] of strips)
        {
            b.mesh.quad([a0, DECK, z0], [a1, DECK, z1], [c1, DECK, z1], [c0, DECK, z0], PAINT.deck);
            b.mesh.quad([a0, CEILING, z0], [c0, CEILING, z0], [c1, CEILING, z1], [a1, CEILING, z1], PAINT.inner);
            b.solids.push({ min: [a, CEILING, z0], max: [c, DECK, z1], surface: "metal" });
        }

        if (z0 < INSIDE[0] - .001 || z1 > INSIDE[1] + .001) continue;
        const f0 = hullWidth(z0, FLOOR), f1 = hullWidth(z1, FLOOR);
        b.mesh.quad([-f0, FLOOR, z0], [-f1, FLOOR, z1], [f1, FLOOR, z1], [f0, FLOOR, z0], PAINT.floor);
        b.solids.push({ min: [-side, FLOOR - 1, z0], max: [side, FLOOR, z1], surface: "metal" });
    }
    // the ends of the hollow part
    for (const z of INSIDE)
    {
        const w = hullWidth(z, FLOOR) - WALL;
        b.box(PAINT.inner, [-w, FLOOR, z - .02], [w, CEILING, z + .02], { only: "mesh" });
    }
    if (!open.length) return;
    b.stairs(PAINT.yellow, [0, FLOOR, -57.2], [0, DECK, -64.8], 1.9).stairs(PAINT.yellow, [9, FLOOR, 55.4], [9, DECK, 47.8], 1.7);
    for (const hole of open) edge(b, hole, hole === HATCH ? .5 : .06, hole === HATCH ? "#8e2a47" : PAINT.dark);
    for (const [x0, x1, z0, z1] of STAIRS) b.railing(PAINT.yellow, [x0 - .1, DECK, z0], [x0 - .1, DECK, z1]).railing(PAINT.yellow, [x1 + .1, DECK, z0], [x1 + .1, DECK, z1]).railing(PAINT.yellow, [x0 - .1, DECK, z1 + .1], [x1 + .1, DECK, z1 + .1]);
}

/** A steel lip round a hole. */
function edge(b: Builder, [x0, x1, z0, z1]: Hole, height: number, colour: string) {
    const t = .14, low = CEILING, high = DECK + height;
    b.box(colour, [x0 - t, low, z1], [x1 + t, high, z1 + t]).box(colour, [x0 - t, low, z0], [x0, high, z1]).box(colour, [x1, low, z0], [x1 + t, high, z1]);
    b.box(colour, [x0 - t, low, z0 - t], [x1 + t, height > .3 ? high : DECK, z0]);
}

/** Shut for good: a steel lid with dogs where the stairs would go down. */
function cover(b: Builder, [x0, x1, z0, z1]: Hole) {
    b.box("#8e2a47", [x0 - .1, DECK, z0], [x1 + .1, DECK + .4, z1]);
    for (let z = z0 + .7; z < z1; z += 1.3) b.mesh.box("#a83656", { at: [(x0 + x1) / 2, DECK + .42, z], scale: [x1 - x0 + .24, .06, .12] });
    for (const x of [x0 - .1, x1 + .1]) for (let z = z0 + .6; z < z1; z += 1.7) b.mesh.box(PAINT.yellow, { at: [x, DECK + .3, z], scale: [.1, .14, .1] });
}

/** An old cowl ventilator: a pipe that bends into a wide mouth, red inside. */
function cowl(b: Builder, vents: Point3[], x: number, y: number, z: number, high: number, way: number) {
    const top = y + high, r = .24, mouth: Point3 = [x, top + .34, z + way * .5];
    b.drum(PAINT.white, [x, y, z], [x, top, z], r, 24).mesh.add(tube("#cfd4d1", [x, y, z], [x, y + .08, z], r + .07, r + .07, 24)).add(ball(PAINT.white, [x, top + .06, z], [r + .03, .3, r + .05], 24));
    b.mesh.add(tube(PAINT.white, [x, top + .08, z - way * .04], mouth, r + .02, .46, 28)).add(tube("#8d2f28", [x, top + .1, z], [x, top + .345, z + way * .507], r - .04, .43, 28)).add(disc("#2a1513", [x, top + .25, z + way * .31], [0, .4, way * .9], .345, 24));
    b.mesh.add(tube("#cfd4d1", [x, top + .325, z + way * .478], mouth, .475, .475, 28));
    vents.push(mouth);
}

/** The open hatch in the third bay: a cover half over it, a ladder down. */
function hatch(b: Builder, ladders: Ladder[]) {
    const [x0, x1, , z1] = HATCH;
    b.box("#8e2a47", [x0 - .1, DECK + .5, z1 - 3.4], [x1 + .1, DECK + .85, z1 + .3]);
    for (let x = x0 + .6; x < x1; x += 1.2) b.mesh.box("#a83656", { at: [x, DECK + .88, z1 - 1.55], scale: [.12, .06, 3.6] });
    b.rungs(PAINT.yellow, 0, -25.92, FLOOR, DECK + .5, 0);
    ladders.push({ x: 0, z: -25.55, bottom: FLOOR, top: DECK + .45, yaw: 0, exit: [0, DECK, -26.75] });
}

/** Along the edge of the deck, with gaps at the boarding ladders. The bow has a high white bulwark. */
function rails(b: Builder) {
    const front = -52, stops = [front, ...boardings().filter(z => z > front).flatMap(z => [z - .65, z + .65]), STERN - .15];
    for (const s of [-1, 1])
    {
        for (let i = 0; i < stops.length; i += 2) for (let z = stops[i]; z < stops[i + 1] - .01;)
        {
            const curved = z < SHOULDER || z >= 50, next = Math.min(stops[i + 1], curved ? z + 2 : Math.min(z + 7.5, 50));
            b.railing(PAINT.rail, [s * (hullWidth(z) - .14), DECK, z], [s * (hullWidth(next) - .14), DECK, next]);
            z = next;
        }
        const zs = range(BOW, front, 40), gap = (z: number) => Math.abs(z - BOARDING[0]) < .7, high = 1.5;
        // it leans out a little, like the hull below it
        const side = (z: number, up: number, off = 0): Point3 => [s * Math.max(0, hullWidth(z) - off), DECK + up, z];
        const runs = [zs.filter(z => z < BOARDING[0] - .7), zs.filter(z => z > BOARDING[0] + .7)];
        for (const run of runs)
        {
            b.mesh.add(skin([0, high].map(up => run.map(z => side(z, up))), PAINT.white)).add(skin([0, high].map(up => run.map(z => side(z, up, .1))), PAINT.white)).add(skin([0, .1].map(off => run.map(z => side(z, high, off))), PAINT.white));
            for (const z of run) if (hullWidth(z) > 1) b.mesh.box(PAINT.white, { at: [s * (hullWidth(z) - .28), DECK + .6, z], scale: [.36, 1.2, .04] });
        }
        zs.slice(1).forEach((to, i) => {
            const from = zs[i], w0 = hullWidth(from), w1 = hullWidth(to), middle = (from + to) / 2;
            if (gap(middle)) return;
            const length = Math.hypot(w1 - w0, to - from), x = s * ((w0 + w1) / 2 - .08);
            b.solids.push({ min: [x - .1, DECK, middle - length / 2], max: [x + .1, DECK + high, middle + length / 2], yaw: Math.atan2(s * (w1 - w0), to - from), surface: "metal" });
        });
    }
    const w = hullWidth(STERN) - .14;
    b.railing(PAINT.rail, [-w, DECK, STERN - .15], [w, DECK, STERN - .15]);
}

function boarding(b: Builder, ladders: Ladder[]) {
    for (const z of boardings()) for (const s of [-1, 1])
    {
        const w = hullWidth(z), yaw = s * Math.PI / 2;
        b.rungs(PAINT.yellow, s * (w + .1), z, -1.6, DECK + .1, yaw);
        ladders.push({ x: s * (w + .42), z, bottom: -1.7, top: DECK + .05, yaw, exit: [s * (w - .9), DECK, z] });
        // yellow bars beside it, something to look for from the water
        if (z > SHOULDER && z < 50) for (const e of [-.6, .6]) b.mesh.box(PAINT.yellow, { at: [s * (w + .01), 5, z + e], scale: [.03, 7.2, .16] });
    }
}

// ---------------------------------------------------------------------- on deck

function foredeck(b: Builder, ladders: Ladder[], vents: Point3[]) {
    const steel = of("bare", "#8b9092"), rubber = of("rubber", "#2a2f31");
    // the breakwater in front of the cargo, with its ribs
    b.wall(PAINT.white, [-12.6, DECK, -56.9], [12.6, DECK + 2.4, -56.75], [[-6.4, -4.8, 0, 2.1], [4.8, 6.4, 0, 2.1]]);
    for (let x = -12; x <= 12; x += 1.5) if (Math.abs(Math.abs(x) - 5.6) > 1) b.mesh.box(PAINT.white, { at: [x, DECK + 1, -56.45], scale: [.06, 2, .6] });
    for (const s of [-1, 1])
    {
        // windlass: two drums on a shaft, a gear box, and the chain to the hawse pipe
        const x = s * 4.6, z = -69;
        b.box("#3f5a50", [x - 1.9, DECK, z - .8], [x + 1.9, DECK + .3, z + .8]).box("#4f7668", [x - .35, DECK + .3, z - .7], [x + .35, DECK + 1.7, z + .7]);
        for (const e of [-1, 1])
        {
            b.drum(steel, [x + e * .55, DECK + 1, z], [x + e * 1.6, DECK + 1, z], .42, 28).drum("#4f7668", [x + e * .5, DECK + 1, z], [x + e * .58, DECK + 1, z], .72, 32, false).drum("#4f7668", [x + e * 1.6, DECK + 1, z], [x + e * 1.68, DECK + 1, z], .72, 32, false);
            for (let i = 0; i < 7; i++) b.mesh.add(tube(of("wood", "#b7a377"), [x + e * (.66 + i * .135), DECK + 1, z], [x + e * (.76 + i * .135), DECK + 1, z], .5, .5, 24));
        }
        for (let i = 0; i < 16; i++) b.mesh.box(rubber, { at: [x + s * .2 * i * .1, DECK + .55 - Math.min(.45, i * .06), z - 1 - i * .2], scale: i % 2 ? [.06, .15, .24] : [.15, .06, .24] });
        b.drum(steel, [x + s * .3, DECK, z - 4.4], [x + s * .3, DECK + .16, z - 4.4], .42, 24, false);
        for (const [bx, bz] of [[s * 8.6, -63], [s * 6.2, -73.4], [s * 11, -59.6]]) bollards(b, bx, bz);
        // the anchor in its pocket
        const w = hullWidth(-71, 5.5);
        b.mesh.add(ball(rubber, [s * w, 5.6, -71], [.5, .8, .8], 20));
        b.bar(rubber, [s * (w + .3), 5.8, -71], [s * (w + .5), 3.6, -71], .14, 12).mesh.box(rubber, { at: [s * (w + .45), 3.6, -71], scale: [.3, .5, 1.9] });
    }
    // the foremast with its ladder, platform and light
    b.bar(PAINT.white, [0, DECK, -75], [0, DECK + 9, -75], .3, 20, .18);
    b.solids.push({ min: [-.26, DECK, -75.26], max: [.26, DECK + 9, -74.74], surface: "metal" });
    b.box(of("chequer", "#878d8e"), [-1.1, DECK + 5.9, -76], [1.1, DECK + 6, -74]).railing(PAINT.rail, [-1.1, DECK + 6, -76], [1.1, DECK + 6, -76]).railing(PAINT.rail, [-1.1, DECK + 6, -76], [-1.1, DECK + 6, -74]).railing(PAINT.rail, [1.1, DECK + 6, -76], [1.1, DECK + 6, -74]);
    b.rungs(PAINT.yellow, 0, -73.95, DECK, DECK + 6.1, 0);
    ladders.push({ x: 0, z: -73.6, bottom: DECK, top: DECK + 6, yaw: 0, exit: [.7, DECK + 6, -74.5] });
    b.bar(PAINT.white, [-1.6, DECK + 7.8, -75], [1.6, DECK + 7.8, -75], .05, 10);
    for (const [x, z] of [[-9.6, -58], [-9, -58.4], [9.2, -58.2]]) b.prop("barrel-red", [x, DECK, z], x);
    b.prop("crate", [7.4, DECK, -58], .1).prop("crate", [7.4, DECK + .46, -58], .1).prop("ammo-crate", [-7.4, DECK, -58.2], .2);
    for (const x of [-3.4, 3.4]) cowl(b, vents, x, DECK, -61, 1.5, -1);
    // vents like mushrooms
    for (const [x, z] of [[-3, -77], [3, -77]]) b.drum(PAINT.white, [x, DECK, z], [x, DECK + .9, z], .22, 20).mesh.add(ball(PAINT.white, [x, DECK + .95, z], [.44, .2, .44], 24));
}

function bollards(b: Builder, x: number, z: number) {
    b.box("#3d4a50", [x - .4, DECK, z - .9], [x + .4, DECK + .08, z + .9], { only: "mesh" });
    for (const e of [-.5, .5]) b.drum("#2c3438", [x, DECK, z + e], [x, DECK + .75, z + e], .22, 24).drum("#2c3438", [x, DECK + .7, z + e], [x, DECK + .8, z + e], .29, 24, false);
}

function aftdeck(b: Builder, vents: Point3[]) {
    // engine casing with louvres, the funnel on top
    b.box(PAINT.white, [-5, DECK, 47], [5, DECK + 9, 55]).box("#cfd4d1", [-5.2, DECK + 9, 46.8], [5.2, DECK + 9.2, 55.2]);
    for (const s of [-1, 1]) for (const z of [49, 53]) for (let i = 0; i < 9; i++) b.mesh.box("#aab1ae", { at: [s * 5.03, DECK + 3 + i * .22, z], scale: [.1, .15, 2.4], roll: s * .5 });
    for (const x of [-3, 0, 3]) b.mesh.box("#aeb5b3", { at: [x, DECK + 6.4, 46.98], scale: [.9, .9, .08] }).box(of("glass", "#1c2a31"), { at: [x, DECK + 6.4, 46.96], scale: [.7, .7, .08] });
    b.mesh.box(PAINT.dark, { at: [3.6, DECK + 1.05, 46.98], scale: [1, 2.1, .06] });
    const oval = (y: number, w: number, d: number) => Array.from({ length: 41 }, (_, i): Point3 => { const a = i % 40 / 40 * Math.PI * 2; return [Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** .6 * w, y, 51 + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** .6 * d]; });
    const base = DECK + 9.2;
    for (const [low, high, colour] of [[0, 2, "#b0165c"], [2, 3.4, PAINT.white], [3.4, 5.4, "#b0165c"], [5.4, 5.9, "#23282b"]] as const) b.mesh.add(skin([oval(base + low, 2.8 - low * .04, 3.3 - low * .04), oval(base + high, 2.8 - high * .04, 3.3 - high * .04)], colour));
    b.mesh.box("#15181a", { at: [0, base + 5.6, 51], scale: [4.4, .1, 5.2] });
    for (const [x, z, r] of [[-.9, 50, .5], [.9, 50, .4], [0, 52, .6]] as const) b.bar("#3a4043", [x, base + 5.4, z], [x, base + 6.6, z], r, 24);

    for (const s of [-1, 1]) { cowl(b, vents, s * 4.2, DECK + 9.2, 48, 1.3, -1); cowl(b, vents, s * 3.4, DECK, 56.4, 1.7, 1); }

    // mooring winches and stores
    for (const s of [-1, 1])
    {
        const x = s * 5.4, z = 62.5;
        b.box("#3f5a50", [x - 1.7, DECK, z - .7], [x + 1.7, DECK + .25, z + .7]);
        b.drum(of("bare", "#8b9092"), [x - 1.2, DECK + .9, z], [x + 1.2, DECK + .9, z], .4, 28);
        for (let i = 0; i < 14; i++) b.mesh.add(tube(of("wood", "#b7a377"), [x - 1.1 + i * .155, DECK + .9, z], [x - .99 + i * .155, DECK + .9, z], .5, .5, 24));
        for (const e of [-1.25, 1.25]) b.drum("#4f7668", [x + e - .04, DECK + .9, z], [x + e + .04, DECK + .9, z], .7, 32, false);
        bollards(b, s * 11.6, 59); bollards(b, s * 9.6, 65.4);
    }
    b.crate(-7.4, DECK, 48.4).crate(-7.4, DECK, 49.8, 1.6).crate(-7.4, DECK + 1.6, 49.8, 1);
    for (const [x, z] of [[-9.8, 57], [-10.4, 57.3], [-10, 57.9]]) b.prop("barrel-blue", [x, DECK, z], x * z);
    b.prop("gas-bottle", [6, DECK, 47.6]).prop("gas-bottle", [6, DECK, 48.1], 1).prop("propane", [6, DECK, 48.6], 2).prop("barrel-red", [-1, DECK, 57.4]).prop("barrel-red", [-1.7, DECK, 57.2], 2);
}

/** Overhead in the side passages, along the walls below, up the casing. */
function pipes(b: Builder, closed: boolean) {
    const over = DECK + 2.12;
    for (const s of [-1, 1])
    {
        b.pipe([s * 13.1, over, -40.4], [s * 13.1, over, .6], .11, s > 0 ? "steam" : "gas").pipe([s * 13.4, over, -40.4], [s * 13.4, over, .6], .07, "water");
        b.pipe([s * 13.1, over, 15.9], [s * 13.1, over, 42.5], .11, s > 0 ? "gas" : "steam").pipe([s * 13.4, over, 15.9], [s * 13.4, over, 42.5], .07, "water");
        if (!closed) b.pipe([s * 14.9, 6.6, -30], [s * 14.9, 6.6, 46], .17, s > 0 ? "steam" : "gas").pipe([s * 14.9, 6.1, -30], [s * 14.9, 6.1, 46], .1, "water").pipe([s * 14.9, 3.2, 5], [s * 14.9, 3.2, 46], .13, "steam");
        b.pipe([s * 4.4, DECK, 46.8], [s * 4.4, DECK + 9, 46.8], .12, "steam");
        for (let z = -38; z < 42; z += 8) if (!(z > 1 && z < 15.5)) b.mesh.box(PAINT.dark, { at: [s * 13.25, over + .2, z], scale: [.6, .05, .08] });
    }
    if (closed) return;
    for (const z of [-50, -29, 6, 41]) b.pipe([-12, CEILING - .62, z], [12, CEILING - .62, z], .13, z % 2 ? "steam" : "gas");
    for (const x of [-6.6, 6.6]) b.pipe([x, CEILING - .85, 5], [x, CEILING - .85, 44], .2, x > 0 ? "steam" : "gas");
    for (const z of [11, 15.5, 24.5]) b.pipe([11.6, FLOOR + 5, z], [11.6, CEILING, z], .14, "steam");
}
