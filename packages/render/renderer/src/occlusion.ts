import type { Solid } from "@web-shooter/mover";
import { BEAM, BOW, STERN } from "@web-shooter/ship";

/** One cell is a metre. Where it starts, and how many there are. */
export const SKY_FROM = [-BEAM - 4, -4, BOW - 4] as const;
export const SKY_SIZE = [(BEAM + 4) * 2, 42, STERN - BOW + 8] as const;

/** Directions the light of the overcast comes from, more from above. */
const RAYS: [number, number, number, number][] = [];
for (const [up, count, weight] of [[1, 1, 1.4], [.78, 6, 1], [.4, 8, .62], [.06, 8, .3]])
{
    const flat = Math.sqrt(1 - up * up);
    for (let i = 0; i < count; i++) { const a = (i + up) / count * Math.PI * 2; RAYS.push([Math.cos(a) * flat, up, Math.sin(a) * flat, weight]); }
}
const TOTAL = RAYS.reduce((sum, ray) => sum + ray[3], 0);

/** How much of the sky each cubic metre of the ship sees, 0..255: soft shade between the towers, dark below deck. */
export function skyLight(solids: readonly Solid[]) {
    const [w, h, d] = SKY_SIZE, [ox, oy, oz] = SKY_FROM, full = new Uint8Array(w * h * d), out = new Uint8Array(w * h * d);
    const at = (x: number, y: number, z: number) => x + (y + z * h) * w;
    for (const { min, max, open, yaw, surface } of solids)
    {
        if (open || yaw || surface === "pipe") continue;
        // a cell is closed when the solid covers most of it, a thin wall counts too
        const from = [0, 1, 2].map(k => { const a = min[k] - [ox, oy, oz][k], b = max[k] - [ox, oy, oz][k]; return b - a < 1 ? [Math.floor((a + b) / 2), Math.floor((a + b) / 2)] : [Math.round(a), Math.round(b) - 1]; });
        const thin = [0, 1, 2].filter(k => max[k] - min[k] < .9).length;
        if (thin > 1) continue;
        for (let z = Math.max(0, from[2][0]); z <= Math.min(d - 1, from[2][1]); z++) for (let y = Math.max(0, from[1][0]); y <= Math.min(h - 1, from[1][1]); y++) for (let x = Math.max(0, from[0][0]); x <= Math.min(w - 1, from[0][1]); x++) full[at(x, y, z)] = 1;
    }
    for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    {
        const index = at(x, y, z);
        if (full[index]) continue;
        let seen = 0;
        for (const [dx, dy, dz, weight] of RAYS)
        {
            let px = x + .5, py = y + .5, pz = z + .5, blocked = false;
            for (let step = 0; step < 26; step++)
            {
                px += dx; py += dy; pz += dz;
                if (px < 0 || py >= h || pz < 0 || px >= w || pz >= d) break;
                if (full[at(px | 0, py | 0, pz | 0)]) { blocked = true; break; }
            }
            if (!blocked) seen += weight;
        }
        out[index] = Math.max(1, seen / TOTAL * 255);
    }
    // cells inside something take what's around them, so nothing gets a dark edge
    const spread = out.slice();
    for (let z = 1; z < d - 1; z++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++)
    {
        const index = at(x, y, z);
        if (!full[index]) continue;
        let sum = 0, count = 0;
        for (const next of [1, -1, w, -w, w * h, -w * h]) if (!full[index + next]) { sum += out[index + next]; count++; }
        spread[index] = count ? sum / count : 0;
    }
    return spread;
}
