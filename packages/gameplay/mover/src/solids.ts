import { rayBox } from "@papit/box-intersection";

import type { Point3, Solid, SolidHit } from "./types";

const CELL = 4;
const NONE: readonly Solid[] = [];

/** All the boxes of a map: which are near a spot, and what a ray hits first. */
export class Solids {
    private readonly cells = new Map<number, Solid[]>();

    constructor(public list: readonly Solid[]) { this.fill(list); }

    /** Another map. */
    fill(list: readonly Solid[]) {
        this.list = list;
        this.cells.clear();
        for (const solid of list) this.place(solid);
    }

    /** Boxes in the cell of x / z, enough for anything up to 1 m around it. */
    near(x: number, z: number): readonly Solid[] {
        return this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE;
    }

    /** The first box from `from` along the unit `direction`, railings are skipped. */
    cast(from: Point3, direction: Point3, reach: number): SolidHit | null {
        let best: SolidHit | null = null;
        for (const solid of this.list)
        {
            if (solid.open) continue;
            const { min, max } = solid;
            const centre = solid.yaw ? middle(solid) : null;
            const origin = centre ? turn(from, centre, -solid.yaw!) : from;
            const along = centre ? turn(direction, ZERO, -solid.yaw!) : direction;
            if (misses(origin, along, min, max, best?.t ?? reach)) continue;

            const hit = rayBox(point(origin), point(along), {
                x: min[0], y: min[1], z: min[2], w: max[0] - min[0], h: max[1] - min[1], d: max[2] - min[2],
            });
            if (!hit || hit.t <= 0 || hit.t > (best?.t ?? reach)) continue;
            const normal: Point3 = [hit.normal.x, hit.normal.y, hit.normal.z];
            best = {
                t: hit.t, solid,
                normal: centre ? turn(normal, ZERO, solid.yaw!) : normal,
                point: [from[0] + direction[0] * hit.t, from[1] + direction[1] * hit.t, from[2] + direction[2] * hit.t],
            };
        }
        return best;
    }

    private place(solid: Solid) {
        const { min, max } = solid;
        // a turned box covers at most its diagonal
        const [cx, , cz] = middle(solid);
        const reach = Math.hypot(max[0] - min[0], max[2] - min[2]) / 2;
        const halfX = (solid.yaw ? reach : (max[0] - min[0]) / 2) + 1, halfZ = (solid.yaw ? reach : (max[2] - min[2]) / 2) + 1;
        for (let i = Math.floor((cx - halfX) / CELL); i <= Math.floor((cx + halfX) / CELL); i++)
        {
            for (let j = Math.floor((cz - halfZ) / CELL); j <= Math.floor((cz + halfZ) / CELL); j++)
            {
                const cell = this.cells.get(key(i, j));
                if (cell) cell.push(solid);
                else this.cells.set(key(i, j), [solid]);
            }
        }
    }
}

const ZERO: Point3 = [0, 0, 0];
const key = (i: number, j: number) => (i + 512) * 1024 + j + 512;
const point = ([x, y, z]: Point3) => ({ x, y, z });
const middle = ({ min, max }: Solid): Point3 => [(min[0] + max[0]) / 2, 0, (min[2] + max[2]) / 2];

/** Round the y axis through `centre`, +x turns toward -z like a Y rotation. */
export function turn(p: Point3, centre: Point3, yaw: number): Point3 {
    const cos = Math.cos(yaw), sin = Math.sin(yaw), x = p[0] - centre[0], z = p[2] - centre[2];
    return [centre[0] + x * cos + z * sin, p[1], centre[2] - x * sin + z * cos];
}

/** Cheap no: the box is out of reach on an axis, so most boxes never get to the exact test. */
function misses(from: Point3, direction: Point3, min: Point3, max: Point3, reach: number) {
    for (let k = 0; k < 3; k++)
    {
        const end = from[k] + direction[k] * reach;
        if (Math.max(from[k], end) < min[k] || Math.min(from[k], end) > max[k]) return true;
    }
    return false;
}
