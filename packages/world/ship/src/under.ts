import type { Point3 } from "@web-shooter/mover";

import type { Builder } from "./builder";
import { BULKHEAD, CEILING, FLOOR, hullWidth, INSIDE, WALL } from "./hull";
import { of } from "./materials";
import { ball, disc, tube } from "./shapes";
import type { Lamp } from "./types";

const FRAME = "#a9b2ad", GREEN = "#4f7668", STEEL = of("bare", "#9ba1a3"), TREAD = of("chequer", "#858c8e"), YELLOW = "#e0a51c";

/** There's a frame every three metres, with a beam under the ceiling except over the hatch and the stairs. */
const FIRST = INSIDE[0] + 2;
const beamless = (z: number) => (z > -27.2 && z < -12.8) || (z > -65.4 && z < -56) || (z > 47 && z < 56.5);
/** A plain bulb on a cord, it swings with the ship. Tied to the nearest beam, or to the ceiling. */
function bulb(lamps: Lamp[], x: number, near: number, radius: number) {
    const frame = FIRST + Math.round((near - FIRST) / 3) * 3, loose = beamless(frame);
    lamps.push({ at: [x, loose ? CEILING : CEILING - .4, loose ? near : frame], colour: [1, .78, .5], radius, cord: loose ? 2 : 1.6 });
}

/** Frames, beams and lights along the hold and the engine room. */
export function ribs(b: Builder, lamps: Lamp[]) {
    for (let z = FIRST; z < INSIDE[1]; z += 3)
    {
        const w = Math.min(hullWidth(z, FLOOR), hullWidth(z - .2, FLOOR)) - WALL;
        for (const s of [-1, 1])
        {
            b.mesh.box(FRAME, { at: [s * (w - .14), (FLOOR + CEILING) / 2, z], scale: [.28, CEILING - FLOOR, .09] }).box(FRAME, { at: [s * (w - .29), (FLOOR + CEILING) / 2, z], scale: [.03, CEILING - FLOOR, .22] });
        }
        if (beamless(z)) continue;
        b.mesh.box(FRAME, { at: [0, CEILING - .2, z], scale: [w * 2, .4, .05] }).box(FRAME, { at: [0, CEILING - .4, z], scale: [w * 2, .04, .22] });
    }
    for (const z of [-58, -46, -33, -8, 0]) for (const x of [-10, 0, 10])
    {
        if (Math.abs(x) >= hullWidth(z, FLOOR) - 2) continue;
        if (x) light(b, lamps, [x, CEILING - .55, z]);
        // not in the opening of the stairs
        else bulb(lamps, x, z === -58 ? -55 : z, 16);
    }
    for (const x of [-11, 11]) light(b, lamps, [x, CEILING - .55, -20]);
    for (const z of [7, 16, 27, 37, 47]) for (const x of [-9.5, z === 47 ? 6 : 9.5]) light(b, lamps, [x, CEILING - .55, z]);
    for (const [x, z] of [[-6, 8], [6, 23], [-6, 35], [0, 47], [5, 53]]) bulb(lamps, x, z, 14);
}

function light(b: Builder, lamps: Lamp[], [x, y, z]: Point3) {
    b.mesh.box("#c9cecb", { at: [x, y + .06, z], scale: [.34, .09, 1.7] });
    for (const s of [-.6, .6]) b.bar(FRAME, [x, y + .08, z + s], [x, CEILING, z + s], .012, 6);
    for (const s of [-.08, .08]) b.mesh.add(tube(of("glow", "#f4fbff"), [x + s, y, z - .75], [x + s, y, z + .75], .025, .025, 8));
    lamps.push({ at: [x, y - .2, z], colour: [.92, .97, 1], radius: 15 });
}

