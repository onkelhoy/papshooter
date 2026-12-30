import { createBindGroup, createBuffer, createPipeline, GameObject, loadTexture, type DrawUniforms, type LayerGPU } from "@papit/game-engine";
import { MESH_LAYOUT, SKINNED_MESH_LAYOUT } from "@papit/game-mesh";
import { Matrix4 } from "@papit/matrix";
import { cut, dry, hangingLamp, roomAt, SPEED, type Lamp, type Ship } from "@web-shooter/ship";

import { Batch, BATCH_LAYOUT } from "./batch";
import { daylight } from "./daylight";
import { lampLight } from "./lamplight";
import { Instance, Model } from "./model";
import { noiseCube } from "./noise";
import { SKY_SIZE, skyLight } from "./occlusion";
import { GRAIN, Particles } from "./particles";
import { swayAt, waterHeight, type Sway } from "./sea";
import { AIR, AIR_PIXELS } from "./shaders/air";
import { FRAME_LENGTH, LIGHTS } from "./shaders/common";
import { CARGO_DEPTH, CONTAINERS, HULL_DEPTH, INK, JOINTS, LIT, SHADOW, SKINNED, TEXTURED } from "./shaders/lit";
import { PARTICLES } from "./shaders/particles";
import { SEA, SEA_CELLS, SKY } from "./shaders/sea";
import { lettering, steel } from "./textures";

const SHADOW_SIZE = 4096;
/** Everything drawn on the hand is squeezed into the front of the depth range, so a wall never cuts the gun. */
const HAND_DEPTH = .08;

type Gpu = {
    device: GPUDevice;
    /** light that changes with the ship: of the sky, and of its lamps */
    sky: GPUTexture;
    lamps: GPUTexture[];
    frame: GPUBuffer;
    /** the frame with the light in the air, or without it, for the pass that draws that */
    group: GPUBindGroup | null;
    share: (air: GPUTextureView) => GPUBindGroup;
    air: Air;
    still: DrawUniforms;
    skinned: DrawUniforms;
    grains: GPUBuffer;
    shadow: Shadow;
    pipelines: Record<"lit" | "skinned" | "containers" | "textured" | "ink" | "sea" | "hull" | "cargo" | "sky" | "particles", GPURenderPipeline>;
};

/**
 * Draws the whole scene on a WebGPU layer of `@papit/game-engine`: ship, things on it, sky, sea, particles and
 * what's in your hands. Add it to the engine, put `Instance`s in `things` and `hands`.
 */
export class Stage extends GameObject {
    readonly things: Instance[] = [];
    readonly hands: Instance[] = [];
    readonly particles = new Particles(3000);
    readonly sway: Sway = { roll: 0, pitch: 0, heave: 0 };
    /** seconds, of the sea and the mist */
    time = 0;
    mist = 1;
    /** of the day, 0..24 */
    hour = 7.4;
    /** hours that go by in a second: a day takes a quarter of an hour */
    hours = 24 / 900;
    /** 0 stops the ship from swaying */
    swaying = 1;
    readonly flash = { at: [0, 0, 0] as ArrayLike<number>, power: 0 };

    private gpu: Gpu | null = null;
    private readonly ship = new Instance([]);
    private light = daylight(7.4);
    /** where the sun stood when the shadows were drawn */
    private baked: number[] = [];
    private readonly shadow = new Matrix4();
    private readonly values = new Float32Array(FRAME_LENGTH);
    private readonly drawing = new Float32Array(20 + JOINTS * 16);
    private readonly view = new Matrix4();
    private near: Hung[] = [];
    private batches: Batch[] = [];
    private sky = new Uint8Array();

    /** `textures` is where the steel pictures are. */
    constructor(private readonly target: LayerGPU, ship: Ship, private readonly textures = "/textures/steel") {
        super();
        this.name = "stage";
        this.ship.tint[3] = 1;
        this.board(ship);
    }

