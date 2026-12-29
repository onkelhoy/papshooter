import { containerMesh, LENGTH, type Container } from "@web-shooter/ship";

import { Model } from "./model";

/** float32 values per container on the GPU: place + turn, colour, line + number */
const STRIDE = 10;
/** metres to where a container loses its corrugations and bars */
const NEAR = 55;

export const BATCH_LAYOUT: GPUVertexBufferLayout = {
    arrayStride: STRIDE * 4, stepMode: "instance",
    attributes: [{ shaderLocation: 6, offset: 0, format: "float32x4" }, { shaderLocation: 7, offset: 16, format: "float32x4" }, { shaderLocation: 8, offset: 28, format: "float32x2" }],
};

/** All containers of one kind, in two draws: the near ones in full detail, the far ones plain. */
export class Batch {
    private readonly near: Model;
    private readonly far: Model;
    private readonly all: Float32Array;
    private readonly data: Float32Array<ArrayBuffer>;
    private buffer: GPUBuffer | null = null;
    private still: GPUBuffer | null = null;
    private split = [0, 0];
    private readonly count: number;

    constructor(kind: Container["kind"], containers: Container[]) {
        this.near = new Model(containerMesh(kind, true));
        this.far = new Model(containerMesh(kind, false));
        const list = containers.filter(container => container.kind === kind);
        this.count = list.length;
        this.all = new Float32Array(list.length * STRIDE);
        this.data = new Float32Array(list.length * STRIDE);
        list.forEach(({ at, turned, colour, line }, i) => {
            const value = parseInt(colour.slice(1), 16);
            // a hundred on top of the line says it's a long one
            this.all.set([...at, turned ? -1 : 1, (value >> 16) / 255, (value >> 8 & 255) / 255, (value & 255) / 255, (line < 0 ? 50 : line) + (LENGTH[kind] > 7 ? 100 : 0), i % 97, 0], i * STRIDE);
        });
    }

    forget() {
        this.near.buffers = this.far.buffers = null;
        this.buffer = this.still = null;
    }

    /** Sorts them into near (front of the buffer) and far (the back), leaves out what's behind `eye`. */
    sort(device: GPUDevice, eye: ArrayLike<number>, ahead: ArrayLike<number>) {
        const { all, data } = this;
        let near = 0, far = this.count;
        for (let i = 0; i < this.count; i++)
        {
            const at = i * STRIDE, x = all[at] - eye[0], y = all[at + 1] + 1.3 - eye[1], z = all[at + 2] - eye[2];
            if (x * ahead[0] + y * ahead[1] + z * ahead[2] < -7) continue;
            const to = x * x + y * y + z * z < NEAR * NEAR ? near++ : --far;
            for (let k = 0; k < STRIDE; k++) data[to * STRIDE + k] = all[at + k];
        }
        device.queue.writeBuffer(this.instances(device), 0, data);
        this.split = [near, far];
    }

    /** What `sort` left. */
    draw(pass: GPURenderPassEncoder, device: GPUDevice, slot: number) {
        const [near, far] = this.split;
        pass.setVertexBuffer(slot, this.buffer);
        if (near) this.near.upload(device).draw(pass, near);
        pass.setVertexBuffer(slot, this.buffer);
        if (far < this.count) this.far.upload(device).draw(pass, this.count - far, far);
    }

    /** Every one of them, plain, for the shadows. */
    drawAll(pass: GPURenderPassEncoder, device: GPUDevice, slot: number) {
        if (!this.still)
        {
            this.still = device.createBuffer({ label: "containers", size: Math.max(this.all.byteLength, 4), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
            device.queue.writeBuffer(this.still, 0, this.all as Float32Array<ArrayBuffer>);
        }
        pass.setVertexBuffer(slot, this.still);
        this.far.upload(device).draw(pass, this.count);
    }

    private instances(device: GPUDevice) {
        return this.buffer ??= device.createBuffer({ label: "containers", size: Math.max(this.data.byteLength, 4), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    }
}