export function bulkhead(b: Builder) {
    const w = hullWidth(BULKHEAD, FLOOR) - WALL, z = BULKHEAD;
    b.wall(FRAME, [-w, FLOOR, z], [w, CEILING, z + .2], [[-9.6, -8, 0, 2.3], [-1, 1, 0, 2.3], [8, 9.6, 0, 2.3]]);
    for (let x = -w + 1; x < w; x += 1.5) if (![-8.8, 0, 8.8].some(door => Math.abs(x - door) < 1.3)) b.mesh.box(FRAME, { at: [x, (FLOOR + CEILING) / 2, z - .1], scale: [.08, CEILING - FLOOR, .2] });
    // a yellow edge round the doors
    for (const x of [-8.8, 0, 8.8])
    {
        const half = x ? .8 : 1;
        for (const s of [-1, 1]) b.mesh.box(YELLOW, { at: [x + s * (half + .05), FLOOR + 1.15, z + .1], scale: [.1, 2.4, .32] });
        b.mesh.box(YELLOW, { at: [x, FLOOR + 2.35, z + .1], scale: [half * 2 + .2, .1, .32] });
    }
}

/** The main engine, two storeys high, with gangways round it, generators, tanks and the control room. */
export function engineRoom(b: Builder) {
    const y = FLOOR, z0 = 14, z1 = 38;
    b.box("#3f5a50", [-3.1, y, z0 - .5], [3.1, y + .8, z1 + .5]).box(GREEN, [-2.5, y + .8, z0], [2.5, y + 3.5, z1]).box("#5b8576", [-2.8, y + 3.4, z0 - .1], [2.8, y + 3.6, z1 + .1]);
    for (let z = z0 + 1.6; z < z1; z += 3)
    {
        // a cylinder with its cover, studs, valve and pipes, an inspection door below
        b.drum(GREEN, [0, y + 3.6, z], [0, y + 4.9, z], 1.05, 32).drum(STEEL, [0, y + 4.9, z], [0, y + 5.1, z], .85, 32, false).drum("#b9c2bc", [0, y + 5.1, z], [0, y + 5.75, z], .3, 20, false);
        for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; b.bar(STEEL, [Math.cos(a) * .72, y + 5.05, z + Math.sin(a) * .72], [Math.cos(a) * .72, y + 5.28, z + Math.sin(a) * .72], .05, 6); }
        b.bar("#c9ccc8", [.3, y + 5.45, z], [1.95, y + 5.3, z], .16, 14).bar(STEEL, [-.5, y + 4.95, z + .4], [-1.9, y + 4.2, z + .4], .06, 10);
        for (const s of [-1, 1])
        {
            b.mesh.box("#5b8576", { at: [s * 2.52, y + 1.9, z], scale: [.1, 1.4, 1.1] }).add(ball(STEEL, [s * 2.6, y + 1.9, z + .42], [.05, .05, .05], 8));
            for (const e of [-.42, .42]) for (const up of [1.35, 2.45]) b.mesh.add(ball(STEEL, [s * 2.58, y + up, z + e], [.045, .045, .045], 8));
        }
    }
    b.drum("#c9ccc8", [1.95, y + 5.3, z0], [1.95, y + 5.3, z1 - 1], .5, 24, false).drum(GREEN, [-2.05, y + 4.1, z0 + .3], [-2.05, y + 4.1, z1 - .3], .28, 18, false);
    b.mesh.add(ball("#b9c2bc", [1.9, y + 5.2, z1 + .1], [.95, .95, 1], 28));
    b.bar("#c9ccc8", [1.9, y + 5.8, z1 + .3], [1.9, CEILING, z1 + .3], .42, 20);
    // the shaft to the propeller, through the aft bulkhead
    b.drum(STEEL, [0, y + 1, z1 + .5], [0, y + 1, INSIDE[1]], .32, 24);
    for (const z of [43, 50]) b.box("#3f5a50", [-.6, y, z - .4], [.6, y + 1, z + .4]);

    // gangways halfway up, stairs at both ends
    const up = y + 3.6;
    for (const s of [-1, 1])
    {
        b.box(TREAD, [s > 0 ? 3.2 : -4.8, up - .06, z0 - 2], [s > 0 ? 4.8 : -3.2, up, z1 + 3]);
        for (let z = z0 - 2; z <= z1 + 3; z += 4.8) b.bar(YELLOW, [s * 4.7, y, z], [s * 4.7, up, z], .06, 10);
    }
    b.box(TREAD, [-3.2, up - .06, z1 + 1.5], [3.2, up, z1 + 3]).box(TREAD, [-3.2, up - .06, z0 - 2], [3.2, up, z0 - .8]);
    b.railing(YELLOW, [4.75, up, z0 - .6], [4.75, up, z1 + 3]).railing(YELLOW, [-4.75, up, z0 - 2], [-4.75, up, z1 + 1.4]).railing(YELLOW, [-3.2, up, z1 + 3], [4.75, up, z1 + 3]).railing(YELLOW, [-4.75, up, z0 - 2], [3.2, up, z0 - 2]);
    b.stairs(YELLOW, [4, y, z0 - 6.2], [4, up, z0 - 2], 1.2).stairs(YELLOW, [-4, y, z1 + 7.2], [-4, up, z1 + 3], 1.2);

    // three generators to port, on their beds
    for (const z of [12, 20, 28])
    {
        b.box("#2f6f8a", [-12.6, y + .4, z - 2.4], [-10.4, y + 1.9, z + 1.2]).box("#3d4a50", [-12.8, y, z - 2.6], [-10.2, y + .4, z + 2.8]);
        b.drum("#c98a1c", [-11.5, y + 1.15, z + 1.2], [-11.5, y + 1.15, z + 2.6], .75, 28);
        b.box("#3d4a50", [-12.1, y + .4, z + 1.35], [-10.9, y + .72, z + 2.45]);
        for (let i = 0; i < 6; i++) b.drum(STEEL, [-11.5, y + 1.9, z - 2.1 + i * .58], [-11.5, y + 2.2, z - 2.1 + i * .58], .2, 14, false);
        b.bar("#c9ccc8", [-12.3, y + 2.1, z - 2.2], [-12.3, y + 2.1, z + 1], .14, 14).bar("#c9ccc8", [-12.3, y + 2.1, z + 1], [-12.3, CEILING, z + 1], .14, 14);
    }
    // tanks standing to starboard, with bands and gauges
    for (const [z, colour] of [[11, "#c4cbc7"], [15.5, "#c4cbc7"], [20, "#d08a1a"], [24.5, "#c4cbc7"]] as const)
    {
        b.drum("#3d4a50", [11.6, y, z], [11.6, y + .16, z], 1.72, 40).drum(colour, [11.6, y + .1, z], [11.6, y + 4.6, z], 1.6, 40).mesh.add(ball(colour, [11.6, y + 4.6, z], [1.6, .5, 1.6], 40));
        for (const h of [1, 2.4, 3.8]) b.mesh.add(tube(STEEL, [11.6, y + h, z], [11.6, y + h + .09, z], 1.63, 1.63, 40));
        b.drum(STEEL, [9.98, y + 1.6, z], [9.9, y + 1.6, z], .14, 18, false).mesh.add(disc("#f0f2ee", [9.89, y + 1.6, z], [-1, 0, 0], .12, 18));
    }
    controlRoom(b, 6.9, 43.4);
    b.panel([-7.6, y, 48.6], Math.PI, 4.8, 2.1).panel([12.6, y, 50], -Math.PI / 2, 4, 2.1).panel([-5.2, y, 5.4], 0, 2.4, 2).panel([-14.6, y, 41], Math.PI / 2, 4, 2.1);
    b.picture(10, [-9.9, y + 2.7, 2.42], .6, .6).picture(11, [0, y + 2.75, 2.42], .7, .7).picture(13, [0, y + 2.75, 2.18], .7, .7, Math.PI);
    for (let i = 0; i < 7; i++)
    {
        const x = 7 + i * 1.02;
        b.box("#8f9a97", [x, y, 33.4], [x + .98, y + 2.1, 34.1]).mesh.box("#20282c", { at: [x + .5, y + 1.6, 33.38], scale: [.6, .34, .03] }).box(of("glow", i % 3 ? "#2f8f5a" : "#e0a51c"), { at: [x + .3, y + 1.2, 33.37], scale: [.06, .06, .03] });
        b.bar(of("rubber", "#1b1d1f"), [x + .78, y + .9, 33.34], [x + .78, y + 1.1, 33.34], .02, 6);
    }
    b.prop("desk", [-9, y, 36], Math.PI / 2).computer([-9.1, y + .79, 35.6], Math.PI / 2, 7).prop("tool-chest", [-9, y + .79, 36.6], 1.4).prop("tool-chest", [6.4, y, 30], .4);
    for (const [x, z] of [[-14, 33], [-13.3, 33.4], [-14, 34], [13.6, 38], [13, 38.5]]) b.prop(x < 0 ? "barrel-blue" : "barrel-red", [x, y, z], x * 3);
    b.prop("propane", [8.3, y, 40]).prop("propane", [8.8, y, 40.2], 1).prop("extinguisher", [-5.4, y + .9, BULKHEAD + .3]).prop("extinguisher", [5.4, y + .9, BULKHEAD + .3]);
    b.crate(12.4, y, 45).crate(12.4, y, 46.4).crate(-12, y, 44, 1.6).crate(7.2, y, 10.5, 1);
}

