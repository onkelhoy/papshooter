import { MeshBuilder, rig, sample, type GLTF, type Mesh, type Rig } from "@papit/game-mesh";
import { Matrix4 } from "@papit/matrix";
import type { Point3 } from "@web-shooter/mover";
import { Instance, loadSkinned, Model, type Stage } from "@web-shooter/renderer";
import { ball, skin, tube, type Spawn } from "@web-shooter/ship";

const LINES = ["Welcome aboard. Wipe your boots.", "Yellow ladders. Remember them, if you go over the side.", "Mind the gas lines down there.", "Forty years at sea and I still don't swim here.", "Steady as she goes."];
const NAVY = "#1c2740", TROUSERS = "#15181d", GOLD = "#d0a640", WHITE = "#e8eaec", BEARD = "#c9c6bf", SKIN = "#c08f6e";
const WALK = 1.15;

type Look = { gltf: GLTF; model: Model };

/** The sailor from polywar in the captain's clothes: his helmet comes off, the cap and the beard go on. */
export async function loadCaptain(): Promise<Look> {
    const { gltf, models } = await loadSkinned("/models/sailor.glb"), joints = gltf.skins[0].joints.map(index => gltf.nodes[index].name ?? "");
    const parts = [...models.map(({ mesh }, i) => dress(mesh, joints, i === 0)), hat(joints.indexOf("head")), ...(["L", "R"] as const).map(side => cuff(joints.indexOf(`forearm.${side}`), side === "L" ? 1 : -1))];
    return { gltf, model: new Model(joined(parts)) };
}

/** Four gold stripes round a sleeve, in bind space where the arms are stretched out. */
function cuff(joint: number, side: number): Mesh {
    const b = new MeshBuilder();
    const at = (x: number): Point3 => [side * x, 1.384, -.087 + (x - .53) * .075];
    b.add(tube(NAVY, at(.66), at(.775), .049, .045, 24));
    for (let i = 0; i < 4; i++) b.add(tube(GOLD, at(.694 + i * .018), at(.703 + i * .018), .0495, .0495, 24));
    return bound(b.build(), joint);
}

