import { MeshBuilder, rgba, type Mesh } from "@papit/game-mesh";
import type { Point3 } from "@web-shooter/mover";

import { of } from "./materials";

/** A smooth skin over a grid of points. */
export function skin(grid: Point3[][], colour: string): Mesh {
    const rows = grid.length, columns = grid[0].length, paint = rgba(colour);
    const p = (i: number, j: number) => grid[Math.max(0, Math.min(rows - 1, i))][Math.max(0, Math.min(columns - 1, j))];
    // a tube closes on itself, its seam gets one normal
    const round = grid.every(row => row[0].every((value, k) => Math.abs(value - row[columns - 1][k]) < 1e-6));
    const normal = (i: number, j: number): Point3 => {
        const a = p(i - 1, j), b = p(i + 1, j);
        const c = round && j === 0 ? p(i, columns - 2) : p(i, j - 1), d = round && j === columns - 1 ? p(i, 1) : p(i, j + 1);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
        const n: Point3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], length = Math.hypot(...n) || 1;
        return [n[0] / length, n[1] / length, n[2] / length];
    };
    const count = (rows - 1) * (columns - 1) * 6;
    const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), colors = new Float32Array(count * 4);
    let at = 0;
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < columns - 1; j++)
    {
        for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]])
        {
            positions.set(p(i + di, j + dj), at * 3);
            normals.set(normal(i + di, j + dj), at * 3);
            colors.set(paint, at * 4);
            at++;
        }
    }
    return { positions, normals, colors } as Mesh;
}

/** A round bar between any two points, thicker at one end if you like. */
export function tube(colour: string, from: Point3, to: Point3, r0: number, r1 = r0, sides = 12): Mesh {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], length = Math.hypot(...d) || 1, w = d.map(value => value / length);
    const helper = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
    const u = unit(cross(helper, w)), v = cross(w, u);
    const ring = (at: Point3, radius: number) => Array.from({ length: sides + 1 }, (_, i): Point3 => {
        const a = i % sides / sides * Math.PI * 2, c = Math.cos(a) * radius, s = Math.sin(a) * radius;
        return [at[0] + u[0] * c + v[0] * s, at[1] + u[1] * c + v[1] * s, at[2] + u[2] * c + v[2] * s];
    });
    return skin([ring(from, r0), ring(to, r1)], colour);
}

/** The flat end of a tube. */
export function disc(colour: string, at: Point3, towards: Point3, radius: number, sides = 12): Mesh {
    const mesh = tube(colour, at, [at[0] + towards[0] * .001, at[1] + towards[1] * .001, at[2] + towards[2] * .001], 0, radius, sides);
    for (let i = 0; i < mesh.normals.length; i += 3) mesh.normals.set(towards, i);
    return mesh;
}

export function ball(colour: string, at: Point3, radius: Point3, sides = 20): Mesh {
    const rows = sides >> 1;
    return skin(Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: sides + 1 }, (_, j): Point3 => {
        const a = (i / rows - .5) * Math.PI, b = j % sides / sides * Math.PI * 2;
        return [at[0] + Math.cos(a) * Math.cos(b) * radius[0], at[1] + Math.sin(a) * radius[1], at[2] + Math.cos(a) * Math.sin(b) * radius[2]];
    })), colour);
}

/** A bulb in a wire cage on `cord` metres of cable, hanging down from 0 0 0. */
export function hangingLamp(cord: number): Mesh {
    const b = new MeshBuilder(), black = of("rubber", "#1b1d1f"), wire = of("bare", "#a4a9aa");
    b.add(tube(black, [0, 0, 0], [0, -cord, 0], .012, .012, 6)).add(tube(black, [0, -cord, 0], [0, -cord - .12, 0], .035, .05, 14));
    b.add(tube(wire, [0, -cord - .08, 0], [0, -cord - .15, 0], .05, .19, 24)).add(ball(of("glow", "#ffe2a8"), [0, -cord - .22, 0], [.055, .075, .055], 16));
    for (let i = 0; i < 6; i++)
    {
        const a = i / 6 * Math.PI * 2, x = Math.cos(a) * .1, z = Math.sin(a) * .1;
        b.add(tube(wire, [x, -cord - .13, z], [x, -cord - .3, z], .004, .004, 5)).add(tube(wire, [x, -cord - .3, z], [0, -cord - .35, 0], .004, .004, 5));
    }
    return b.build();
}

const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: number[]) => { const length = Math.hypot(...v) || 1; return v.map(value => value / length); };
