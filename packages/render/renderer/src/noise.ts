/** Cells along a side, the pattern repeats after them. */
const SIZE = 64;
/** Units until the ready-made layered noise repeats. */
export const LAYERED = 16;

/**
 * Two kinds of noise in a cube, so a shader reads one point instead of working out eight: red has a random value
 * per cell, green has three layers of it added up.
 */
export function noiseCube(device: GPUDevice) {
    const cells = new Float32Array(SIZE ** 3), data = new Uint8Array(SIZE ** 3 * 2);
    let seed = 90121;
    for (let i = 0; i < cells.length; i++) { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0; cells[i] = ((seed ^ seed >>> 13) >>> 0) / 2 ** 32; }

    const smooth = (t: number) => t * t * (3 - 2 * t), mix = (a: number, b: number, t: number) => a + (b - a) * t;
    /** the red noise, repeating after `period` cells and starting `from` */
    const noise = (x: number, y: number, z: number, period: number, from: number) => {
        const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = smooth(x - i), v = smooth(y - j), w = smooth(z - k);
        const at = (a: number, b: number, c: number) => cells[(i + a) % period + from + (((j + b) % period) + ((k + c) % period) * SIZE) * SIZE];
        return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
    };
    for (let z = 0, i = 0; z < SIZE; z++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++)
    {
        // in the middle of a texel
        const a = (x + .5) / SIZE * LAYERED, b = (y + .5) / SIZE * LAYERED, c = (z + .5) / SIZE * LAYERED;
        data[i * 2] = cells[i] * 255;
        data[i * 2 + 1] = (noise(a, b, c, LAYERED, 0) * .55 + noise(a * 2, b * 2, c * 2, LAYERED * 2, LAYERED) * .29 + noise(a * 4, b * 4, c * 4, SIZE, 0) * .16) * 255;
    }
    const texture = device.createTexture({ label: "noise", dimension: "3d", size: [SIZE, SIZE, SIZE], format: "rg8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture }, data, { bytesPerRow: SIZE * 2, rowsPerImage: SIZE }, [SIZE, SIZE, SIZE]);
    return texture;
}
