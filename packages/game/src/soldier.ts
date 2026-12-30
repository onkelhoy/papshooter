import { rig, sample, type GLTF, type Rig } from "@papit/game-mesh";
import { Matrix4 } from "@papit/matrix";
import type { Point3 } from "@web-shooter/mover";
import type { Pose } from "@web-shooter/net";
import { Instance, loadSkinned, Model, type Stage } from "@web-shooter/renderer";

import type { GunAsset } from "./assets";
import { dress, joined, layDown } from "./figure";

/** Seconds behind the others: there's always a next pose to move towards. */
const BEHIND = .11;
const BLEND = .16;
const TALL = 1.83, LOW = 1.3;
const SKIN = "#b98a69", BOOTS = "#17181a";
export type Kit = "sailor" | "red" | "blue";
const KITS: Record<Kit, [coat: string, trousers: string, helmet: string]> = { sailor: ["#4f5a45", "#3a3f38", "#39423a"], red: ["#a03227", "#3b3433", "#7d231b"], blue: ["#2a559c", "#2f3540", "#1f3f78"] };

export type SoldierAsset = { gltf: GLTF; rig: Rig; joints: string[]; binds: Record<string, Point3>; kits: Record<Kit, Model> };

/** Polywar's sailor in three outfits. */
export async function loadSoldier(): Promise<SoldierAsset> {
    const { gltf, models } = await loadSkinned("/models/sailor.glb"), joints = gltf.skins[0].joints.map(index => gltf.nodes[index].name ?? "");
    const outfit = ([coat, trousers, helmet]: string[]) => new Model(joined(models.map(({ mesh }, i) => dress(mesh, joints, bone => i ? SKIN : bone === "head" ? helmet : /thigh|shin/.test(bone) ? trousers : /foot|toe/.test(bone) ? BOOTS : coat))));
    return { gltf, rig: rig(gltf), joints, binds: {}, kits: { sailor: outfit(KITS.sailor), red: outfit(KITS.red), blue: outfit(KITS.blue) } };
}

/** Someone else on board: drawn between the poses that come in, a moment ago. */
export class Soldier {
    readonly at: Point3 = [0, -50, 0];
    pose: Pose | null = null;
    speed = 0;
    private readonly body: Instance;
    private readonly gun = new Instance([]);
    private readonly poses: { pose: Pose; came: number }[] = [];
    /** their clock against ours, the quickest pose so far says it best */
    private offset = Infinity;
    private yaw = 0;
    private pitch = 0;
    private clip = "";
    private clock = 0;
    private since = 1;
    private held: string | null = null;
    private readonly last: Float32Array;
    private walked = 0;
    /** a foot comes down, `quiet` ones aren't heard */
    onstep?: (at: Point3) => void;

    constructor(private readonly stage: Stage, private readonly asset: SoldierAsset, private readonly guns: Record<string, GunAsset>, kit: Kit) {
        this.body = new Instance([asset.kits[kit]]);
        this.body.joints = new Float32Array(asset.rig.matrices.length);
        this.last = new Float32Array(asset.rig.matrices.length);
        this.body.visible = this.gun.visible = false;
        stage.things.push(this.body, this.gun);
    }

    wear(kit: Kit) { this.body.models[0] = this.asset.kits[kit]; }

    remove() {
        const { things } = this.stage;
        for (const thing of [this.body, this.gun]) things.splice(things.indexOf(thing), 1);
    }

    /** A pose came in. Older than the last one: it took a detour, never mind. */
    take(pose: Pose) {
        const now = performance.now() / 1000, last = this.poses[this.poses.length - 1];
        if (last && pose.time <= last.pose.time) return;
        this.offset = Math.min(this.offset + .0005, now - pose.time);
        this.poses.push({ pose, came: now });
        if (this.poses.length > 30) this.poses.shift();
    }

    get alive() { return !!this.pose && !this.pose.dead; }
    get height() { return this.pose?.crouching ? LOW : TALL; }

