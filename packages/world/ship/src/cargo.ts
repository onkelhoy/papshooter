import type { Ladder, Point3 } from "@web-shooter/mover";

import type { Builder } from "./builder";
import { dress, HEIGHT, LENGTH, PITCH_X, PITCH_Y, WIDTH } from "./container";
import { DECK, FLOOR, gone, moved } from "./hull";
import { of } from "./materials";
import type { Container } from "./types";

/** How many high per column from port to starboard, minus: you can run through the lowest one. */
type Bay = { z: number; stacks: number[] };
/** The outer columns stand one level up, on posts: the side passage runs under them. */
const BAYS: Bay[] = [
    { z: -48.8, stacks: [0, 2, 3, 3, 1, 0, -3, 3, 4, 3, 2, 0] },
    { z: -34.4, stacks: [4, 4, 0, 5, 5, -5, 4, 5, 0, 5, 2, 5] },
    { z: -20, stacks: [5, 5, -5, 6, 0, 0, 0, 0, 6, -4, 5, 5] },
    { z: -5.6, stacks: [6, 6, 2, 0, 6, 7, -6, 6, 0, 4, 6, 6] },
    { z: 22, stacks: [6, 7, 6, 0, 7, -7, 7, 6, 4, 0, 6, 6] },
    { z: 36.4, stacks: [5, 5, 0, 6, 2, 6, 6, -5, 6, 4, 0, 5] },
];
/** Lashing bridges between the bays: z, and the heights of their gangways in containers. */
const LASHINGS: [number, number[]][] = [[-41.6, [2]], [-27.2, [2, 4]], [-12.8, [2]], [29.2, [2, 4]], [43.6, [2]]];

const column = (index: number) => (index - 5.5) * PITCH_X;
const outer = (index: number) => index === 0 || index === 11;
const FRAME = "#8e2a47", GALV = of("bare", "#a4a9aa"), TREAD = of("chequer", "#878d8e");

/** Containers on deck, in towers, with the steel that holds them. */
export function cargo(b: Builder, containers: Container[], ladders: Ladder[]) {
    BAYS.forEach(({ z, stacks }, bay) => stacks.forEach((high, index) => {
        const count = Math.abs(high), x = column(index), foot = outer(index) ? 1 : 0;
        if (count <= foot) return;
        for (let level = foot; level < count; level++)
        {
            const seed = bay * 97 + index * 13 + level * 5.3, tunnel = high < 0 && level === 0;
            // now and then two twenties instead of a forty
            const pair = !tunnel && Math.sin(seed * 9.1) > .72;
            for (const offset of pair ? [-3.06, 3.06] : [0]) containers.push({ at: [x, DECK + level * PITCH_Y, z + offset], kind: tunnel ? "tunnel" : pair ? "twenty" : "forty", ...dress(seed + offset) });
        }
        const hx = WIDTH / 2, hz = LENGTH.forty / 2, top = DECK + (count - 1) * PITCH_Y + HEIGHT;
        const solid = (min: Point3, max: Point3) => b.solids.push({ min, max, surface: "container" });
        let from = DECK + foot * PITCH_Y;
        if (high < 0)
        {
            for (const s of [-1, 1]) solid([s > 0 ? x + hx - .1 : x - hx, DECK, z - hz], [s > 0 ? x + hx : x - hx + .1, DECK + HEIGHT, z + hz]);
            solid([x - hx, DECK, z - hz], [x + hx, DECK + .15, z + hz]);
            from = DECK + HEIGHT - .1;
        }
        solid([x - hx, from, z - hz], [x + hx, top, z + hz]);

        if (!foot) return;
        // posts and a beam that carry the outer column
        const side = Math.sign(x);
        for (const e of [-1, 0, 1]) for (const px of [side * 15.1, side * 12.72])
        {
            b.box(FRAME, [px - .11, DECK, z + e * (hz - .2) - .11], [px + .11, DECK + PITCH_Y - .02, z + e * (hz - .2) + .11]);
        }
        for (const px of [side * 15.1, side * 12.72]) b.box(FRAME, [px - .1, DECK + PITCH_Y - .24, z - hz], [px + .1, DECK + PITCH_Y - .01, z + hz], { only: "mesh" });
    }));

    for (const [z, levels] of LASHINGS) lashing(b, ladders, z, levels);
    coamings(b);
    for (const [x, z] of [[-1.26, -55.8], [6.3, -41.4], [-8.8, 14.9], [3.2, 45.2], [-3.8, 45.5], [8.82, -13]]) b.crate(x, DECK, z);
    b.crate(-1.26, DECK, -54.2, 1).crate(-2.6, DECK, -55.9, 1.6).crate(4.6, DECK, 45.4, 1.6);
}

/** Height of the stack beside a lashing bridge, `side` -1 is the bay toward the bow. */
function beside(z: number, side: number, index: number) {
    const here = moved(z, DECK), bay = BAYS.find(entry => !gone(entry.z, DECK) && Math.abs(moved(entry.z, DECK) - (here + side * 7.2)) < 1.5);
    const count = Math.abs(bay?.stacks[index] ?? 0);
    return count <= (outer(index) ? 1 : 0) ? 0 : count * PITCH_Y;
}