/** Where the engine is watched from: a booth with windows all round, clear of the shaft. `x` is its middle, `z` its front. */
function controlRoom(b: Builder, x: number, z: number) {
    const y = FLOOR, w = 3.6, deep = 3.6, high = 2.5, wall = "#8f9a97", t = .1, sill = 1, head = 2.1, back = z + deep;
    const panes: [number, number, number, number][] = [-3.4, -1.7, 0, 1.75].map(from => [x + from, x + from + 1.6, sill, head]);
    b.wall(wall, [x - w, y, z], [x + w, y + high, z + t], panes).wall(wall, [x - w, y, back - t], [x + w, y + high, back], [[x - 3.2, x - 1.9, 0, 2.15], [x - 1.4, x + .6, sill, head], [x + .9, x + 3.2, sill, head]]);
    for (const s of [-1, 1]) b.wall(wall, [s > 0 ? x + w - t : x - w, y, z + t], [s > 0 ? x + w : x - w + t, y + high, back - t], [[z + .4, z + 1.7, sill, head], [z + 1.9, z + 3.2, sill, head]]);
    b.box("#5d696b", [x - w - .12, y + high, z - .12], [x + w + .12, y + high + .1, back + .12]);
    b.box("#4a5a5e", [x - 3.4, y, z + .3], [x + 3.4, y + .85, z + 1.1]).mesh.box("#2b353a", { at: [x, y + .9, z + .65], scale: [6.8, .05, .8], pitch: -.12 });
    for (const [side, index] of [[-2.7, 2], [-1.35, 7], [0, 6], [1.35, 4], [2.7, 3]] as const) b.mesh.box("#20282c", { at: [x + side, y + 1.2, z + .36], scale: [1.15, .6, .08] }).box("#20282c", { at: [x + side, y + .95, z + .4], scale: [.2, .3, .06] }), b.picture(index, [x + side, y + 1.2, z + .41], 1.07, .53);
    for (let i = 0; i < 40; i++) b.mesh.box(i % 6 ? "#d3d8d4" : of("glow", ["#d9402e", "#3aa05a", "#e0a51c"][i % 3]), { at: [x - 3 + i * .155, y + .955, z + .8 + i % 2 * .12], scale: [.05, .025, .05] });
}

