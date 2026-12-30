import { MeshBuilder, type Mesh } from "@papit/game-mesh";
import type { Point3, Solid, Surface } from "@web-shooter/mover";

import { MATERIALS, of } from "./materials";
import { disc, tube } from "./shapes";
import type { Pipe, Prop, PropModel } from "./types";

export type BoxOptions = { surface?: Surface; open?: boolean; yaw?: number; /** only drawn, or only solid */ only?: "mesh" | "solid" };

/** Puts things in the mesh and in the solids at once, so what you see is what you bump into. */
export class Builder {
    readonly mesh = new MeshBuilder();
    readonly solids: Solid[] = [];
    readonly pipes: Pipe[] = [];
    readonly props: Prop[] = [];

    /** A round bar, only drawn. */
    bar(colour: string, from: Point3, to: Point3, radius: number, sides = 8, top = radius) {
        this.mesh.add(tube(colour, from, to, radius, top, sides));
        return this;
    }

    /** A drum or a tank: round, with ends, and solid as the box round it. */
    drum(colour: string, from: Point3, to: Point3, radius: number, sides = 24, solid = true) {
        const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], length = Math.hypot(...d);
        const way: Point3 = [d[0] / length, d[1] / length, d[2] / length];
        this.mesh.add(tube(colour, from, to, radius, radius, sides)).add(disc(colour, to, way, radius, sides)).add(disc(colour, from, [-way[0], -way[1], -way[2]], radius, sides));
        if (!solid) return this;
        const min: Point3 = [0, 0, 0], max: Point3 = [0, 0, 0];
        for (let k = 0; k < 3; k++)
        {
            const out = Math.abs(way[k]) > .5 ? 0 : radius * .93;
            min[k] = Math.min(from[k], to[k]) - out; max[k] = Math.max(from[k], to[k]) + out;
        }
        this.solids.push({ min, max, surface: "metal" });
        return this;
    }

    /** A drawn picture on a flat square: `PICTURES` in the renderer. The first eight are screens and shine, the rest is paper and paint. */
    picture(index: number, [x, y, z]: Point3, width: number, height: number, yaw = 0, pitch = 0) {
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), positions: number[] = [], normals: number[] = [], colors: number[] = [];
        for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 1], [1, 0], [0, 0]])
        {
            const a = (u - .5) * width, b = (.5 - v) * height, depth = b * sp;
            positions.push(x + a * cy + depth * sy, y + b * cp, z - a * sy + depth * cy);
            normals.push(sy * cp, -sp, cy * cp);
            colors.push(u, v, index / 16, (255 - MATERIALS.indexOf("screen") * 16) / 255);
        }
        this.mesh.add({ positions: new Float32Array(positions), normals: new Float32Array(normals), colors: new Float32Array(colors) } as Mesh);
        return this;
    }

    /** A flat screen on a foot with a keyboard, looking toward `yaw` (0 is +z). */
    computer(at: Point3, yaw: number, index: number) {
        const [x, y, z] = at, cy = Math.cos(yaw), sy = Math.sin(yaw), black = of("rubber", "#1d2124"), place = (a: number, up: number, d: number): Point3 => [x + a * cy + d * sy, y + up, z - a * sy + d * cy];
        this.mesh.box(black, { at: place(0, .33, -.02), yaw, scale: [.56, .36, .035] }).box(black, { at: place(0, .09, -.05), yaw, scale: [.06, .18, .03] }).box(black, { at: place(0, .008, -.04), yaw, scale: [.24, .016, .17] });
        this.mesh.box(black, { at: place(0, .012, .24), yaw, scale: [.42, .022, .14] }).box(black, { at: place(.3, .014, .24), yaw, scale: [.06, .026, .1] });
        for (let row = 0; row < 4; row++) this.mesh.box(of("rubber", "#3a4146"), { at: place(-.015, .026, .195 + row * .03), yaw, scale: [.37, .008, .022] });
        return this.picture(index, place(0, .33, .0), .52, .32, yaw);
    }

    /** A steel cabinet of controls: gauges, switches and lamps in rows, `yaw` 0 looks to +z. */
    panel([x, y, z]: Point3, yaw: number, width: number, height = 2, colour = "#93a19b") {
        const cy = Math.cos(yaw), sy = Math.sin(yaw), front = .25, place = (a: number, up: number, d: number): Point3 => [x + a * cy + d * sy, y + up, z - a * sy + d * cy];
        this.mesh.box(colour, { at: place(0, height / 2, 0), yaw, scale: [width, height, front * 2] }).box("#3b464a", { at: place(0, .05, .01), yaw, scale: [width + .02, .1, front * 2 + .02] });
        const turned = Math.abs(sy) > .7, hx = turned ? front : width / 2, hz = turned ? width / 2 : front;
        this.solids.push({ min: [x - hx, y, z - hz], max: [x + hx, y + height, z + hz], surface: "metal" });
        const doors = Math.max(1, Math.round(width / .8)), step = width / doors;
        for (let i = 0; i < doors; i++)
        {
            const a = -width / 2 + step * (i + .5);
            this.mesh.box("#b3beb8", { at: place(a, height * .27, front + .005), yaw, scale: [step - .08, height * .42, .02] }).box(of("bare", "#a4a9aa"), { at: place(a + step * .33, height * .3, front + .025), yaw, scale: [.03, .12, .03] });
            this.picture(9, place(a - step * .2, height * .84, front + .008), .24, .24, yaw).picture(9, place(a + step * .2, height * .84, front + .008), .24, .24, yaw);
            for (let k = 0; k < 5; k++)
            {
                const at = a + (k - 2) * step * .16;
                this.mesh.box("#23292c", { at: place(at, height * .6, front + .012), yaw, scale: [.055, .09, .025] }).box(of("bare", "#c3c8c8"), { at: place(at, height * .61, front + .04), yaw, scale: [.014, .05, .04] });
                this.mesh.box(of("glow", ["#38b26a", "#38b26a", "#e0a51c", "#38b26a", "#d9402e"][(k + i * 2) % 5]), { at: place(at, height * .7, front + .01), yaw, scale: [.028, .028, .02] });
            }
        }
        return this;
    }

    /** A modelled prop. `size` is what you bump into, leave it out for something small on a wall. */
    prop(model: PropModel, at: Point3, yaw = 0) {
        this.props.push({ model, at, yaw });
        const size = SIZES[model];
        if (!size) return this;
        const [w, h, d] = Math.abs(Math.sin(yaw)) > .7 ? [size[2], size[1], size[0]] : size;
        this.solids.push({ min: [at[0] - w / 2, at[1], at[2] - d / 2], max: [at[0] + w / 2, at[1] + h, at[2] + d / 2], surface: model === "crate" || model === "ammo-crate" ? "wood" : "metal" });
        return this;
    }

    /** A box from corner to corner. */
    box(colour: string, min: Point3, max: Point3, { surface = "metal", open, yaw, only }: BoxOptions = {}) {
        if (only !== "solid")
        {
            this.mesh.box(colour, {
                at: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
                scale: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
                yaw,
            });
        }
        if (only !== "mesh") this.solids.push({ min, max, yaw, surface, open });
        return this;
    }

    /** A wall along x or z with openings: `[from, to, bottom, top]` along the wall, heights over the wall's foot. */
    wall(colour: string, min: Point3, max: Point3, openings: [number, number, number, number][] = []) {
        const axis = max[0] - min[0] > max[2] - min[2] ? 0 : 2;
        const piece = (from: number, to: number, bottom: number, top: number) => {
            if (to - from < .01 || top - bottom < .01) return;
            const a: Point3 = [...min], b: Point3 = [...max];
            a[axis] = from; b[axis] = to;
            a[1] = bottom; b[1] = top;
            this.box(colour, a, b);
        };
        let from = min[axis];
        for (const [start, end, bottom, top] of [...openings].sort((a, b) => a[0] - b[0]))
        {
            piece(from, start, min[1], max[1]);
            piece(start, end, min[1], min[1] + bottom);
            piece(start, end, min[1] + top, max[1]);
            from = end;
        }
        piece(from, max[axis], min[1], max[1]);
        return this;
    }

    /** Steps from `from` (the foot) to `to` (the last step), `width` across, with stringers and handrails. Straight along x or z. */
    stairs(colour: string, from: Point3, to: Point3, width: number, rails = true) {
        const rise = to[1] - from[1], count = Math.ceil(rise / .24), alongZ = Math.abs(to[2] - from[2]) > Math.abs(to[0] - from[0]);
        const axis = alongZ ? 2 : 0, across = alongZ ? 0 : 2, tread = (to[axis] - from[axis]) / count;
        for (let i = 0; i < count; i++)
        {
            const top = from[1] + rise * (i + 1) / count, start = from[axis] + tread * i, end = start + tread * 1.2;
            const min: Point3 = [0, top - .05, 0], max: Point3 = [0, top, 0];
            min[axis] = Math.min(start, end); max[axis] = Math.max(start, end);
            min[across] = from[across] - width / 2; max[across] = from[across] + width / 2;
            this.box(of("chequer", "#8c9294"), min, max);
            // the handrails stop you, from both sides and in a jump too, but no bullets
            for (const s of rails ? [-1, 1] : [])
            {
                const low: Point3 = [...min], high: Point3 = [...max];
                low[1] = top - .3; high[1] = top + 1.6;
                low[across] = from[across] + s * (width / 2 + .03) - .03; high[across] = low[across] + .06;
                this.solids.push({ min: low, max: high, surface: "rail", open: true });
            }
        }
        for (const s of [-1, 1])
        {
            const place = (t: number, up: number): Point3 => {
                const p: Point3 = [0, from[1] + rise * t + up, 0];
                p[axis] = from[axis] + (to[axis] - from[axis]) * t; p[across] = from[across] + s * (width / 2 + .02);
                return p;
            };
            for (const up of [-.12, -.02, .08]) this.bar(colour, place(0, up), place(1, up), .055, 6);
            if (!rails) continue;
            for (const up of [.55, 1]) this.bar(colour, place(0, up), place(1, up), .022);
            for (let i = 0; i <= 4; i++) this.bar(colour, place(i / 4, 0), place(i / 4, 1), .02, 6);
        }
        return this;
    }

    /** Round posts and three bars from a to b, stops you but no bullets. */
    railing(colour: string, a: Point3, b: Point3, height = 1.05) {
        const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
        if (length < .1) return this;
        const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]), middle = at(a, b, .5), up = (p: Point3, y: number): Point3 => [p[0], p[1] + y, p[2]];
        for (const [y, radius] of [[height, .028], [height * .66, .017], [height * .34, .017]]) this.bar(colour, up(a, y), up(b, y), radius, 6);
        const posts = Math.max(1, Math.round(length / 1.5));
        for (let i = 0; i <= posts; i++) { const p = at(a, b, i / posts); this.bar(colour, p, up(p, height), .024, 6); }
        this.solids.push({
            min: [middle[0] - .05, a[1], middle[2] - length / 2], max: [middle[0] + .05, a[1] + height, middle[2] + length / 2],
            yaw: Math.abs(Math.sin(yaw)) < 1e-6 ? undefined : yaw, surface: "rail", open: true,
        });
        return this;
    }

    /** Two rails and rungs, `yaw` is the way the climber looks. */
    rungs(colour: string, x: number, z: number, bottom: number, top: number, yaw: number) {
        const cos = Math.cos(yaw), sin = Math.sin(yaw), height = top - bottom;
        for (const side of [-.25, .25]) this.bar(colour, [x + cos * side, bottom, z - sin * side], [x + cos * side, top, z - sin * side], .03);
        for (let i = 0; i < height / .3; i++) this.bar(colour, [x - cos * .25, bottom + .15 + i * .3, z + sin * .25], [x + cos * .25, bottom + .15 + i * .3, z - sin * .25], .016, 6);
        return this;
    }

    /** A pipe along one axis, with flanges. Shoot it and it leaks. */
    pipe(from: Point3, to: Point3, radius: number, holds: Pipe["holds"]) {
        const colour = PIPES[holds], d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
        const axis = d.findIndex(value => Math.abs(value) > .01), length = Math.abs(d[axis]);
        const foot: Point3 = d[axis] < 0 ? to : from;
        const point = (s: number): Point3 => { const p: Point3 = [...foot]; p[axis] += s; return p; };
        this.bar(colour, foot, point(length), radius, 14);
        for (let s = 0; s <= length; s += 3)
        {
            const start = Math.min(s, length - .1);
            this.drum(of("bare", "#8b9092"), point(start), point(start + .035), radius * 1.55, 14, false).drum(of("bare", "#8b9092"), point(start + .05), point(start + .085), radius * 1.55, 14, false);
        }
        const min: Point3 = [...foot], max: Point3 = [...foot];
        for (let k = 0; k < 3; k++) if (k === axis) max[k] += length; else { min[k] -= radius; max[k] += radius; }
        this.solids.push({ min, max, surface: "pipe", pipe: this.pipes.length });
        this.pipes.push({ from, to, radius, holds });
        return this;
    }

    /** A big wooden case with battens, `size` metres. */
    crate(x: number, y: number, z: number, size = 1.25) {
        const h = size / 2, t = .1, board = of("wood", "#b09470"), batten = of("wood", "#8f7650");
        this.box(board, [x - h + .025, y + .02, z - h + .025], [x + h - .025, y + size - .02, z + h - .025], { only: "mesh" });
        for (const a of [-1, 1]) for (const b of [-1, 1])
        {
            this.mesh.box(batten, { at: [x + a * (h - t / 2), y + h, z + b * (h - t / 2)], scale: [t, size, t] });
            this.mesh.box(batten, { at: [x, y + h + a * (h - t / 2), z + b * (h - t / 2)], scale: [size - t * 2, t, t] });
            this.mesh.box(batten, { at: [x + b * (h - t / 2), y + h + a * (h - t / 2), z], scale: [t, t, size - t * 2] });
        }
        for (const s of [-1, 1])
        {
            this.mesh.box(batten, { at: [x + s * (h - .012), y + h, z], scale: [.025, .1, size * 1.18], pitch: .72 });
            this.mesh.box(batten, { at: [x, y + h, z + s * (h - .012)], scale: [size * 1.18, .1, .025], roll: .72 });
        }
        this.solids.push({ min: [x - h, y, z - h], max: [x + h, y + size, z + h], surface: "wood" });
        return this;
    }
}

/** Width, height, depth of the props you bump into. */
const SIZES: Partial<Record<PropModel, Point3>> = {
    "barrel-red": [.6, .93, .6], "barrel-blue": [.54, .88, .54], "barrel-rust": [.48, .88, .48],
    "crate": [.53, .46, 1.16], "ammo-crate": [.82, .33, .48], "propane": [.32, .56, .32], "gas-bottle": [.4, .64, .4],
    "tool-chest": [.7, .5, .32], "desk": [2, .79, .9],
};

const PIPES: Record<Pipe["holds"], string> = { steam: "#c3c6c4", gas: "#d8a51f", water: "#2f7f93" };

const at = (a: Point3, b: Point3, t: number): Point3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
