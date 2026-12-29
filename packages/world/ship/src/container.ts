import { MeshBuilder, type Mesh } from "@papit/game-mesh";
import type { Point3 } from "@web-shooter/mover";

import { of } from "./materials";
import { tube } from "./shapes";
import type { Container } from "./types";

/** Outside, metres. Lengths by kind. */
export const WIDTH = 2.44;
export const HEIGHT = 2.59;
export const LENGTH: Record<Container["kind"], number> = { forty: 12.19, twenty: 6.06, tunnel: 12.19 };
/** From one to the next, with the gap for the twist locks. */
export const PITCH_X = 2.52;
export const PITCH_Y = 2.6;

/** Mostly reds and blues, the way they come out of the yard. */
const COLOURS = ["#a3172f", "#7d1f2b", "#8f2436", "#b51f45", "#6e2a2e", "#93301f", "#c2264f", "#17406e", "#0f5a8c", "#1d2f52", "#1f86b3", "#cdd2d2", "#b9c1c4", "#2e7f86", "#8a2f45", "#ad4a26"];
/** Names on the sides, drawn by the renderer. */
export const LINES = ["PAPIT", "NORDHAV", "Kestrel", "SELMA", "POLARIS", "Tidewell", "HAMMAR", "OCEANO", "VESTA LINE", "Brisk", "MARLO", "KYST", "Sundvik", "ORCA"];

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Looks random, is the same ship every time. */
export function dress(seed: number): Pick<Container, "colour" | "line" | "turned"> {
    const line = Math.floor(hash(seed) * LINES.length * 1.35);
    return { colour: COLOURS[Math.floor(hash(seed + .37) * COLOURS.length)], line: line < LINES.length ? line : -1, turned: hash(seed + .71) > .5 };
}

const BODY = of("container", "#ffffff"), FRAME = of("container", "#dadada"), DARK = of("rubber", "#1b1d1f"), STEEL = of("bare", "#a9adae"), FLOOR = of("wood", "#8d7452");

/**
 * One container along z with its middle at x 0 z 0, standing on y 0. White where the paint goes.
 * `near` has every corrugation, bar, hinge and casting, the other one is for far away.
 */
export function containerMesh(kind: Container["kind"], near: boolean): Mesh {
    const b = new MeshBuilder(), length = LENGTH[kind], hx = WIDTH / 2, hz = length / 2, open = kind === "tunnel";
    const box = (colour: string, min: Point3, max: Point3) => b.box(colour, { at: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], scale: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] });

    if (!near)
    {
        const inset = .04;
        for (const s of [-1, 1]) box(BODY, [s > 0 ? hx - inset - .02 : -hx + inset, .1, -hz + .1], [s > 0 ? hx - inset : -hx + inset + .02, HEIGHT - .08, hz - .1]);
        box(BODY, [-hx + .05, HEIGHT - .08, -hz + .05], [hx - .05, HEIGHT - .03, hz - .05]);
        if (!open) for (const s of [-1, 1]) box(BODY, [-hx + .1, .1, s > 0 ? hz - .08 : -hz + .05], [hx - .1, HEIGHT - .1, s > 0 ? hz - .05 : -hz + .08]);
        else box(FLOOR, [-hx + .05, .08, -hz], [hx - .05, .15, hz]);
        frame(box, hx, hz);
        return b.build();
    }

    frame(box, hx, hz);
    for (const s of [-1, 1])
    {
        wall(b, s * hx, s, hz - .17, .17, HEIGHT - .1);
        if (open) wall(b, s * (hx - .06), -s, hz - .17, .15, HEIGHT - .1);
        // eight castings with their holes
        for (const e of [-1, 1]) for (const y of [0, HEIGHT - .12])
        {
            box(FRAME, [s > 0 ? hx - .165 : -hx - .008, y, e > 0 ? hz - .17 : -hz - .008], [s > 0 ? hx + .008 : -hx + .165, y + .12, e > 0 ? hz + .008 : -hz + .17]);
            box(DARK, [s > 0 ? hx + .004 : -hx - .012, y + .035, e * (hz - .09) - .04], [s > 0 ? hx + .012 : -hx - .004, y + .085, e * (hz - .09) + .04]);
            box(DARK, [s * (hx - .09) - .03, y + .03, e > 0 ? hz + .004 : -hz - .012], [s * (hx - .09) + .03, y + .09, e > 0 ? hz + .012 : -hz - .004]);
        }
        // pockets for a fork lift
        for (const z of [-1.02, 1.02]) box(DARK, [s > 0 ? hx - .02 : -hx - .003, .03, z - .18], [s > 0 ? hx + .003 : -hx + .02, .13, z + .18]);
    }
    roof(b, hx - .07, hz - .1, HEIGHT - .035);
    box(open ? FLOOR : DARK, [-hx + .06, .1, -hz + .05], [hx - .06, .15, hz - .05]);
    for (let z = -hz + .5; z < hz; z += .6) box(FRAME, [-hx + .1, .02, z], [hx - .1, .1, z + .06]);

    if (open)
    {
        // both ends swung open against the sides
        for (const s of [-1, 1]) for (const e of [-1, 1]) leaf(b, box, s, e * (hz - .62), hx + .02);
        return b.build();
    }

    // the blind end, corrugated too
    end(b, -hz + .03, hx - .15);
    // two doors: panels, gaskets, four lock bars with cams, handles and hinges
    for (const s of [-1, 1])
    {
        const inner = s * .012, outer = s * (hx - .13), low = Math.min(inner, outer), high = Math.max(inner, outer);
        box(BODY, [low, .19, hz - .1], [high, HEIGHT - .15, hz - .06]);
        for (const y of [.2, .73, 1.27, 1.81, 2.32]) box(FRAME, [low, y, hz - .065], [high, y + .1, hz - .04]);
        for (const x of [low, high - .06]) box(FRAME, [x, .19, hz - .065], [x + .06, HEIGHT - .15, hz - .038]);
        for (const x of [s * .3, s * .82])
        {
            b.add(tube(STEEL, [x, .08, hz - .008], [x, HEIGHT - .06, hz - .008], .017, .017, 8));
            for (const y of [.12, HEIGHT - .16]) box(STEEL, [x - .05, y, hz - .03], [x + .05, y + .07, hz + .012]);
            for (const y of [.6, 1.5, 2.1]) box(STEEL, [x - .045, y, hz - .035], [x + .045, y + .05, hz + .004]);
            box(STEEL, [Math.min(x, x + s * .42), 1.02, hz + .004], [Math.max(x, x + s * .42), 1.055, hz + .02]);
        }
        for (const y of [.35, .95, 1.55, 2.15]) box(FRAME, [s * (hx - .13) - .03, y, hz - .05], [s * (hx - .13) + .03, y + .13, hz + .004]);
    }
    box(DARK, [-.012, .19, hz - .08], [.012, HEIGHT - .15, hz - .055]);
    return b.build();
}