    update(dt: number) {
        const { poses, at } = this, time = performance.now() / 1000 - this.offset - BEHIND;
        if (!poses.length) return;
        while (poses.length > 2 && poses[1].pose.time <= time) poses.shift();
        const a = poses[0].pose, b = (poses[1] ?? poses[0]).pose, gap = b.time - a.time;
        // a jump that far is a new life somewhere else
        const far = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]) > 4;
        const t = gap > 0 ? far ? Number(time >= b.time) : Math.max(0, Math.min(1.2, (time - a.time) / gap)) : 0;
        const vx = far || !gap ? 0 : (b.at[0] - a.at[0]) / gap, vz = far || !gap ? 0 : (b.at[2] - a.at[2]) / gap;
        for (let k = 0; k < 3; k++) at[k] = a.at[k] + (b.at[k] - a.at[k]) * t;
        const pose = this.pose = t < .5 ? a : b;
        this.yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * t;
        this.pitch = a.pitch + (b.pitch - a.pitch) * t;
        this.speed += (Math.hypot(vx, vz) - this.speed) * (1 - Math.exp(-14 * dt));

        // forward or back, that's which way the legs go
        const ahead = -Math.sin(this.yaw) * vx - Math.cos(this.yaw) * vz;
        this.animate(dt, pose, ahead < -.5 ? -1 : 1);
        this.body.visible = true;
        this.body.matrix.identity();
        // the model looks along +z
        this.body.matrix.translate(at[0], at[1] + (pose.dead ? .02 : 0), at[2]).rotateY(this.yaw + Math.PI);
        if (pose.swimming && !pose.dead) this.body.matrix.translate(0, .9, -.5).rotateX(1);
        this.hold(pose);

        this.walked += pose.grounded && !pose.dead && !pose.crouching && this.speed > 3.8 ? this.speed * dt : 0;
        if (this.walked > 2.3) { this.walked = 0; this.onstep?.(at); }
    }

    private animate(dt: number, pose: Pose, way: number) {
        const { rig, gltf, joints } = this.asset, { speed, last } = this, out = this.body.joints!;
        const clip = pose.dead ? "death-back" : pose.swimming ? "crouch-walk" : pose.crouching ? speed > .4 ? "crouch-walk" : "crouch-idle" : speed > 4.2 ? "rifle-run" : speed > .4 ? "rifle-walk" : "aim-stand";
        if (clip !== this.clip)
        {
            last.set(out);
            // the first one has nothing to blend from
            this.since = this.clip ? 0 : 1;
            if (clip === "death-back" || !this.clip) this.clock = 0;
            this.clip = clip;
        }
        this.since += dt;
        const pace = clip === "rifle-run" ? speed / 5.6 : clip === "rifle-walk" ? speed / 1.9 : clip === "crouch-walk" ? Math.max(.6, speed / 1.7) : 1;
        this.clock += dt * pace * (pose.dead ? 1 : way);
        const animation = gltf.animations.find(({ name }) => name === clip)!;
        const length = animation.duration;
        sample(animation, pose.dead ? this.clock : (this.clock % length + length) % length, rig, !pose.dead);
        rig.armature.update();
        out.set(rig.update());
        if (pose.dead) layDown(out, rig, joints, this.clock);

        // from the ribs up they look where they aim
        if (!pose.dead)
        {
            const bend = new Matrix4().translate(0, 1.12 * this.height / TALL, 0).rotateX(-this.pitch * .85).translate(0, -1.12 * this.height / TALL, 0);
            joints.forEach((name, i) => { if (!/^(root|hips|spine|thigh|shin|foot|toe)(\.[LR])?$/.test(name)) new Matrix4(bend).multiply(new Matrix4(out.subarray(i * 16, i * 16 + 16))).toFloat32(out, i * 16); });
        }
        const mix = Math.min(1, this.since / BLEND);
        if (mix < 1) for (let i = 0; i < out.length; i++) out[i] = last[i] + (out[i] - last[i]) * mix;
    }

    /** The gun goes to the shoulder and points where they aim, then both arms reach for it. The clips leave the arms out. */
    private hold(pose: Pose) {
        const { gun, guns, body } = this, out = body.joints!;
        gun.visible = !!pose.gun && !pose.dead && !pose.swimming;
        if (!gun.visible) return;
        const asset = guns[pose.gun!], pistol = pose.gun === "m1911", { grip, fore } = asset.points;
        if (this.held !== pose.gun) { this.held = pose.gun; gun.models.splice(0, Infinity, ...asset.models); }

        const ahead: Point3 = [0, Math.sin(this.pitch), Math.cos(this.pitch)], up: Point3 = [0, ahead[2], -ahead[1]], low = pose.aiming ? 0 : .05;
        const shoulder = this.point("upper_arm.R", out), [side, drop, far] = pistol ? [.15, .02 + low, .44] : [.05, .1 + low, .23];
        const at = [side, 0, 0].map((value, k) => shoulder[k] + value - up[k] * drop + ahead[k] * far) as Point3;
        // the muzzle is at -z in the gun's own space
        const place = new Matrix4([-1, 0, 0, 0, ...up, 0, -ahead[0], -ahead[1], -ahead[2], 0, ...at, 1]).translate(-grip[0], -grip[1], -grip[2]);
        gun.matrix.set(body.matrix);
        gun.matrix.multiply(place);
        const on = ([x, y, z]: Point3) => [0, 1, 2].map(k => place[k] * x + place[4 + k] * y + place[8 + k] * z + place[12 + k]) as Point3;
        this.reach("R", on(grip), [-.5, -1, -.25], out);
        this.reach("L", pistol ? on([grip[0], grip[1] - .02, grip[2] - .01]) : on([fore[0], fore[1] - .03, fore[2]]), [.45, -1, 0], out);
    }

    /** Bends an arm so its palm comes to `goal`, the elbow towards `pole`. */
    private reach(side: "L" | "R", goal: Point3, pole: Point3, out: Float32Array) {
        const { joints } = this.asset, from = this.point(`upper_arm.${side}`, out), S = this.bind(`upper_arm.${side}`), E = this.bind(`forearm.${side}`), H = this.bind(`hand.${side}`);
        const long = [length(minus(E, S)), length(minus(H, E))], way = unit(minus(goal, from)), PALM = .07;
        const far = Math.min(long[0] + long[1] - .004, Math.max(.12, length(minus(goal, from)) - PALM));
        const along = (long[0] ** 2 - long[1] ** 2 + far ** 2) / (2 * far), off = Math.sqrt(Math.max(0, long[0] ** 2 - along ** 2));
        const dot = pole[0] * way[0] + pole[1] * way[1] + pole[2] * way[2], bend = unit(pole.map((value, k) => value - way[k] * dot) as Point3);
        const elbow = from.map((value, k) => value + way[k] * along + bend[k] * off) as Point3, wrist = from.map((value, k) => value + way[k] * far) as Point3;
        const upper = turn(S, unit(minus(E, S)), from, unit(minus(elbow, from)), bend), lower = turn(E, unit(minus(H, E)), elbow, unit(minus(wrist, elbow)), bend);
        const curl = side === "L" ? -1 : 1;
        let finger = lower;
        joints.forEach((name, i) => {
            if (!name.endsWith(`.${side}`) || /thigh|shin|foot|toe|shoulder/.test(name)) return;
            let matrix = name.startsWith("upper_arm") ? upper : lower;
            const [, segment] = /^(?:fingers|index)\.(\d)/.exec(name) ?? [];
            // each part of a finger bends a bit more than the one before
            if (segment) { const [x, y, z] = this.bind(name); matrix = finger = new Matrix4(segment === "1" ? lower : finger).translate(x, y, z).rotateZ(curl * (name.startsWith("index") ? .45 : .9)).translate(-x, -y, -z); }
            matrix.toFloat32(out, i * 16);
        });
    }

    /** Where a bone starts now, in the model's space. */
    private point(bone: string, out: Float32Array): Point3 {
        // the shoulder carries the arm
        const m = this.asset.joints.indexOf(bone.replace("upper_arm", "shoulder")) * 16, [x, y, z] = this.bind(bone);
        return [0, 1, 2].map(k => out[m + k] * x + out[m + 4 + k] * y + out[m + 8 + k] * z + out[m + 12 + k]) as Point3;
    }

    /** Where a bone starts in the stretched out pose the model was made in. */
    private bind(bone: string): Point3 {
        const { rig, joints, binds } = this.asset, known = binds[bone];
        if (known) return known;
        const i = joints.indexOf(bone), { x, y, z } = rig.bones[i].head, m = rig.matrices.subarray(i * 16, i * 16 + 16), p = [x - m[12], y - m[13], z - m[14]];
        // back through its own matrix, whatever pose it's in right now
        const out = [0, 4, 8].map(k => m[k] * p[0] + m[k + 1] * p[1] + m[k + 2] * p[2]) as Point3;
        binds[bone] = out;
        return out;
    }

    get muzzle(): Point3 {
        if (!this.held || !this.gun.visible) return [this.at[0], this.at[1] + this.height * .8, this.at[2]];
        const m = this.gun.matrix, [x, y, z] = this.guns[this.held].points.muzzle;
        return [0, 1, 2].map(k => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]) as Point3;
    }

    /** A bullet against the body, a pillar with a ball on top. */
    cast(from: ArrayLike<number>, direction: ArrayLike<number>, reach: number): { t: number; head: boolean; legs: boolean } | null {
        if (!this.alive) return null;
        return castBody(from, direction, reach, this.at, this.height, this.pose!.swimming ? .4 : .27);
    }
}

