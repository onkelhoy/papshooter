import type { Mesh } from "@papit/game-mesh";
import type { Point3 } from "@web-shooter/mover";

import { DECK, cut, gone, moved } from "./hull";
import type { Ship } from "./types";

/** Takes the cuts of this size out of the long ship and moves both ends up to the house. */
export function shorten(ship: Ship): Ship {
    if (!cut.fore && !cut.aft) return ship;
    const move = ([x, y, z]: Point3): Point3 => [x, y, moved(z, y)], here = ({ at }: { at: Point3 }) => !gone(at[2], at[1]);
    const put = <T extends { at: Point3 }>(list: T[]) => list.filter(here).map(entry => ({ ...entry, at: move(entry.at) }));
    return {
        ...ship,
        mesh: shortMesh(ship.mesh),
        solids: ship.solids.flatMap(solid => {
            const { min, max, yaw } = solid, y = min[1] < DECK - .01 && max[1] < DECK + .01 ? min[1] : DECK;
            if (yaw)
            {
                // turned round its middle, so it moves in one piece
                const middle = (min[2] + max[2]) / 2, by = moved(middle, y) - middle;
                return gone(middle, y) ? [] : [{ ...solid, min: [min[0], min[1], min[2] + by] as Point3, max: [max[0], max[1], max[2] + by] as Point3 }];
            }
            const from = moved(min[2], y), to = moved(max[2], y);
            return to - from < .001 ? [] : [{ ...solid, min: [min[0], min[1], from] as Point3, max: [max[0], max[1], to] as Point3 }];
        }),
        containers: put(ship.containers), props: put(ship.props), lamps: put(ship.lamps), spawns: put(ship.spawns), guns: put(ship.guns),
        ladders: ship.ladders.filter(({ z, bottom }) => !gone(z, bottom)).map(ladder => ({ ...ladder, z: moved(ladder.z, ladder.bottom), exit: move(ladder.exit) })),
        // solids know them by number, so none is left out
        pipes: ship.pipes.map(pipe => ({ ...pipe, from: move(pipe.from), to: move(pipe.to) })),
        vents: ship.vents.map(move), funnel: move(ship.funnel), bow: ship.bow + cut.fore, stern: ship.stern - cut.aft,
    };
}

function shortMesh({ positions: p, normals, colors, ...rest }: Mesh): Mesh {
    const kept: number[] = [];
    for (let i = 0; i < p.length; i += 9) if (![2, 5, 8].every(k => gone(p[i + k], p[i + k - 1]))) kept.push(i / 9);
    const out = { positions: new Float32Array(kept.length * 9), normals: new Float32Array(kept.length * 9), colors: new Float32Array(kept.length * 12) };
    kept.forEach((from, to) => {
        out.positions.set(p.subarray(from * 9, from * 9 + 9), to * 9);
        out.normals.set(normals.subarray(from * 9, from * 9 + 9), to * 9);
        out.colors.set(colors!.subarray(from * 12, from * 12 + 12), to * 12);
        for (let k = 0; k < 9; k += 3) out.positions[to * 9 + k + 2] = moved(p[from * 9 + k + 2], p[from * 9 + k + 1]);
    });
    return { ...rest, ...out };
}
