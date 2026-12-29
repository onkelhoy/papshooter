import type { Mesh } from "@papit/game-mesh";

/** Everything of a mesh moves with one joint. */
export function bound(mesh: Mesh, joint: number): Mesh {
    const count = mesh.positions.length / 3, joints = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { joints[i * 4] = joint; weights[i * 4] = 1; }
    return { ...mesh, joints, weights } as Mesh;
}

/** Rounds off the flat sides: corners at the same place share one normal. */
function rounded(positions: Float32Array, normals: Float32Array) {
    const sums = new Map<string, number[]>(), key = (i: number) => [0, 1, 2].map(k => Math.round(positions[i + k] * 500)).join();
    for (let i = 0; i < positions.length; i += 3) { const sum = sums.get(key(i)) ?? [0, 0, 0]; for (let k = 0; k < 3; k++) sum[k] += normals[i + k]; sums.set(key(i), sum); }
    for (let i = 0; i < positions.length; i += 3) { const sum = sums.get(key(i))!, size = Math.hypot(...sum) || 1; for (let k = 0; k < 3; k++) normals[i + k] = sum[k] / size; }
}

/** Repaints by body part. Triangles all on bones without a colour are left out. */
export function dress(mesh: Mesh, joints: string[], paint: (bone: string) => string | null): Mesh {
    const { positions, normals, joints: bones, weights, indices } = mesh, keep: number[] = [], count = indices?.length ?? positions.length / 3;
    const bone = (v: number) => { let best = 0; for (let k = 1; k < 4; k++) if (weights![v * 4 + k] > weights![v * 4 + best]) best = k; return joints[bones![v * 4 + best]]; };
    for (let i = 0; i < count; i += 3)
    {
        const corners = [0, 1, 2].map(k => indices ? indices[i + k] : i + k);
        if (corners.every(v => paint(bone(v)) === null)) continue;
        keep.push(...corners);
    }
    const out = { positions: new Float32Array(keep.length * 3), normals: new Float32Array(keep.length * 3), colors: new Float32Array(keep.length * 4), joints: new Uint16Array(keep.length * 4), weights: new Float32Array(keep.length * 4) };
    keep.forEach((v, i) => {
        out.positions.set(positions.subarray(v * 3, v * 3 + 3), i * 3);
        out.normals.set(normals.subarray(v * 3, v * 3 + 3), i * 3);
        out.joints.set(bones!.subarray(v * 4, v * 4 + 4), i * 4);
        out.weights.set(weights!.subarray(v * 4, v * 4 + 4), i * 4);
        out.colors.set(rgb(paint(bone(v)) ?? "#000000"), i * 4);
    });
    rounded(out.positions, out.normals);
    return out as unknown as Mesh;
}

/** One mesh out of several. */
export function joined(parts: Mesh[]): Mesh {
    const all = (key: "positions" | "normals" | "colors" | "weights") => { const out = new Float32Array(parts.reduce((sum, part) => sum + part[key]!.length, 0)); let at = 0; for (const part of parts) { out.set(part[key]!, at); at += part[key]!.length; } return out; };
    const joints = new Uint16Array(parts.reduce((sum, part) => sum + part.joints!.length, 0));
    let at = 0;
    for (const part of parts) { joints.set(part.joints!, at); at += part.joints!.length; }
    return { positions: all("positions"), normals: all("normals"), colors: all("colors"), weights: all("weights"), joints } as unknown as Mesh;
}

const rgb = (colour: string) => { const value = parseInt(colour.slice(1), 16); return [(value >> 16) / 255, (value >> 8 & 255) / 255, (value & 255) / 255, 1]; };