export function castBody(from: ArrayLike<number>, direction: ArrayLike<number>, reach: number, at: Point3, height: number, radius: number): { t: number; head: boolean; legs: boolean } | null {
    const hit = ball(from, direction, [at[0], at[1] + height - .14, at[2]], .16);
    const dx = from[0] - at[0], dz = from[2] - at[2], a = direction[0] ** 2 + direction[2] ** 2, b = dx * direction[0] + dz * direction[2], c = dx * dx + dz * dz - radius ** 2, inside = b * b - a * c;
    const t = a > 1e-6 && inside > 0 ? (-b - Math.sqrt(inside)) / a : -1, y = from[1] + direction[1] * t;
    const body = t > 0 && y > at[1] && y < at[1] + height - .27 ? t : null;
    if (hit !== null && hit < reach && (body === null || hit < body)) return { t: hit, head: true, legs: false };
    return body !== null && body < reach ? { t: body, head: false, legs: y < at[1] + height * .42 } : null;
}

const minus = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const length = (a: ArrayLike<number>) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Point3): Point3 => { const size = length(a) || 1; return [a[0] / size, a[1] / size, a[2] / size]; };

/** Moves a bone from `a`, pointing `along`, to `b`, pointing `now` with its elbow side towards `bend`. In the bind pose elbows point back. */
function turn(a: Point3, along: Point3, b: Point3, now: Point3, bend: Point3) {
    const axes = (x: Point3, hint: Point3) => { const z = unit(cross(x, hint)); return [x, cross(z, x), z]; }, old = axes(along, [0, 0, -1]), fresh = axes(now, bend);
    const m = new Float32Array(16);
    for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) m[column * 4 + row] = [0, 1, 2].reduce((sum, k) => sum + fresh[k][row] * old[k][column], 0);
    for (let k = 0; k < 3; k++) m[12 + k] = b[k];
    m[15] = 1;
    return new Matrix4(m).translate(-a[0], -a[1], -a[2]);
}

const cross = (a: ArrayLike<number>, b: ArrayLike<number>): Point3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function ball(from: ArrayLike<number>, d: ArrayLike<number>, at: Point3, radius: number) {
    const x = from[0] - at[0], y = from[1] - at[1], z = from[2] - at[2], b = x * d[0] + y * d[1] + z * d[2], inside = b * b - (x * x + y * y + z * z - radius * radius);
    return inside > 0 && -b - Math.sqrt(inside) > 0 ? -b - Math.sqrt(inside) : null;
}
