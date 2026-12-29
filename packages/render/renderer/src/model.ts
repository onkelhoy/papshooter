import { loadGLTF, uploadGPU, type GLTF, type GLTFNode, type Mesh, type MeshBuffers } from "@papit/game-mesh";
import { Matrix4 } from "@papit/matrix";
import { Quaternion } from "@papit/quaternion";

/** Pictures of a scanned model: colour, normals, and occlusion + roughness + metal. */
export type Maps = [string, string, string];

/** A mesh the stage can draw. It goes to the GPU at its first draw, and again when the GPU was lost. */
export class Model {
    buffers: MeshBuffers | null = null;
    /** the pictures on the GPU, the stage makes it */
    group: GPUBindGroup | null = null;

    constructor(readonly mesh: Mesh, readonly maps: Maps | null = null) { }

    upload(device: GPUDevice) { return this.buffers ??= uploadGPU(device, this.mesh); }
}

/** One thing in the scene: a model somewhere. */
export class Instance {
    readonly matrix = new Matrix4();
    /** rgb times the colours, then how dirty 0..1 */
    readonly tint = new Float32Array([1, 1, 1, 0]);
    visible = true;
    /** joint matrices of a skinned model */
    joints: Float32Array | null = null;

    constructor(readonly models: Model[]) { }
}

/** glTF colours are linear, `MeshBuilder` ones sRGB: everything here is sRGB. */
export function toSRGB(mesh: Mesh): Mesh {
    const { colors } = mesh;
    if (!colors) return mesh;
    const out = new Float32Array(colors.length);
    for (let i = 0; i < colors.length; i++) out[i] = i % 4 === 3 ? 1 : Math.pow(colors[i], 1 / 2.2);
    return { ...mesh, colors: out };
}

/** A skinned file: its models stay in bind space, use `rig()` for the joints. */
export async function loadSkinned(url: string): Promise<{ gltf: GLTF; models: Model[] }> {
    const gltf = await loadGLTF(url);
    return { gltf, models: gltf.meshes.flatMap(({ primitives }) => primitives.map(mesh => new Model(toSRGB(mesh)))) };
}

/** A file as still models, every mesh put where its nodes place it. `skip` leaves nodes out by name, `maps` has pictures by `mesh.primitive`. */
export async function loadStill(url: string, skip: (name: string) => boolean = () => false, maps: Record<string, Maps> = {}): Promise<Model[]> {
    const gltf = await loadGLTF(url), models: Model[] = [];
    const visit = (index: number, parent: Matrix4) => {
        const node = gltf.nodes[index], world = new Matrix4(parent).multiply(local(node));
        if (node.mesh !== undefined && !skip(node.name ?? ""))
        {
            // a skin ignores its node, the vertices are in bind space already
            const place = node.skin === undefined ? world : new Matrix4();
            gltf.meshes[node.mesh].primitives.forEach((mesh, i) => models.push(new Model(moved(toSRGB(mesh), place), maps[`${node.mesh}.${i}`] ?? null)));
        }
        for (const child of node.children) visit(child, world);
    };
    for (const root of gltf.roots) visit(root, new Matrix4());
    return models;
}

function local(node: GLTFNode) {
    if (node.matrix) return new Matrix4(node.matrix);
    const out = new Quaternion(node.rotation).writeMatrix(new Float64Array(16), node.translation);
    return new Matrix4(out).scale(...node.scale);
}

function moved(mesh: Mesh, matrix: Matrix4): Mesh {
    const positions = new Float32Array(mesh.positions.length), normals = new Float32Array(mesh.normals.length), m = matrix;
    for (let i = 0; i < positions.length; i += 3)
    {
        const [x, y, z] = mesh.positions.subarray(i, i + 3), [a, b, c] = mesh.normals.subarray(i, i + 3);
        for (let k = 0; k < 3; k++)
        {
            positions[i + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
            normals[i + k] = m[k] * a + m[4 + k] * b + m[8 + k] * c;
        }
    }
    return { ...mesh, positions, normals };
}