    /** Another ship. What stands on it is up to you. */
    board(ship: Ship) {
        const { things, near, gpu } = this;
        for (const { body } of near) if (body) things.splice(things.indexOf(body), 1);
        this.ship.models.splice(0, 1, new Model(ship.mesh));
        this.batches = (["forty", "twenty", "tunnel"] as const).map(kind => new Batch(kind, ship.containers));
        this.sky = skyLight(ship.solids);
        this.near = ship.lamps.map(lamp => {
            const [x, y, z] = lamp.at, body = lamp.cord ? new Instance([new Model(hangingLamp(lamp.cord))]) : null;
            if (body) { body.tint[3] = 1; things.push(body); }
            return { lamp, far: 0, at: [x, y, z], room: roomAt(x, y - (lamp.cord ?? 0), z), body, swing: [0, 0, 0, 0] };
        });
        this.baked = [];
        if (!gpu) return;
        this.writeSky(gpu.device, gpu.sky);
        lampLight(gpu.device, ship.lamps, gpu.lamps);
    }

    private writeSky(device: GPUDevice, texture: GPUTexture) {
        device.queue.writeTexture({ texture }, this.sky as Uint8Array<ArrayBuffer>, { bytesPerRow: SKY_SIZE[0], rowsPerImage: SKY_SIZE[1] }, [...SKY_SIZE]);
    }

    /** Resolves when everything is on the GPU. */
    prepare() { return this.target.setup(layer => this.create(layer)); }

    water(x: number, z: number) { return waterHeight(x, z, this.time, this.sway); }

    override update(dt: number) {
        this.time += dt;
        this.hour = (this.hour + dt * this.hours) % 24;
        this.light = daylight(this.hour);
        swayAt(this.time, this.sway, this.swaying);
        this.particles.update(dt);
        this.flash.power = Math.max(0, this.flash.power - dt * 16);
        for (const lamp of this.near) if (lamp.body) this.swing(lamp, dt);
    }

    /** A lamp on a cord hangs straight down while the ship leans under it, and swings on a little. */
    private swing({ lamp, at, body, swing }: Hung, dt: number) {
        const { matrix } = body!, cord = lamp.cord! + .22, pull = 9.8 / cord, step = Math.min(dt, .033);
        // the lean of the world as we see it from the deck, made a bit larger
        const lean = [this.sway.roll * 3.2, this.sway.pitch * 5];
        for (const k of [0, 1])
        {
            swing[k + 2] += ((lean[k] - swing[k]) * pull - swing[k + 2] * .22) * step;
            swing[k] += swing[k + 2] * step;
        }
        matrix.identity();
        matrix.translate(lamp.at[0], lamp.at[1], lamp.at[2]).rotateZ(swing[0]).rotateX(-swing[1]);
        for (let k = 0; k < 3; k++) at[k] = matrix[12 + k] - matrix[4 + k] * cord;
    }

    /** Hits a lamp so it swings harder. */
    nudge(from: ArrayLike<number>, direction: ArrayLike<number>, reach: number) {
        for (const { at, swing, body } of this.near)
        {
            if (!body) continue;
            const d = [at[0] - from[0], at[1] - from[1], at[2] - from[2]], t = d[0] * direction[0] + d[1] * direction[1] + d[2] * direction[2];
            if (t < 0 || t > reach || Math.hypot(d[0] - direction[0] * t, d[1] - direction[1] * t, d[2] - direction[2] * t) > .22) continue;
            swing[2] += direction[0] * 3.4; swing[3] += direction[2] * 3.4;
        }
    }

    override render(layer: LayerGPU) {
        if (!this.gpu) return;
        // the first use of the pass gives the layer its size
        const { pass } = layer, { pipelines, grains, device } = this.gpu;
        this.bakeShadow(layer);
        this.writeFrame(layer);
        const group = this.drawAir(layer);

        pass.setBindGroup(0, group);
        pass.setViewport(0, 0, layer.width, layer.height, HAND_DEPTH, 1);
        this.drawing.set(PLAIN);
        this.sortContainers(layer);
        for (const [hull, cargo] of [[pipelines.hull, pipelines.cargo], [pipelines.lit, pipelines.containers]])
        {
            pass.setPipeline(hull);
            this.gpu.still.bind(pass, 1, this.drawing.subarray(0, 20));
            this.ship.models[0].upload(device).draw(pass);
            pass.setPipeline(cargo);
            for (const batch of this.batches) batch.draw(pass, device, MESH_LAYOUT.length);
        }
        for (const thing of this.things) this.drawInstance(pass, thing);

        pass.setPipeline(pipelines.sky);
        pass.draw(3);
        pass.setPipeline(pipelines.sea);
        pass.draw(SEA_CELLS * SEA_CELLS * 6);

        if (this.particles.count)
        {
            device.queue.writeBuffer(grains, 0, this.particles.data, 0, this.particles.count * GRAIN);
            pass.setPipeline(pipelines.particles);
            pass.setVertexBuffer(0, grains);
            pass.draw(6, this.particles.count);
        }

        pass.setViewport(0, 0, layer.width, layer.height, 0, HAND_DEPTH);
        for (const thing of this.hands) this.drawInstance(pass, thing);
    }

