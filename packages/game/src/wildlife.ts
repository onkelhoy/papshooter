import type { Point3 } from "@web-shooter/mover";
import { Instance, type Stage } from "@web-shooter/renderer";
import { Shark, Sharks } from "@web-shooter/sharks";
import { BEAM, keepOut, type Ship } from "@web-shooter/ship";

import { poseShark, type Assets } from "./assets";
import type { Effects } from "./effects";
import type { Sound } from "./sound";

const SHARK_SIZE = .3;
const SHARKS = 6;
const GULLS = 9;

type Gull = { body: Instance; wings: [Instance, Instance]; at: Point3; radius: number; height: number; angle: number; speed: number; beat: number; cry: number; /** seconds dead, it falls and later there's a new one */ dead: number; fall: number };

/** Sharks in the sea, gulls in the air. */
export class Wildlife {
    readonly sharks: Sharks;
    private readonly bodies: Instance[];
    private readonly gulls: Gull[] = [];
    private readonly wakes: number[] = [];
    private readonly route: [number, number] = [BEAM + 9, 0];

    constructor(private readonly stage: Stage, private readonly assets: Assets, private readonly effects: Effects, private readonly sound: Sound, onbite: (shark: Shark) => void) {
        this.sharks = new Sharks({ count: SHARKS, water: (x, z) => stage.water(x, z), keepOut, route: this.route, onbite });
        this.bodies = this.sharks.list.map(() => {
            const instance = new Instance(assets.shark.models);
            instance.joints = new Float32Array(assets.shark.rig.matrices.length);
            instance.tint.set([.72, .78, .8, 0]);
            stage.things.push(instance);
            this.wakes.push(0);
            return instance;
        });
        for (let i = 0; i < GULLS; i++)
        {
            const gull: Gull = {
                body: new Instance([assets.gull.body]), wings: [new Instance([assets.gull.wing]), new Instance([assets.gull.wing])],
                at: [0, 20, 0], radius: 16 + i * 3.4, height: 34 + (i * 7 % 11), angle: i * 2.4, speed: (i % 2 ? -1 : 1) * (5.5 + i % 3), beat: i, cry: 2 + i * 3, dead: 0, fall: 0,
            };
            this.gulls.push(gull);
            stage.things.push(gull.body, ...gull.wings);
        }
    }

    update(dt: number) {
        this.sharks.list.forEach((shark, i) => {
            const { matrix, joints } = this.bodies[i], { position } = shark;
            poseShark(this.assets.shark, shark.stroke, joints!);
            matrix.identity();
            matrix.translate(position.x, position.y, position.z).rotateY(shark.yaw).rotateX(shark.pitch).rotateZ(shark.roll).scale(SHARK_SIZE, SHARK_SIZE, SHARK_SIZE);

            // the fin draws a line in the water
            const surface = this.stage.water(position.x, position.z);
            if ((this.wakes[i] -= dt) < 0 && surface - position.y < 1)
            {
                this.wakes[i] = .09;
                this.stage.particles.emit({ kind: "puff", at: [position.x, surface + .04, position.z], velocity: [0, 0, 0], colour: [.74, .8, .82], size: .1, grow: .22, life: 1.5, alpha: .5 });
            }
        });
        for (const gull of this.gulls) this.fly(gull, dt);
    }

    /** Sharks go round the whole ship, however long it is. */
    round({ bow, stern }: Ship) { this.route[1] = Math.max(-bow, stern) + 12; }

    private fly(gull: Gull, dt: number) {
        const { at, body, wings } = gull, time = this.stage.time;
        let flap: number, yaw: number, bank: number;
        if (gull.dead)
        {
            gull.dead += dt;
            gull.fall += 9 * dt;
            if (at[1] > -1) { at[1] -= gull.fall * dt; if (at[1] <= 0) this.effects.splash([at[0], 0, at[2]], .5); }
            if (gull.dead > 25) { gull.dead = gull.fall = 0; gull.radius = 60; }
            flap = 1.1; yaw = gull.dead * 7; bank = gull.dead * 5;
        }
        else
        {
            gull.radius += (18 + Math.sin(time * .07 + gull.height) * 9 + gull.height * .2 - gull.radius) * dt * .1;
            gull.angle += gull.speed / gull.radius * dt;
            at[0] = Math.cos(gull.angle) * gull.radius * .9;
            at[2] = Math.sin(gull.angle) * gull.radius * 2.3 - 6;
            at[1] = gull.height + Math.sin(time * .5 + gull.angle * 2) * 1.6;
            // a few beats, then it glides on the wind
            const busy = Math.max(0, Math.sin(time * .6 + gull.height * 3));
            gull.beat += dt * (3 + busy * 11);
            flap = Math.sin(gull.beat) * (.08 + busy * .5) + .1;
            const side = Math.sign(gull.speed);
            yaw = Math.atan2(-Math.sin(gull.angle) * .9 * side, Math.cos(gull.angle) * 1.9 * side);
            bank = side * -.35;
            if ((gull.cry -= dt) < 0)
            {
                gull.cry = 9 + Math.random() * 22;
                this.sound.at(`gull-${1 + Math.floor(Math.random() * 3)}`, at, { volume: .5, near: 9 });
            }
        }
        body.matrix.identity();
        body.matrix.translate(at[0], at[1], at[2]).rotateY(yaw).rotateZ(bank).scale(1.25, 1.25, 1.25);
        wings.forEach((wing, side) => {
            wing.matrix.set(body.matrix);
            // turned half round and scaled back is the left wing
            if (side) wing.matrix.scale(-1, 1, 1);
            wing.matrix.rotateZ(flap);
        });
    }

    /** A bullet from `from`, stopped after `reach` metres. The first animal in its way, and how far. */
    cast(from: Point3, direction: Point3, reach: number): { t: number; hit: (gun: string) => void } | null {
        let best: { t: number; hit: () => void } | null = null;
        const test = (x: number, y: number, z: number, radius: number, hit: (at: Point3) => void) => {
            const d = [x - from[0], y - from[1], z - from[2]], t = d[0] * direction[0] + d[1] * direction[1] + d[2] * direction[2];
            if (t < 0 || t > (best?.t ?? reach)) return;
            const at: Point3 = [from[0] + direction[0] * t, from[1] + direction[1] * t, from[2] + direction[2] * t];
            if ((at[0] - x) ** 2 + (at[1] - y) ** 2 + (at[2] - z) ** 2 < radius * radius) best = { t, hit: () => hit(at) };
        };
        for (const shark of this.sharks.list)
        {
            const { position: p } = shark, sin = Math.sin(shark.yaw), cos = Math.cos(shark.yaw);
            for (const along of [-1.3, 0, 1.3]) test(p.x + sin * along, p.y, p.z + cos * along, .6, at => { this.effects.blood(at, 5); this.sharks.scare(shark); });
        }
        for (const gull of this.gulls)
        {
            if (gull.dead) continue;
            test(gull.at[0], gull.at[1], gull.at[2], .5, at => {
                gull.dead = .001;
                for (let i = 0; i < 12; i++) this.stage.particles.emit({ at, velocity: [(Math.random() - .5) * 3, Math.random() * 1.5, (Math.random() - .5) * 3], colour: [.9, .92, .92], size: .06, grow: .1, life: 1.8, alpha: .9, drag: 2.5, gravity: .8 });
                this.sound.at("gull-3", at, { volume: .7, near: 9, rate: 1.3 });
            });
        }
        return best;
    }
}
