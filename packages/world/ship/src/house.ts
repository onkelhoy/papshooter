import type { Point3 } from "@web-shooter/mover";

import type { Builder } from "./builder";
import { BRIDGE, DECK } from "./hull";
import { of } from "./materials";
import { ball, tube } from "./shapes";
import type { Lamp } from "./types";

const WHITE = "#dfe3e0", INNER = "#c9cec6", RAIL = "#e6e9e6", YELLOW = "#e0a51c", TREAD = of("chequer", "#80878a"), GLASS = of("glass", "#1c2a31"), GLOW = of("glow", "#fff4dc"), LEVEL = 2.6;

/** The white tower: a room to run through below, the bridge with its wings over the cargo on top, and the stairs between. */
export function house(b: Builder, lamps: Lamp[]) {
    ground(b, lamps);
    tower(b);
    stairs(b);
    bridge(b, lamps);
    roof(b);
    for (const s of [-1, 1]) lifeboat(b, s * 14.2, 8.5);
    // at night: floodlights over the cargo, red to port and green to starboard
    for (const x of [-7, 0, 7]) for (const [z, way] of [[3.2, -1], [13.9, 1]])
    {
        b.mesh.box("#3d4a50", { at: [x, BRIDGE + 3.1, z], scale: [.6, .4, .25], pitch: way * .5 }).box(of("glow", "#fff6e0"), { at: [x, BRIDGE + 3.06, z + way * .14], scale: [.5, .3, .02], pitch: way * .5 });
        lamps.push({ at: [x, BRIDGE + 2.6, z + way * 5], colour: [1, .93, .8], radius: 34, night: true });
    }
    lamps.push({ at: [-16.4, BRIDGE + .6, 6.5], colour: [.75, .1, .08], radius: 5, night: true }, { at: [16.4, BRIDGE + .6, 6.5], colour: [.1, .75, .32], radius: 5, night: true });
}

