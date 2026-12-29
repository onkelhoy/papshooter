import { LINES } from "@web-shooter/ship";

import { drawPictures } from "./pictures";

/** Layers of the steel textures, the shader's `LAYER_*`. */
const LAYERS = ["green_metal_rust", "metal_plate", "plywood", "blue_metal_plate", "rust_coarse_01", "rusty_metal_02"];
const SIZE = 1024;

/** All layers of one kind (`diff`, `nor` or `arm`) as one array texture with every mipmap. */
export async function steel(device: GPUDevice, kind: "diff" | "nor" | "arm", base: string) {
    const images = await Promise.all(LAYERS.map(async name => {
        const response = await fetch(`${base}/${name}_${kind}.jpg`);
        if (!response.ok) throw new Error(`texture ${name}_${kind} is missing`);
        return createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
    }));
    return layered(device, images, kind === "diff" ? "rgba8unorm-srgb" : "rgba8unorm", `steel ${kind}`);
}

async function layered(device: GPUDevice, images: (ImageBitmap | OffscreenCanvas)[], format: GPUTextureFormat, label: string) {
    const size = images[0].width, levels = Math.log2(size) + 1;
    const texture = device.createTexture({ label, format, size: [size, size, images.length], mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    await Promise.all(images.map(async (image, layer) => {
        for (let level = 0; level < levels; level++)
        {
            const side = size >> level, source = level ? await createImageBitmap(image, { resizeWidth: side, resizeHeight: side, resizeQuality: "high" }) : image;
            device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel: level, origin: [0, 0, layer] }, [side, side]);
        }
    }));
    return texture;
}

/** What's written and drawn on the ship. Layer 2: pictures, see `drawPictures`. Layer 0: names (2 x 7) and small print for containers, layer 1: the ship's own name. */
export function lettering(device: GPUDevice) {
    const size = SIZE * 2, sheet = () => {
        const canvas = new OffscreenCanvas(size, size), c = canvas.getContext("2d")!;
        c.fillStyle = "#000"; c.fillRect(0, 0, size, size);
        c.fillStyle = "#fff"; c.textBaseline = "middle"; c.textAlign = "center";
        return { canvas, c };
    };
    const fit = (c: OffscreenCanvasRenderingContext2D, text: string, x: number, y: number, width: number, height: number, font: string) => {
        c.font = font.replace("SIZE", `${height}px`);
        const wide = c.measureText(text).width, scale = Math.min(1, width / wide);
        c.save(); c.translate(x, y); c.scale(scale, 1); c.fillText(text, 0, height * .04); c.restore();
    };
    const names = sheet(), fonts = ["900 SIZE 'Arial Black', Impact, sans-serif", "800 SIZE 'Helvetica Neue', Arial, sans-serif", "italic 900 SIZE Arial, sans-serif", "700 SIZE Futura, 'Avenir Next', sans-serif", "900 SIZE 'Avenir Next Condensed', Impact, sans-serif"];
    LINES.forEach((name, i) => fit(names.c, name, (i % 2 + .5) * 1024, (Math.floor(i / 2) + .5) * 256, 960, 190, fonts[i % fonts.length]));
    for (let i = 0; i < 8; i++)
    {
        // owner code, number and check digit, type below, like the real ones
        const x = (i % 4 + .5) * 512, y = 1792 + (Math.floor(i / 4) + .5) * 128, code = LINES[i].slice(0, 3).toUpperCase() + "U";
        fit(names.c, `${code} ${481390 + i * 7351} ${i}`, x, y - 26, 490, 58, "700 SIZE 'Helvetica Neue', Arial, sans-serif");
        fit(names.c, i % 2 ? "45G1  MAX 30 480 KG" : "42G1  TARE 3 750 KG", x, y + 34, 440, 38, "600 SIZE 'Helvetica Neue', Arial, sans-serif");
    }
    const own = sheet();
    fit(own.c, "PAPIT", 1024, 512, 2000, 900, "900 SIZE 'Arial Black', 'Helvetica Neue', sans-serif");
    fit(own.c, "PAPIT NORDSJÖN", 1024, 1152, 2000, 200, "800 SIZE 'Avenir Next', 'Helvetica Neue', sans-serif");
    fit(own.c, "PAPIT NORDSJÖN", 1024, 1392, 1500, 150, "800 SIZE 'Avenir Next', 'Helvetica Neue', sans-serif");
    fit(own.c, "GÖTEBORG", 1024, 1510, 1500, 90, "700 SIZE 'Avenir Next', 'Helvetica Neue', sans-serif");
    return layered(device, [names.canvas, own.canvas, drawPictures(size)], "rgba8unorm", "lettering");
}