type Box = (colour: string, min: Point3, max: Point3) => unknown;

/** Corner posts and the rails between them. */
function frame(box: Box, hx: number, hz: number) {
    for (const s of [-1, 1])
    {
        const x0 = s > 0 ? hx - .13 : -hx, x1 = x0 + .13;
        for (const e of [-1, 1]) box(FRAME, [x0, 0, e > 0 ? hz - .16 : -hz], [x1, HEIGHT, e > 0 ? hz : -hz + .16]);
        box(FRAME, [s > 0 ? hx - .06 : -hx, 0, -hz], [s > 0 ? hx : -hx + .06, .17, hz]);
        box(FRAME, [s > 0 ? hx - .07 : -hx, HEIGHT - .1, -hz], [s > 0 ? hx : -hx + .07, HEIGHT - .01, hz]);
        box(FRAME, [-hx, 0, s > 0 ? hz - .12 : -hz], [hx, .16, s > 0 ? hz : -hz + .12]);
        box(FRAME, [-hx, HEIGHT - .13, s > 0 ? hz - .12 : -hz], [hx, HEIGHT - .01, s > 0 ? hz : -hz + .12]);
    }
}

/** Out, slant, in, slant: the real 278 mm wave, 36 mm deep. */
function wave(half: number, face: (s0: number, d0: number, s1: number, d1: number) => void) {
    const count = Math.round(half * 2 / .278), pitch = half * 2 / count;
    for (let i = 0; i < count; i++)
    {
        const s = -half + i * pitch;
        face(s, 0, s + pitch * .26, 0);
        face(s + pitch * .26, 0, s + pitch * .5, .036);
        face(s + pitch * .5, .036, s + pitch * .76, .036);
        face(s + pitch * .76, .036, s + pitch, 0);
    }
}

function wall(b: MeshBuilder, x: number, side: number, half: number, low: number, high: number) {
    const out = x - side * .012;
    wave(half, (z0, d0, z1, d1) => {
        const x0 = out - side * d0, x1 = out - side * d1;
        if (side > 0) b.quad([x0, high, z0], [x1, high, z1], [x1, low, z1], [x0, low, z0], BODY);
        else b.quad([x0, low, z0], [x1, low, z1], [x1, high, z1], [x0, high, z0], BODY);
    });
}

function end(b: MeshBuilder, z: number, half: number) {
    wave(half, (x0, d0, x1, d1) => b.quad([x0, HEIGHT - .12, z + d0], [x1, HEIGHT - .12, z + d1], [x1, .15, z + d1], [x0, .15, z + d0], BODY));
}

function roof(b: MeshBuilder, hx: number, half: number, y: number) {
    wave(half, (z0, d0, z1, d1) => b.quad([-hx, y - d0 * .5, z0], [-hx, y - d1 * .5, z1], [hx, y - d1 * .5, z1], [hx, y - d0 * .5, z0], BODY));
}

function leaf(b: MeshBuilder, box: Box, side: number, z: number, x: number) {
    const x0 = side > 0 ? x : -x - .04;
    box(BODY, [x0, .19, z - .55], [x0 + .04, HEIGHT - .15, z + .55]);
    for (const y of [.2, 1.27, 2.3]) box(FRAME, [x0 + side * .02, y, z - .55], [x0 + .04 + side * .02, y + .1, z + .55]);
    for (const at of [-.25, .25]) b.add(tube(STEEL, [side * (x + .06), .1, z + at], [side * (x + .06), HEIGHT - .1, z + at], .017, .017, 8));
}