function ground(b: Builder, lamps: Lamp[]) {
    const t = .2, y = DECK, top = y + LEVEL, door = 2.15, x = 12.4;
    b.wall(WHITE, [-x, y, 3.5], [x, top - .1, 3.5 + t], [[-7.2, -6, 0, door], [6, 7.2, 0, door], [-3, -2, 1, 1.75], [2, 3, 1, 1.75]]);
    b.wall(WHITE, [-x, y, 13.5 - t], [x, top - .1, 13.5], [[-1, .3, 0, door], [6.6, 7.8, 0, door], [-10, -9, 1, 1.75]]);
    for (const s of [-1, 1]) b.wall(WHITE, [s > 0 ? x - t : -x, y, 3.5 + t], [s > 0 ? x : -x + t, top - .1, 13.5 - t], [[7.8, 9, 0, door]]);
    // a corridor from side to side, rooms fore and aft of it
    b.wall(INNER, [-x + t, y, 7.1], [x - t, top - .1, 7.2], [[-7.2, -6, 0, door], [6, 7.2, 0, door]]);
    b.wall(INNER, [-x + t, y, 9.6], [x - t, top - .1, 9.7], [[-1, .3, 0, door], [6.6, 7.8, 0, door], [-9, -7.8, 0, door]]);
    b.wall(INNER, [-.1, y, 3.7], [.1, top - .1, 7.1], [[4.6, 5.8, 0, door]]);
    b.wall(INNER, [-4.6, y, 9.7], [-4.5, top - .1, 13.3]).wall(INNER, [3.8, y, 9.7], [3.9, top - .1, 13.3]);
    b.box(of("plates", "#7a8688"), [-x + t, y, 3.7], [x - t, y + .012, 13.3], { only: "mesh" });
    b.box(INNER, [-x, top - .1, 3.5], [x, top, 13.5]);
    for (const [lx, lz] of [[-9, 5.4], [4, 5.4], [-8, 8.4], [8, 8.4], [-8.5, 11.5], [-1, 11.5], [8, 11.5]]) strip(b, lamps, [lx, top - .13, lz], 6.5);
    lamps.push({ at: [1.6, top - .1, 8.4], colour: [1, .8, .54], radius: 8, cord: .45 }, { at: [-3.2, top - .1, 5.2], colour: [1, .8, .54], radius: 7, cord: .5 });
    office(b, y);
    mess(b, y);
    armoury(b, y);
    b.prop("extinguisher", [3.6, y + .9, 9.5], Math.PI).prop("extinguisher", [-3, y + .9, 7.3]);
    // signs, a rail along the corridor and cables under its ceiling
    b.picture(12, [-3.6, y + 1.7, 9.58], .5, .5, Math.PI).picture(8, [2.2, y + 1.6, 9.58], .7, 1, Math.PI).picture(14, [-1.6, y + 1.55, 7.22], 1.5, .75).picture(11, [9.2, y + 1.7, 9.58], .5, .5, Math.PI).picture(10, [-10.4, y + 1.7, 9.58], .5, .5, Math.PI);
    for (const [from, to] of [[-12, -7.4], [-5.8, 5.8], [7.4, 12]]) b.bar(of("wood", "#a5794a"), [from, y + .95, 7.29], [to, y + .95, 7.29], .028, 10);
    for (let i = 0; i < 4; i++) b.bar(["#dfe3e0", "#b9402f", "#dfe3e0", "#3d4a50"][i], [-12.1, top - .2, 9.45 - i * .07], [12.1, top - .2, 9.45 - i * .07], .022, 8);
    // a cabin to starboard: a bunk and a locker
    for (const up of [.35, 1.4]) b.box("#e4e5df", [10.8, y + up, 3.9], [12.1, y + up + .16, 5.9], { only: "mesh" }).box(of("rubber", "#2c4d7a"), [10.85, y + up + .16, 4.5], [12.08, y + up + .25, 5.85], { only: "mesh" }).box(of("rubber", "#e8e9e4"), [10.95, y + up + .16, 3.98], [12, y + up + .28, 4.42], { only: "mesh" });
    b.solids.push({ min: [10.8, y, 3.9], max: [12.1, y + 1.65, 5.9], surface: "metal" });
    for (const [ex, ez] of [[10.82, 3.92], [10.82, 5.88], [12.08, 5.88]]) b.bar(of("bare", "#9a9fa1"), [ex, y, ez], [ex, y + 2.1, ez], .025);
    lockers(b, y, 8.3, 4.02, 4);
    b.picture(15, [4.4, y + 1.6, 7.08], 1.5, .85, Math.PI);
}

/** Desks with computers, a plan of the cargo on the wall. */
function office(b: Builder, y: number) {
    b.prop("desk", [-10.6, y, 4.4]).computer([-10.9, y + .79, 4.3], 0, 5).computer([-10.1, y + .79, 4.3], .25, 3);
    b.prop("desk", [-4.8, y, 4.4]).computer([-4.9, y + .79, 4.3], -.15, 7);
    for (const [x, z] of [[-10.6, 5.5], [-4.8, 5.5]]) chair(b, [x, y, z], Math.PI);
    b.picture(14, [-8.2, y + 1.62, 7.08], 1.5, .8, Math.PI).picture(8, [-10.6, y + 1.6, 7.08], .6, .86, Math.PI);
    b.box("#7d8c8a", [-2, y, 3.75], [-.3, y + 1.1, 4.2]).computer([-1.2, y + 1.1, 3.95], 0, 4);
    for (let i = 0; i < 9; i++) b.mesh.box(["#8a2f45", "#23405e", "#d0a640", "#3f6b5a"][i % 4], { at: [-1.9 + i * .07, y + 1.26, 3.95], scale: [.055, .32, .26] });
}

function chair(b: Builder, [x, y, z]: Point3, yaw: number) {
    const cloth = of("rubber", "#2c3a49"), s = Math.cos(yaw);
    b.bar(of("bare", "#9a9fa1"), [x, y + .06, z], [x, y + .46, z], .03, 10).mesh.box(cloth, { at: [x, y + .5, z], scale: [.48, .08, .46] }).box(cloth, { at: [x, y + .84, z - s * .23], scale: [.44, .46, .06] });
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.bar(of("rubber", "#1b1d1f"), [x, y + .1, z], [x + Math.cos(a) * .28, y + .04, z + Math.sin(a) * .28], .02, 6); }
}

