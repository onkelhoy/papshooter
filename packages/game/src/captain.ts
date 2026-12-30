import { MeshBuilder, rig, sample, type GLTF, type Mesh, type Rig } from "@papit/game-mesh";
import type { Point3 } from "@web-shooter/mover";
import { Instance, loadSkinned, Model, type Stage } from "@web-shooter/renderer";
import { ball, skin, tube, type Spawn } from "@web-shooter/ship";

import { bound, dress, hangArms, joined, layDown } from "./figure";
import { castBody } from "./soldier";

const LINES = ["Welcome aboard. Wipe your boots.", "Yellow ladders. Remember them, if you go over the side.", "Mind the gas lines down there.", "Forty years at sea and I still don't swim here.", "Steady as she goes."];
const HIT_LINES = ["Have you lost your mind?!", "I'm the captain, you fool!", "Not the uniform!"];
/** Seconds until there's a new one on watch. */
const RELIEF = 40;
const TALL = 1.76;
const NAVY = "#1c2740", TROUSERS = "#15181d", GOLD = "#d0a640", WHITE = "#e8eaec", BEARD = "#c9c6bf", SKIN = "#c08f6e";
const WALK = 1.15;
/** His helmet comes off. */
const uniform = (bone: string) => bone === "head" ? null : /thigh|shin/.test(bone) ? TROUSERS : /foot|toe/.test(bone) ? "#0e0f11" : NAVY;

type Look = { gltf: GLTF; model: Model };

/** The sailor from polywar in the captain's clothes: his helmet comes off, the cap and the beard go on. */
export async function loadCaptain(): Promise<Look> {
    const { gltf, models } = await loadSkinned("/models/sailor.glb"), joints = gltf.skins[0].joints.map(index => gltf.nodes[index].name ?? "");
    const parts = [...models.map(({ mesh }, i) => dress(mesh, joints, i === 0 ? uniform : () => SKIN)), hat(joints.indexOf("head")), ...(["L", "R"] as const).map(side => cuff(joints.indexOf(`forearm.${side}`), side === "L" ? 1 : -1))];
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
    private health = 100;
    /** seconds dead */
    private dead = 0;
    private hurt = 0;
    /** he died, `by` you */
    onfell?: (gun: string, head: boolean) => void;

    constructor(stage: Stage, private readonly look: Look, private readonly places: Spawn[], private readonly say: (text: string) => void) {
        this.rig = rig(look.gltf);
        this.joints = look.gltf.skins[0].joints.map(index => look.gltf.nodes[index].name ?? "");
        this.body = new Instance([look.model]);
        this.body.joints = new Float32Array(this.rig.matrices.length);
        stage.things.push(this.body);
        this.at = [...places[0].at];
        this.yaw = places[0].yaw;
    }

    get alive() { return !this.dead; }
    get feet(): Point3 { return [this.at[0], this.at[1] + .07, this.at[2]]; }

    /** A bullet against him. */
    cast(from: ArrayLike<number>, direction: ArrayLike<number>, reach: number) { return this.dead ? null : castBody(from, direction, reach, this.feet, TALL, .27); }

    shot(damage: number, gun: string, head: boolean) {
        if (this.dead) return;
        this.health -= damage;
        if (this.health <= 0) { this.fall(); this.onfell?.(gun, head); return; }
        if (!this.hurt) this.say(HIT_LINES[Math.floor(Math.random() * HIT_LINES.length)]);
        this.hurt = 4;
        this.said = 8;
    }

    fall() { if (!this.dead) { this.dead = .001; this.clock = 0; } }

    /** Someone else takes over at the wheel. */
    private relieve() {
        const [first] = this.places;
        this.at.splice(0, 3, ...first.at);
        this.yaw = first.yaw;
        this.dead = this.hurt = this.goal = 0;
        this.health = 100;
        this.wait = 12;
        this.said = 3;
        this.line = 0;
    }

    update(dt: number, visitor: ArrayLike<number>) {
        this.hurt = Math.max(0, this.hurt - dt);
        if (this.dead && (this.dead += dt) > RELIEF) this.relieve();
        if (this.dead) return this.lie(dt);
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
        // the clips hold a rifle, he has none
        hangArms(body.joints!, this.joints, walking ? Math.sin(this.clock / 1.1 * Math.PI * 2) * .42 : Math.sin(this.clock * 1.4) * .02);
        body.matrix.identity();
        // the model looks along +z
        body.matrix.translate(at[0], at[1] + .07, at[2]).rotateY(this.yaw + Math.PI);
    }

    /** Falls on his back and stays there. */
    private lie(dt: number) {
        const { rig, body, at } = this;
        this.clock += dt;
        sample(this.look.gltf.animations.find(({ name }) => name === "death-back")!, this.clock, rig, false);
        rig.armature.update();
        body.joints!.set(rig.update());
        layDown(body.joints!, rig, this.joints, this.clock);
        body.matrix.identity();
        body.matrix.translate(at[0], at[1] + .04, at[2]).rotateY(this.yaw + Math.PI);
    }
}