/** Everything of a mesh moves with one joint. */
function bound(mesh: Mesh, joint: number): Mesh {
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

/** Repaints by body part, and leaves the triangles of the helmet out. */
function dress(mesh: Mesh, joints: string[], cloth: boolean): Mesh {
    const { positions, normals, joints: bones, weights, indices } = mesh, keep: number[] = [], count = indices?.length ?? positions.length / 3;
    const bone = (v: number) => { let best = 0; for (let k = 1; k < 4; k++) if (weights![v * 4 + k] > weights![v * 4 + best]) best = k; return joints[bones![v * 4 + best]]; };
    for (let i = 0; i < count; i += 3)
    {
        const corners = [0, 1, 2].map(k => indices ? indices[i + k] : i + k);
        if (cloth && corners.every(v => bone(v) === "head")) continue;
        keep.push(...corners);
    }
    const out = { positions: new Float32Array(keep.length * 3), normals: new Float32Array(keep.length * 3), colors: new Float32Array(keep.length * 4), joints: new Uint16Array(keep.length * 4), weights: new Float32Array(keep.length * 4) };
    keep.forEach((v, i) => {
        out.positions.set(positions.subarray(v * 3, v * 3 + 3), i * 3);
        out.normals.set(normals.subarray(v * 3, v * 3 + 3), i * 3);
        out.joints.set(bones!.subarray(v * 4, v * 4 + 4), i * 4);
        out.weights.set(weights!.subarray(v * 4, v * 4 + 4), i * 4);
        const name = bone(v);
        let colour = SKIN;
        if (cloth) colour = /thigh|shin/.test(name) ? TROUSERS : /foot|toe/.test(name) ? "#0e0f11" : NAVY;
        out.colors.set(rgb(colour), i * 4);
    });
    rounded(out.positions, out.normals);
    return out as unknown as Mesh;
}

/** Cap, badge, beard and buttons in bind space, all fixed to one bone. */
function hat(head: number): Mesh {
    const y = 1.685, b = new MeshBuilder(), ring = (radius: number, height: number, tilt = 0) => Array.from({ length: 29 }, (_, i): Point3 => { const a = i % 28 / 28 * Math.PI * 2; return [Math.cos(a) * radius, y + height + Math.sin(a) * tilt, Math.sin(a) * radius * 1.12 + .012]; });
    b.add(skin([ring(.106, -.012), ring(.109, .045)], "#0d0f14")).add(skin([ring(.111, .012), ring(.111, .02)], GOLD));
    b.add(skin([ring(.109, .045), ring(.142, .082, .018), ring(.146, .1, .02), ring(.11, .118, .016), ring(.001, .124)], WHITE));
    // the peak, and the badge over it
    const peak = (out: number, drop: number) => Array.from({ length: 13 }, (_, i): Point3 => { const a = (.16 + i / 12 * .68) * Math.PI; return [Math.cos(a) * (.106 + out * .6), y - .008 - drop * Math.sin(a), Math.sin(a) * (.119 + out) + .012]; });
    b.add(skin([peak(0, 0), peak(.058, .03)], "#0b0c0f")).add(ball(GOLD, [0, y + .055, .142], [.02, .024, .01], 14));
    b.add(ball(BEARD, [0, 1.535, .062], [.066, .056, .062], 20)).add(ball(BEARD, [0, 1.572, .118], [.04, .011, .014], 14));
    b.add(tube("#3a2417", [.03, 1.558, .118], [.05, 1.545, .175], .006, .006, 8)).add(tube("#3a2417", [.05, 1.545, .175], [.05, 1.578, .18], .013, .015, 12));
    return bound(b.build(), head);
}

function joined(parts: Mesh[]): Mesh {
    const all = (key: "positions" | "normals" | "colors" | "weights") => { const out = new Float32Array(parts.reduce((sum, part) => sum + part[key]!.length, 0)); let at = 0; for (const part of parts) { out.set(part[key]!, at); at += part[key]!.length; } return out; };
    const joints = new Uint16Array(parts.reduce((sum, part) => sum + part.joints!.length, 0));
    let at = 0;
    for (const part of parts) { joints.set(part.joints!, at); at += part.joints!.length; }
    return { positions: all("positions"), normals: all("normals"), colors: all("colors"), weights: all("weights"), joints } as unknown as Mesh;
}

const rgb = (colour: string) => { const value = parseInt(colour.slice(1), 16); return [(value >> 16) / 255, (value >> 8 & 255) / 255, (value & 255) / 255, 1]; };

/** Keeps watch on the bridge: from the wheel to the radar to the charts, and has a word for who comes by. */
export class Captain {
    private readonly rig: Rig;
    private readonly body: Instance;
    private readonly joints: string[];
    private readonly at: Point3;
    private yaw = 0;
    private goal = 0;
    private wait = 6;
    private clock = 0;
    private said = 0;
    private line = 0;

    constructor(stage: Stage, private readonly look: Look, private readonly places: Spawn[], private readonly say: (text: string) => void) {
        this.rig = rig(look.gltf);
        this.joints = look.gltf.skins[0].joints.map(index => look.gltf.nodes[index].name ?? "");
        this.body = new Instance([look.model]);
        this.body.joints = new Float32Array(this.rig.matrices.length);
        stage.things.push(this.body);
        this.at = [...places[0].at];
        this.yaw = places[0].yaw;
    }

    /** The clips hold a rifle. He has none, so his arms hang down and swing when he walks. */
    private arms(walking: boolean) {
        const out = this.body.joints!, chest = this.joints.indexOf("chest"), base = new Matrix4(out.subarray(chest * 16, chest * 16 + 16));
        const swing = walking ? Math.sin(this.clock / 1.1 * Math.PI * 2) * .42 : Math.sin(this.clock * 1.4) * .02;
        for (const [side, s] of [["L", 1], ["R", -1]] as const)
        {
            // round the shoulder, then the elbow, from the stretched out arms he was made with
            const upper = new Matrix4(base).translate(s * .17, 1.375, -.03).rotateX(swing * s).rotateZ(s * -1.36).translate(s * -.17, -1.375, .03);
            const lower = new Matrix4(upper).translate(s * .53, 1.38, -.08).rotateY(s * -.38).translate(s * -.53, -1.38, .08);
            this.joints.forEach((name, i) => {
                if (!name.endsWith(`.${side}`) || /thigh|shin|foot|toe|shoulder/.test(name)) return;
                (name.startsWith("upper_arm") ? upper : lower).toFloat32(out, i * 16);
            });
        }
    }

    update(dt: number, visitor: ArrayLike<number>) {
        const { at, places, body, rig } = this, place = places[this.goal], dx = place.at[0] - at[0], dz = place.at[2] - at[2], left = Math.hypot(dx, dz);
        const vx = visitor[0] - at[0], vz = visitor[2] - at[2], close = Math.hypot(vx, vz) < 3.4 && Math.abs(visitor[1] - at[1]) < 3;
        this.said -= dt;
        let face = place.yaw, walking = false;
        if (close)
        {
            face = Math.atan2(-vx, -vz);
            if (this.said < 0) { this.say(LINES[this.line++ % LINES.length]); this.said = 14; }
        }
        else if (left > .08)
        {
            walking = true;
            face = Math.atan2(-dx, -dz);
            at[0] += dx / left * WALK * dt; at[2] += dz / left * WALK * dt;
        }
        else if ((this.wait -= dt) < 0) { this.wait = 8 + Math.random() * 12; this.goal = (this.goal + 1 + Math.floor(Math.random() * (places.length - 1))) % places.length; }
        const turn = Math.atan2(Math.sin(face - this.yaw), Math.cos(face - this.yaw));
        this.yaw += turn * (1 - Math.exp(-5 * dt));

        this.clock += dt;
        const clip = this.look.gltf.animations.find(({ name }) => name === (walking ? "walk" : "idle"))!;
        sample(clip, this.clock, rig, true);
        rig.armature.update();
        body.joints!.set(rig.update());
        this.arms(walking);
        body.matrix.identity();
        // the model looks along +z
        body.matrix.translate(at[0], at[1] + .07, at[2]).rotateY(this.yaw + Math.PI);
    }
}