/** Tables with benches, a counter with the coffee. */
function mess(b: Builder, y: number) {
    for (const x of [6, 9.6])
    {
        if (x === 6) continue;
        b.box(of("wood", "#b98f5c"), [x - .45, y + .72, 10.2], [x + .45, y + .77, 12.4]).solids.push({ min: [x - .1, y, 10.6], max: [x + .1, y + .72, 12], surface: "metal" });
        for (const z of [10.6, 12]) b.bar(of("bare", "#9a9fa1"), [x, y, z], [x, y + .72, z], .05, 12);
        for (const s of [-1, 1]) b.box(of("rubber", "#7d2b34"), [x + s * .85 - .17, y + .4, 10.2], [x + s * .85 + .17, y + .47, 12.4]).box("#8b9594", [x + s * .85 - .1, y, 10.5], [x + s * .85 + .1, y + .4, 12.1], { only: "mesh" });
        for (const [dx, z, colour] of [[-.2, 10.7, "#e8e9e4"], [.22, 11.3, "#b9402f"], [-.15, 11.9, "#e8e9e4"]] as const) b.drum(colour, [x + dx, y + .77, z], [x + dx, y + .86, z], .038, 16, false);
    }
    b.box("#8fa09a", [11.4, y, 9.8], [12.15, y + .95, 13.2]).box(of("bare", "#a4a9aa"), [11.36, y + .95, 9.78], [12.18, y + .99, 13.22]);
    b.box(of("rubber", "#23282b"), [11.6, y + .99, 10.4], [12, y + 1.4, 10.8]).drum(of("glass", "#1c1410"), [11.7, y + 1.0, 10.6], [11.7, y + 1.15, 10.6], .07, 16, false);
    b.picture(15, [4, y + 1.6, 11.4], 2.1, 1.15, Math.PI / 2).picture(8, [12.18, y + 1.65, 11.6], .7, 1, -Math.PI / 2);
}

/** Where the guns are: lockers, and a bench to lay them on. */
function armoury(b: Builder, y: number) {
    lockers(b, y, -11.9, 12.98, 5);
    b.box(of("wood", "#8d6a42"), [-7.9, y + .88, 12.4], [-4.8, y + .94, 13.28]).box("#56707a", [-7.8, y, 12.6], [-4.9, y + .88, 13.28]);
    b.picture(8, [-6.4, y + 1.7, 13.28], .6, .84, Math.PI);
    b.box("#56707a", [-12.1, y + .0, 9.75], [-10.2, y + .5, 10.3]).prop("ammo-crate", [-11.2, y + .5, 10.05]);
    for (const x of [-9.4, -8.8]) b.prop("life-jacket", [x, y + 1.3, 13.2], Math.PI);
}

function lockers(b: Builder, y: number, x: number, z: number, count: number) {
    const face = z > 8.5 ? -1 : 1;
    b.box("#5f7d86", [x, y, z - .25], [x + count * .46, y + 1.9, z + .25]);
    for (let i = 0; i < count; i++)
    {
        const at = x + (i + .5) * .46;
        b.mesh.box("#6d8d96", { at: [at, y + .97, z + face * .255], scale: [.42, 1.78, .02] }).box(of("bare", "#a4a9aa"), { at: [at + .14, y + 1.05, z + face * .275], scale: [.02, .12, .03] });
        for (let k = 0; k < 4; k++) b.mesh.box("#33474e", { at: [at, y + 1.55 + k * .05, z + face * .268], scale: [.2, .014, .01] });
    }
}

/** A tube light and what it gives. */
function strip(b: Builder, lamps: Lamp[], [x, y, z]: Point3, radius: number) {
    b.mesh.box("#d5d8d5", { at: [x, y + .02, z], scale: [1.3, .05, .2] }).add(tube(GLOW, [x - .58, y - .03, z], [x + .58, y - .03, z], .028, .028, 8));
    lamps.push({ at: [x, y - .15, z], colour: [1, .93, .8], radius });
}

