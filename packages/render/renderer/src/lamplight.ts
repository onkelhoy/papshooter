import { roomAt, type Lamp } from "@web-shooter/ship";

import { SKY_FROM, SKY_SIZE } from "./occlusion";

/** Cells per metre. */
const FINE = 2;
/** The brightest light a cell can hold. */
export const BRIGHTEST = 6;

/**
 * The light of every lamp where it hangs still, worked out once for each half metre of the ship: how much of it in
 * the first texture (as a square root, that keeps the dark parts fine) and where most of it comes from in the
 * second, with how much of it swings on a cord in alpha. A lamp only lights its own room. Outside are the lamps for the night.
 */
export function lampLight(device: GPUDevice, lamps: readonly Lamp[], into?: readonly GPUTexture[]) {
    const [w, h, d] = SKY_SIZE.map(size => size * FINE), count = w * h * d, sum = new Float32Array(count * 3), way = new Float32Array(count * 3);
    const swings = new Float32Array(count);
    for (const { at: top, colour, radius, cord = 0 } of lamps)
    {
        const at = [top[0], top[1] - cord, top[2]], room = roomAt(at[0], at[1], at[2]), light = colour.map(value => value ** 2.2), bright = light[0] * .3 + light[1] * .6 + light[2] * .1;
        const from = at.map((value, k) => Math.max(0, Math.floor((value - radius - SKY_FROM[k]) * FINE))), to = at.map((value, k) => Math.min([w, h, d][k] - 1, Math.ceil((value + radius - SKY_FROM[k]) * FINE)));
        for (let z = from[2]; z <= to[2]; z++) for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++)
        {
            const p = [(x + .5) / FINE + SKY_FROM[0], (y + .5) / FINE + SKY_FROM[1], (z + .5) / FINE + SKY_FROM[2]], dx = at[0] - p[0], dy = at[1] - p[1], dz = at[2] - p[2], far = Math.hypot(dx, dy, dz);
            if (far >= radius || roomAt(p[0], p[1], p[2]) !== room) continue;
            const edge = 1 - (far / radius) ** 4, power = edge * edge * 13 / (far * far + 1.6), i = (x + (y + z * h) * w) * 3;
            for (let k = 0; k < 3; k++) { sum[i + k] += light[k] * power; way[i + k] += [dx, dy, dz][k] / Math.max(far, .3) * power * bright; }
            if (cord) swings[i / 3] += power * bright;
        }
    }
    const lights = new Uint8Array(count * 4), ways = new Uint8Array(count * 4).fill(128);
    for (let i = 0; i < count; i++) ways[i * 4 + 3] = 0;
    for (let i = 0; i < count; i++)
    {
        const bright = sum[i * 3] * .3 + sum[i * 3 + 1] * .6 + sum[i * 3 + 2] * .1;
        if (!bright) continue;
        ways[i * 4 + 3] = swings[i] / bright * 255;
        for (let k = 0; k < 3; k++)
        {
            lights[i * 4 + k] = Math.sqrt(Math.min(1, sum[i * 3 + k] / BRIGHTEST)) * 255;
            ways[i * 4 + k] = 127.5 + way[i * 3 + k] / bright * 127;
        }
    }
    return [lights, ways].map((data, i) => {
        const texture = into?.[i] ?? device.createTexture({ label: i ? "lamp ways" : "lamp light", dimension: "3d", size: [w, h, d], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        device.queue.writeTexture({ texture }, data, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, d]);
        return texture;
    });
}