export function holdStores(b: Builder) {
    const y = FLOOR;
    for (const [x, z, size] of [[-3.8, -22, 1.6], [-2.2, -21.8, 1.25], [3.6, -17.4, 1.6], [3.4, -19, 1.25], [12.6, -20, 1.6], [-12.4, -17.6, 1.25], [-12.4, -19, 1.6], [2.2, -40.4, 1.25]]) b.crate(x, y, z, size);
    b.crate(-3.8, y + 1.6, -22, 1.25);
    for (const [x, z, yaw] of [[-1.2, -24.6, 0], [-.4, -24.5, .1], [7, -24, 1.5], [5, -54.5, .2]]) b.prop("crate", [x, y, z], yaw);
    b.prop("crate", [-.8, y + .46, -24.55], .06).prop("ammo-crate", [8, y, -22], .5).prop("ammo-crate", [-9, y, -24], 1.6);
    for (const [x, z] of [[-13.6, -26], [-13, -25.4], [13.4, -14.6], [12.7, -14.4], [13.3, -13.8], [-6, -56], [-6.7, -55.6]]) b.prop(x * z > 100 ? "barrel-red" : "barrel-rust", [x, y, z], x + z);
    b.prop("gas-bottle", [9, y, -40]).prop("gas-bottle", [9.5, y, -40.2], 1);
}