function tower(b: Builder) {
    const low = DECK + LEVEL, w = 9.2, z0 = 4, z1 = 13;
    b.box(WHITE, [-w, low, z0], [w, BRIDGE - .1, z1]);
    for (let level = 1; level < 7; level++)
    {
        const y = DECK + level * LEVEL;
        // a ledge per floor, a row of windows that sit in their frames
        b.mesh.box("#cfd4d1", { at: [0, y, 8.5], scale: [w * 2 + .3, .12, z1 - z0 + .3] });
        const windows: [Point3, number][] = [];
        for (let x = -8; x <= 8; x += 2) windows.push([[x, y + 1.45, z0], 0], [[x, y + 1.45, z1], 0]);
        for (const z of [5.6, 7.6, 9.6, 11.6]) for (const s of [-1, 1]) windows.push([[s * w, y + 1.45, z], 1]);
        for (const [at, side] of windows)
        {
            if (!side && at[2] === z1 && at[0] > -8.5 && at[0] < -1.5) continue;
            b.mesh.box("#aeb5b3", { at, scale: side ? [.1, .92, .92] : [.92, .92, .1] }).box(GLASS, { at, scale: side ? [.13, .74, .74] : [.74, .74, .13] });
        }
    }
    // drains and cables down the front
    for (const x of [-8.9, 8.9]) b.bar(WHITE, [x, low, z0 - .1], [x, BRIDGE, z0 - .1], .07, 10);
}

/** Seven flights up the aft side, two lanes that fold back on each other. */
function stairs(b: Builder) {
    const near = 13.62, lanes = [near + .5, near + 1.6], west = -8, east = -3.4;
    for (let flight = 0; flight < 7; flight++)
    {
        const y = DECK + flight * LEVEL, lane = lanes[flight % 2], [from, to] = flight % 2 ? [east, west] : [west, east], side = Math.sign(to - from);
        b.stairs(RAIL, [from, y, lane], [to, y + LEVEL, lane], 1);
        const a = to, c = to + side * 1.25, end = y + LEVEL;
        b.box(TREAD, [Math.min(a, c), end - .06, near - .62], [Math.max(a, c), end, near + 2.2]);
        b.railing(RAIL, [c, end, near + .1], [c, end, near + 2.15]).railing(RAIL, [a, end, near + 2.15], [c, end, near + 2.15]);
    }
    // the last landing leads to the door of the bridge
    const y = BRIDGE;
    b.box(TREAD, [east - .1, y - .06, near - .62], [2, y, near + 1.1]).railing(RAIL, [east + 1.25, y, near + 1.1], [2, y, near + 1.1]).railing(RAIL, [2, y, near - .5], [2, y, near + 1.1]);
}