/** The steel frame across the ship between two bays: posts, gangways to step onto the cargo from, and the rods that hold it. */
function lashing(b: Builder, ladders: Ladder[], z: number, levels: number[]) {
    const half = .98, top = DECK + levels[levels.length - 1] * PITCH_Y, wide = 12.35;
    for (let k = -5; k <= 5; k += 2) for (const s of [-1, 1])
    {
        const x = k * PITCH_X;
        if (Math.abs(x) > wide + .3) continue;
        b.box(FRAME, [x - .09, DECK, z + s * half - .09], [x + .09, top, z + s * half + .09]);
    }
    for (const s of [-1, 1]) for (const e of [-1, 1]) b.box(FRAME, [s * 12.1 - .09, DECK, z + e * half - .09], [s * 12.1 + .09, top, z + e * half + .09]);

    levels.forEach((level, step) => {
        const y = DECK + level * PITCH_Y;
        b.box(TREAD, [-wide, y - .06, z - half], [wide, y, z + half]);
        for (const s of [-1, 1])
        {
            b.box(FRAME, [-wide, y - .3, z + s * half - .06], [wide, y - .02, z + s * half + .06], { only: "mesh" });
            // open where you can step over, a rail where there's nothing to step on
            for (let index = 1; index < 11; index++)
            {
                const gap = y - DECK - beside(z, s, index);
                if (gap > .5) b.railing(GALV, [column(index) - PITCH_X / 2, y, z + s * half], [column(index) + PITCH_X / 2, y, z + s * half]);
            }
        }
        // up on one side of the ship, the next one on the other side
        const s = step % 2 ? -1 : 1, from = step ? DECK + levels[step - 1] * PITCH_Y : DECK, x = s * wide;
        const at = step ? x - s * .9 : x;
        if (!step)
        {
            b.rungs("#e0a51c", at + s * .06, z, DECK, y + .1, s * Math.PI / 2);
            ladders.push({ x: at + s * .4, z, bottom: DECK, top: y, yaw: s * Math.PI / 2, exit: [at - s * .7, y, z] });
            b.rungs("#e0a51c", -at - s * .06, z, DECK, y + .1, -s * Math.PI / 2);
            ladders.push({ x: -at - s * .4, z, bottom: DECK, top: y, yaw: -s * Math.PI / 2, exit: [-at + s * .7, y, z] });
        }
        else
        {
            // on the end face, over the edge of the lower gangway
            b.box(TREAD, [Math.min(x, x + s * 1.1), from - .06, z - half], [Math.max(x, x + s * 1.1), from, z + half]);
            b.railing(GALV, [x + s * 1.1, from, z - half], [x + s * 1.1, from, z + half]);
            b.rungs("#e0a51c", x + s * .06, z, from, y + .1, s * Math.PI / 2);
            ladders.push({ x: x + s * .4, z, bottom: from, top: y, yaw: s * Math.PI / 2, exit: [x - s * .7, y, z] });
        }
    });

    // crossed rods up to the second container
    for (let index = 1; index < 11; index++) for (const s of [-1, 1])
    {
        if (beside(z, s, index) < PITCH_Y * 2) continue;
        const x = column(index), out = z + s * (half + .06);
        b.bar(GALV, [x - 1.05, DECK + .1, out], [x + 1.05, DECK + PITCH_Y + .1, out], .014, 5).bar(GALV, [x + 1.05, DECK + .1, out], [x - 1.05, DECK + PITCH_Y + .1, out], .014, 5);
        for (const e of [-1, 1]) b.bar(GALV, [x + e * 1.05, DECK + .1, out], [x + e * .8, DECK + .42, out], .026, 6);
    }
}

/** Low steel edges the stacks stand between, and the twist locks under them. */
function coamings(b: Builder) {
    for (const { z, stacks } of BAYS) stacks.forEach((high, index) => {
        if (high || outer(index)) return;
        for (const s of [-1, 1]) b.mesh.box("#6b7072", { at: [column(index), DECK + .015, z + s * 5.8], scale: [2.2, .03, .25] });
    });
}

/** What's in the hold: two high, in the guides that keep them straight. */
export function holdCargo(b: Builder, containers: Container[]) {
    const bays: [number, number[]][] = [[-47.6, [0, 0, 2, 0, 1, 0, 0, 2, 0, 2, 0, 0]], [-33.2, [2, 0, 2, 1, 0, 0, 0, 2, -2, 0, 2, 0]], [-6.2, [0, 2, 0, 2, 2, 0, 0, -1, 2, 0, 1, 2]]];
    for (const [z, stacks] of bays) stacks.forEach((high, index) => {
        const count = Math.abs(high), x = column(index), hx = WIDTH / 2, hz = LENGTH.forty / 2;
        if (!count) return;
        for (let level = 0; level < count; level++) containers.push({ at: [x, FLOOR + level * PITCH_Y, z], kind: high < 0 && !level ? "tunnel" : "forty", ...dress(index * 7.7 + level * 3 + z) });
        const solid = (min: Point3, max: Point3) => b.solids.push({ min, max, surface: "container" });
        if (high < 0)
        {
            for (const s of [-1, 1]) solid([s > 0 ? x + hx - .1 : x - hx, FLOOR, z - hz], [s > 0 ? x + hx : x - hx + .1, FLOOR + HEIGHT, z + hz]);
            solid([x - hx, FLOOR, z - hz], [x + hx, FLOOR + .15, z + hz]);
        }
        solid([x - hx, high < 0 ? FLOOR + HEIGHT - .1 : FLOOR, z - hz], [x + hx, FLOOR + (count - 1) * PITCH_Y + HEIGHT, z + hz]);
        for (const e of [-1, 1]) for (const s of [-1, 1]) b.box("#c98a1c", [x + s * 1.26 - .04, FLOOR, z + e * (hz + .1) - .06], [x + s * 1.26 + .04, DECK - .4, z + e * (hz + .1) + .06], { only: "mesh" });
    });
}