    private sortContainers({ camera, device }: LayerGPU) {
        if (!camera) return;
        const world = camera.worldMatrix, eye = [camera.position.x, camera.position.y, camera.position.z], ahead = [-world[8], -world[9], -world[10]];
        for (const batch of this.batches) batch.sort(device, eye, ahead);
    }

    private drawInstance(pass: GPURenderPassEncoder, { models, matrix, tint, visible, joints }: Instance) {
        if (!visible) return;
        const { device, pipelines, still, skinned } = this.gpu!, { drawing: draw } = this;
        matrix.toFloat32(draw);
        draw.set(tint, 16);
        if (joints) draw.set(joints, 20);
        const scanned = !joints && !!models[0]?.group;
        pass.setPipeline(joints ? pipelines.skinned : scanned ? pipelines.textured : pipelines.lit);
        (joints ? skinned : still).bind(pass, 1, joints ? draw : draw.subarray(0, 20));
        if (scanned)
        {
            pass.setPipeline(pipelines.ink);
            for (const model of models) model.upload(device).draw(pass);
            pass.setPipeline(pipelines.textured);
        }
        for (const model of models)
        {
            if (scanned) pass.setBindGroup(2, model.group);
            model.upload(device).draw(pass);
        }
    }

    private writeFrame({ camera, width, height, device }: LayerGPU) {
        if (!camera) return;
        const { values, view, time, sway, flash } = this, world = camera.worldMatrix, eye = camera.position;
        view.set(camera.projectionMatrix);
        view.multiply(camera.viewMatrix).toFloat32(values);
        this.shadow.toFloat32(values, 16);

        const tan = Math.tan(camera.fov / 2), under = eye.y < this.water(eye.x, eye.z) - .02 && !dry(eye.x, eye.z) ? 1 : 0;
        const here = roomAt(eye.x, eye.y, eye.z);
        const put = (at: number, x: number, y: number, z: number, w: number) => { values[at] = x; values[at + 1] = y; values[at + 2] = z; values[at + 3] = w; };
        const lit = Math.min(LIGHTS, this.near.length);
        put(32, eye.x, eye.y, eye.z, time);
        const { to, sun, zenith, horizon, cloud, dome, bright, night } = this.light;
        put(36, to[0], to[1], to[2], lit);
        put(40, horizon[0], horizon[1], horizon[2], this.mist);
        put(44, sway.roll, sway.pitch, sway.heave, under);
        put(48, world[0], world[1], world[2], tan * width / height);
        put(52, world[4], world[5], world[6], tan);
        put(56, -world[8], -world[9], -world[10], here);
        put(60, flash.at[0], flash.at[1], flash.at[2], flash.power);
        put(64, sun[0], sun[1], sun[2], night);
        put(68, zenith[0], zenith[1], zenith[2], bright);
        put(72, cloud[0], cloud[1], cloud[2], time * SPEED % 8000);
                const hung = this.near.find(({ body }) => body);
        put(76, dome[0], dome[1], dome[2], 0);
        put(84, hung ? hung.at[0] - hung.lamp.at[0] : 0, hung ? hung.at[2] - hung.lamp.at[2] : 0, cut.fore, cut.aft);
        put(80, camera.projectionMatrix[10], camera.projectionMatrix[14], width, height);

        for (const entry of this.near)
        {
            const [x, y, z] = entry.at;
            // the ones in your own room come first
            entry.far = Math.hypot(x - eye.x, y - eye.y, z - eye.z) + (entry.room === here ? 0 : 25) + (entry.lamp.night && night < .02 ? 999 : 0);
        }
        this.near.sort((a, b) => a.far - b.far);
        for (let i = 0; i < lit; i++)
        {
            const { at, room, lamp: { colour, radius, night: late } } = this.near[i], on = late ? night : 1;
            put(88 + i * 8, at[0], at[1], at[2], radius);
            put(92 + i * 8, colour[0] * on, colour[1] * on, colour[2] * on, room);
        }
        device.queue.writeBuffer(this.gpu!.frame, 0, values);
    }