function bridge(b: Builder, lamps: Lamp[]) {
    const y = BRIDGE, lid = y + 2.8, t = .16, w = 9.05, z0 = 4, z1 = 13, sill = .95, head = 2.15, door = 2.15;
    b.box(of("plates", "#59666b"), [-w, y - .1, z0], [w, y, z1]);
    // glass all along the front, thin posts between
    const front: [number, number, number, number][] = [], back: [number, number, number, number][] = [[-1, .3, 0, door]];
    for (let x = -8.7; x < 8.6; x += 1.75) front.push([x, x + 1.6, sill, head]);
    for (const x of [-7.6, -5, 3, 5.6]) back.push([x, x + 1.6, sill, head]);
    b.wall(WHITE, [-w, y, z0], [w, lid, z0 + t], front).wall(WHITE, [-w, y, z1 - t], [w, lid, z1], back);
    for (const s of [-1, 1]) b.wall(WHITE, [s > 0 ? w - t : -w, y, z0 + t], [s > 0 ? w : -w + t, lid, z1 - t], [[5, 6.2, 0, door], [7.2, 9, sill, head], [9.8, 11.6, sill, head]]);
    b.box(WHITE, [-w - .5, lid, z0 - .9], [w + .5, lid + .2, z1 + .4]);

    // the desk along the windows: radar, engine telegraph, wheel
    b.box("#3b474d", [-6, y, z0 + 1.1], [6, y + .78, z0 + 1.8]).mesh.box("#2b353a", { at: [0, y + .86, z0 + 1.4], scale: [12, .06, .85], pitch: .22 });
    for (const [x, screen] of [[-5, 1], [-3.8, 0], [-2.6, 4], [-1.4, 2], [1.4, 6], [2.6, 0], [3.8, 5], [5, 3]] as const)
    {
        b.mesh.box("#20282c", { at: [x, y + 1.1, z0 + 1.24], scale: [1.08, .56, .08], pitch: -.2 });
        b.picture(screen, [x, y + 1.1, z0 + 1.29], 1, .5, 0, -.2);
    }
    // keys, dials and levers on the slope below them
    for (let i = 0; i < 44; i++) for (const row of [0, 1]) b.mesh.box((i + row) % 7 ? "#d3d8d4" : of("glow", ["#d9402e", "#3aa05a", "#e0a51c"][i % 3]), { at: [-5.6 + i * .26, y + .935 - row * .02, z0 + 1.55 + row * .11], scale: [.05, .025, .05], pitch: .22 });
    for (const x of [-.5, .5]) b.bar(of("bare", "#c3c8c8"), [x, y + .9, z0 + 1.6], [x, y + 1.16, z0 + 1.72], .018, 8).mesh.add(ball("#b9402f", [x, y + 1.18, z0 + 1.73], [.045, .045, .045], 14));
    // the horn, a red button under its own lid
    b.mesh.box(YELLOW, { at: [.95, y + 1, z0 + 2.62], scale: [.3, .12, .3] }).add(tube("#c7281c", [.95, y + 1.06, z0 + 2.62], [.95, y + 1.11, z0 + 2.62], .08, .08, 20)).add(ball("#c7281c", [.95, y + 1.105, z0 + 2.62], [.08, .02, .08], 20));
    b.box("#3b474d", [.78, y, z0 + 2.45], [1.12, y + .95, z0 + 2.8]).picture(3, [0, y + 2.45, z0 + .19], 1.5, .32);
    b.panel([-8.55, y, 11.9], Math.PI / 2, 1.6).panel([3.9, y, 12.5], Math.PI, 1.6, 1.0).picture(14, [4.3, y + 1.55, 12.82], 1.4, .7, Math.PI);
    b.box("#3b474d", [-.35, y, z0 + 2.5], [.35, y + .95, z0 + 3]);
    const rim = Array.from({ length: 25 }, (_, i): Point3 => [Math.cos(i / 24 * Math.PI * 2) * .3, y + 1.22 + Math.sin(i / 24 * Math.PI * 2) * .3, z0 + 3.1]);
    for (let i = 0; i < 24; i++) b.bar(of("rubber", "#22282b"), rim[i], rim[i + 1], .022, 6);
    for (let i = 0; i < 24; i += 6) b.bar(of("bare", "#a4a9aa"), rim[i], [0, y + 1.22, z0 + 3.1], .014, 6);
    // the chart table, two chairs
    b.box(of("wood", "#8d6a42"), [4.4, y, 9.4], [7.4, y + .92, 11]).mesh.box("#dfe6e4", { at: [5.9, y + .925, 10.2], scale: [1.5, .01, 1], yaw: .06 });
    b.computer([4.9, y + .92, 10.7], Math.PI, 1);
    for (const x of [-3.2, 3.2])
    {
        b.bar(of("bare", "#8b9092"), [x, y, z0 + 3.2], [x, y + .55, z0 + 3.2], .06, 12);
        b.box(of("rubber", "#26303a"), [x - .28, y + .55, z0 + 2.95], [x + .28, y + .68, z0 + 3.5]).box(of("rubber", "#26303a"), [x - .27, y + .68, z0 + 3.42], [x + .27, y + 1.35, z0 + 3.54]);
    }
    b.prop("extinguisher", [-8.8, y + .8, 9.4], Math.PI / 2).prop("life-jacket", [1.2, y + 1.2, 12.72], Math.PI).prop("life-jacket", [2, y + 1.2, 12.72], Math.PI);
    for (const [x, z] of [[-5.5, 8.5], [0, 8.5], [5.5, 8.5]]) strip(b, lamps, [x, lid - .05, z], 8);

    // the wings, out to the ship's sides
    for (const s of [-1, 1])
    {
        const a = s * w, c = s * 16.2, min = Math.min(a, c), max = Math.max(a, c);
        b.box(of("plates", "#7d888a"), [min, y - .2, 4.6], [max, y, 8.4]);
        for (const z of [4.6, 8.3]) b.box(WHITE, [min, y, z], [max, y + 1.05, z + .1]);
        b.box(WHITE, [s > 0 ? c - .1 : c, y, 4.6], [s > 0 ? c : c + .1, y + 1.05, 8.4]);
        for (const z of [5, 8]) b.bar(WHITE, [s * 9.2, y - 4.2, z], [s * 15.6, y - .2, z], .16, 12);
        b.box("#3b474d", [s * 15.4 - .3, y, 5], [s * 15.4 + .3, y + 1.05, 5.5]);
    }
}