    private async create(layer: LayerGPU) {
        const { device } = layer, { samples } = layer.surface;
        for (const thing of [this.ship, ...this.things, ...this.hands]) for (const model of thing.models) model.buffers = model.group = null;
        for (const batch of this.batches) batch.forget();

        const frame = createBuffer(device, FRAME_LENGTH * 4, GPUBufferUsage.UNIFORM, "frame");
        const map = device.createTexture({ label: "shadow", size: [SHADOW_SIZE, SHADOW_SIZE], format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
        const both = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
        const sky = device.createTexture({ label: "sky light", dimension: "3d", size: [...SKY_SIZE], format: "r8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        this.writeSky(device, sky);
        const [colours, normals, roughness, letters] = await Promise.all([steel(device, "diff", this.textures), steel(device, "nor", this.textures), steel(device, "arm", this.textures), lettering(device)]);

        const seen = GPUShaderStage.FRAGMENT, picture = (binding: number, viewDimension: GPUTextureViewDimension) => ({ binding, visibility: seen, texture: { viewDimension } });
        const layout = device.createBindGroupLayout({
            label: "frame",
            entries: [
                { binding: 0, visibility: both, buffer: { type: "uniform" } },
                { binding: 1, visibility: seen, texture: { sampleType: "depth" } },
                { binding: 2, visibility: seen, sampler: { type: "comparison" } },
                picture(3, "3d"),
                { binding: 4, visibility: seen, sampler: {} },
                { binding: 5, visibility: seen, sampler: {} },
                ...[6, 7, 8, 9].map(binding => picture(binding, "2d-array")),
                picture(10, "2d"),
                ...[11, 12, 13].map(binding => picture(binding, "3d")),
            ],
        });
        const linear = { magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" } as const;
        const lamps = lampLight(device, this.near.map(({ lamp }) => lamp)), cubes = [noiseCube(device), ...lamps].map(texture => texture.createView());
        const share = (air: GPUTextureView) => createBindGroup(device, layout, [
            frame, map.createView(), device.createSampler({ compare: "less", magFilter: "linear", minFilter: "linear" }), sky.createView(),
            device.createSampler({ ...linear, maxAnisotropy: 4 }), device.createSampler({ ...linear, maxAnisotropy: 4, addressModeU: "repeat", addressModeV: "repeat", addressModeW: "repeat" }),
            ...[colours, normals, roughness, letters].map(texture => texture.createView({ dimension: "2d-array" })), air, ...cubes,
        ], "frame");
        const scan = device.createBindGroupLayout({ label: "scan", entries: [0, 1, 2].map(binding => picture(binding, "2d")) });
        await this.scans(device, scan);
        const still = layer.createUniforms(20, 256), skinned = layer.createUniforms(20 + JOINTS * 16, 32);
        const grainLayout: GPUVertexBufferLayout = {
            arrayStride: GRAIN * 4, stepMode: "instance",
            attributes: [0, 1, 2, 3].map(i => ({ shaderLocation: i, offset: i * 16, format: "float32x4" as const })),
        };

        const [hull, cargo, lit, skin, containers, textured, ink, sea, heaven, particles] = await Promise.all([
            createPipeline(device, { label: "hull depth", shader: HULL_DEPTH, buffers: MESH_LAYOUT, layout: [layout, still.layout], cull: "none", samples }),
            createPipeline(device, { label: "cargo depth", shader: CARGO_DEPTH, buffers: [...MESH_LAYOUT, BATCH_LAYOUT], layout: [layout, still.layout], cull: "none", samples }),
            createPipeline(device, { label: "lit", depthCompare: "less-equal", shader: LIT, buffers: MESH_LAYOUT, layout: [layout, still.layout], cull: "none", samples }),
            createPipeline(device, { label: "skinned", shader: SKINNED, buffers: SKINNED_MESH_LAYOUT, layout: [layout, skinned.layout], cull: "none", samples }),
            createPipeline(device, { label: "containers", depthCompare: "less-equal", shader: CONTAINERS, buffers: [...MESH_LAYOUT, BATCH_LAYOUT], layout: [layout, still.layout], cull: "none", samples }),
            createPipeline(device, { label: "textured", shader: TEXTURED, buffers: MESH_LAYOUT, layout: [layout, still.layout, scan], cull: "none", samples }),
            createPipeline(device, { label: "ink", shader: INK, buffers: MESH_LAYOUT, layout: [layout, still.layout], cull: "front", samples }),
            createPipeline(device, { label: "sea", shader: SEA, layout: [layout], cull: "none", blend: "alpha", samples }),
            createPipeline(device, { label: "sky", shader: SKY, layout: [layout], cull: "none", depthWrite: false, depthCompare: "less-equal", samples }),
            createPipeline(device, { label: "particles", shader: PARTICLES, buffers: [grainLayout], layout: [layout], cull: "none", blend: "alpha", depthWrite: false, samples }),
        ]);
        this.baked = [];

        const grains = createBuffer(device, this.particles.size * GRAIN * 4, GPUBufferUsage.VERTEX, "particles");
        const shadow = this.prepareShadow(device, map);
        this.gpu = { device, sky, lamps, frame, shadow, group: null, share, air: await this.prepareAir(device, layout, share, shadow), still, skinned, grains, pipelines: { hull, cargo, lit, skinned: skin, containers, textured, ink, sea, sky: heaven, particles } };
    }

    /** Puts the pictures of every scanned model on the GPU, each file once. */
    private async scans(device: GPUDevice, layout: GPUBindGroupLayout) {
        const files = new Map<string, Promise<GPUTexture>>(), groups = new Map<string, GPUBindGroup>();
        const load = (url: string, format: "rgba8unorm" | "rgba8unorm-srgb") => {
            if (!files.has(url)) files.set(url, loadTexture(device, url, { format }));
            return files.get(url)!;
        };
        await Promise.all([...new Set(this.things.flatMap(({ models }) => models))].map(async model => {
            if (!model.maps) return;
            const [colour, normal, rough] = model.maps, key = model.maps.join();
            const views = (await Promise.all([load(colour, "rgba8unorm-srgb"), load(normal, "rgba8unorm"), load(rough, "rgba8unorm")])).map(texture => texture.createView());
            if (!groups.has(key)) groups.set(key, createBindGroup(device, layout, views, "scan"));
            model.group = groups.get(key)!;
        }));
    }

    private async prepareAir(device: GPUDevice, frame: GPUBindGroupLayout, share: Gpu["share"], shadow: Shadow): Promise<Air> {
        const depths = device.createBindGroupLayout({ label: "air depth", entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "depth" } }] });
        const pipeline = await createPipeline(device, { label: "air", shader: AIR, layout: [frame, depths], cull: "none", depth: false, format: "rgba16float" });
        const none = device.createTexture({ label: "no air", size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING });
        const eye = createBuffer(device, 64, GPUBufferUsage.UNIFORM, "air view");
        return { pipeline, depths, bare: share(none.createView()), eye, view: createBindGroup(device, shadow.layout, [eye]), size: "", picture: null, depth: null, group: null };
    }

    /** The ship's depth and then the light in the air, both on a small picture. Gives the frame that has it. */
    private drawAir({ encoder, device, width, height }: LayerGPU) {
        const gpu = this.gpu!, { air, shadow } = gpu, size = [Math.ceil(width / AIR_PIXELS), Math.ceil(height / AIR_PIXELS)];
        if (air.size !== size.join())
        {
            air.picture?.destroy(); air.depth?.destroy();
            const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
            air.size = size.join();
            air.picture = device.createTexture({ label: "air", size, format: "rgba16float", usage });
            air.depth = device.createTexture({ label: "air depth", size, format: "depth32float", usage });
            air.group = createBindGroup(device, air.depths, [air.depth.createView()]);
            gpu.group = gpu.share(air.picture.createView());
        }
        device.queue.writeBuffer(air.eye, 0, this.values, 0, 16);
        const depth = encoder.beginRenderPass({ label: "air depth", colorAttachments: [], depthStencilAttachment: { view: air.depth!.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" } });
        this.drawPlain(depth, device, shadow, air.view);
        depth.end();
        const pass = encoder.beginRenderPass({ label: "air", colorAttachments: [{ view: air.picture!.createView(), loadOp: "clear", storeOp: "store" }] });
        pass.setPipeline(air.pipeline);
        pass.setBindGroup(0, air.bare);
        pass.setBindGroup(1, air.group);
        pass.draw(3);
        pass.end();
        return gpu.group!;
    }

    /** Only the shape of the ship and its cargo. */
    private drawPlain(pass: GPURenderPassEncoder, device: GPUDevice, { one, many }: Shadow, view: GPUBindGroup) {
        pass.setBindGroup(0, view);
        pass.setPipeline(one);
        this.ship.models[0].upload(device).draw(pass);
        pass.setPipeline(many);
        for (const batch of this.batches) batch.drawAll(pass, device, MESH_LAYOUT.length);
    }

    private prepareShadow(device: GPUDevice, map: GPUTexture): Shadow {
        const module = device.createShaderModule({ label: "shadow", code: SHADOW });
        const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "uniform" } }] });
        const make = (entryPoint: string, buffers: GPUVertexBufferLayout[]) => device.createRenderPipeline({
            label: "shadow", layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
            vertex: { module, entryPoint, buffers },
            primitive: { topology: "triangle-list", cullMode: "none" },
            depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less", depthBias: 2, depthBiasSlopeScale: 2 },
        });
        const view = createBuffer(device, 64, GPUBufferUsage.UNIFORM, "shadow view");
        return { map: map.createView(), view, group: createBindGroup(device, layout, [view]), layout, one: make("vertex", MESH_LAYOUT), many: make("many", [...MESH_LAYOUT, BATCH_LAYOUT]) };
    }

    /** The ship stays put and the sun creeps, so its shadows are only drawn again when it got somewhere. */
    private bakeShadow({ encoder, device }: LayerGPU) {
        const { to } = this.light, { map, view, group } = this.gpu!.shadow, last = this.baked;
        if (last.length && last[0] * to[0] + last[1] * to[1] + last[2] * to[2] > .999998) return;
        this.baked = [...to];
        const middle = [0, 10, -7];
        this.shadow.identity();
        this.shadow.orthographic(-84, 84, -84, 84, 1, 260, "webgpu").multiply(new Matrix4().lookAt(to.map((value, k) => value * 130 + middle[k]) as [number, number, number], middle as [number, number, number], [0, 1, 0]));
        device.queue.writeBuffer(view, 0, this.shadow.toFloat32() as Float32Array<ArrayBuffer>);

        const pass = encoder.beginRenderPass({ label: "shadow", colorAttachments: [], depthStencilAttachment: { view: map, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" } });
        this.drawPlain(pass, device, this.gpu!.shadow, group);
        pass.end();
    }
}

type Shadow = { map: GPUTextureView; view: GPUBuffer; group: GPUBindGroup; layout: GPUBindGroupLayout; one: GPURenderPipeline; many: GPURenderPipeline };

/** The small picture with the light in the air, and what it takes to draw it. */
type Air = {
    pipeline: GPURenderPipeline; depths: GPUBindGroupLayout; bare: GPUBindGroup; eye: GPUBuffer; view: GPUBindGroup;
    size: string; picture: GPUTexture | null; depth: GPUTexture | null; group: GPUBindGroup | null;
};

/** A lamp of the ship, where it is now, and for one on a cord how it swings: angles and speeds. */
type Hung = { lamp: Lamp; far: number; at: number[]; room: number; body: Instance | null; swing: number[] };

/** No turn, no tint, fully weathered. */
const PLAIN = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1];