function roof(b: Builder) {
    const y = BRIDGE + 3;
    b.bar(WHITE, [0, y, 9], [0, y + 6.5, 9], .24, 16, .13);
    for (const [up, half] of [[2.6, 1.8], [4.6, 1.2]] as const) b.bar(WHITE, [-half, y + up, 9], [half, y + up, 9], .06, 10).box(TREAD, [-half * .6, y + up - .4, 8.5], [half * .6, y + up - .35, 9.5], { only: "mesh" });
    // two radars and the domes
    b.mesh.box(WHITE, { at: [0, y + 3, 8.4], scale: [3.2, .16, .22], yaw: .5 }).box(WHITE, { at: [0, y + 5, 8.6], scale: [2.1, .13, .2], yaw: -.7 });
    b.bar(WHITE, [0, y + 2.2, 8.4], [0, y + 2.95, 8.4], .12, 12).bar(WHITE, [0, y + 4.25, 8.6], [0, y + 4.95, 8.6], .1, 12);
    for (const [x, z, r] of [[-5.6, 9, .85], [5.4, 10, .62], [7, 7, .4]] as const) b.bar(WHITE, [x, y, z], [x, y + .9, z], .2, 14).mesh.add(ball(WHITE, [x, y + .9 + r * .8, z], [r, r, r], 28));
    for (const [x, z, h] of [[-8, 6, 3.4], [-7.4, 11, 4.6], [8.4, 11, 4], [3, 11.8, 2.4]] as const) b.bar(WHITE, [x, y, z], [x, y + h, z], .025, 6, .008);
    for (const s of [-1, 1]) b.railing(RAIL, [s * 9.4, y, 3.3], [s * 9.4, y, 13.2]);
    b.railing(RAIL, [-9.4, y, 3.3], [9.4, y, 3.3]).railing(RAIL, [-9.4, y, 13.2], [9.4, y, 13.2]);
}

/** The orange boat in its davits, over the side passage. */
function lifeboat(b: Builder, x: number, z: number) {
    const y = DECK + LEVEL + 2.2, orange = "#e2581a";
    b.mesh.add(ball(orange, [x, y, z], [1.3, 1.15, 3.9], 32)).add(ball("#eceeea", [x, y - .16, z], [1.34, .5, 3.94], 32)).add(ball(orange, [x, y + .85, z + 1.7], [.7, .6, .9], 24));
    for (const s of [-1, 1]) for (const e of [-1, 0, 1]) b.mesh.box(of("glass", "#1c2a31"), { at: [x + s * 1.02, y + .62, z + e * 1.1], scale: [.12, .22, .5], roll: s * -.7 });
    b.solids.push({ min: [x - 1.2, y - 1, z - 3.6], max: [x + 1.2, y + 1.1, z + 3.6], surface: "metal" });
    for (const e of [-1, 1])
    {
        const side = Math.sign(x), foot: Point3 = [side * 12.3, DECK + LEVEL, z + e * 2.6], knee: Point3 = [side * 12.5, y + 2, z + e * 2.6], tip: Point3 = [x, y + 2.3, z + e * 2.6];
        b.bar(WHITE, foot, knee, .16, 14).bar(WHITE, knee, tip, .14, 14).bar(of("rubber", "#1b1d1f"), tip, [x, y + .9, z + e * 2.6], .02, 6);
    }
}
