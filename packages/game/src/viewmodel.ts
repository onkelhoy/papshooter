import type { Camera } from "@papit/game-engine";
import { Instance, type Stage } from "@web-shooter/renderer";
import type { Gun } from "@web-shooter/weapons";

import type { GunAsset } from "./assets";

type Point = [number, number, number];
const HIP: Record<string, Point> = { "stg-44": [.15, -.235, -.56], "ithaca-m37": [.15, -.205, -.58], "m1911": [.13, -.165, -.56] };
const ease = (speed: number, dt: number) => 1 - Math.exp(-speed * dt);

/** The gun and the hands in front of your eyes: sway, bob, kick, reload and aim. */
export class Viewmodel {
    readonly instance = new Instance([]);
    private readonly sway = [0, 0];
    private kick = 0;
    private bob = 0;
    private raise = 0;
    private fall = 0;
    private asset: GunAsset | null = null;

    constructor(stage: Stage) {
        stage.hands.push(this.instance);
        this.instance.tint[3] = 0;
    }

    hold(asset: GunAsset | null) {
        this.asset = asset;
        this.instance.models.splice(0, Infinity, ...(asset ? [...asset.models, asset.hands] : []));
        this.raise = 1;
    }

    shoot(power: number) { this.kick = Math.min(1.6, this.kick + power); }

    /** `lowered` 0..1 puts it away: swimming, on a ladder. */
    update(dt: number, camera: Camera, gun: Gun | null, body: { speed: number; grounded: boolean; fall: number; lowered: number }, moved: ArrayLike<number>) {
        const { instance, asset, sway } = this;
        instance.visible = !!asset && body.lowered < .98;
        if (!asset || !gun) return;

        sway[0] += (Math.max(-60, Math.min(60, moved[0])) * .0011 - sway[0]) * ease(12, dt);
        sway[1] += (Math.max(-60, Math.min(60, moved[1])) * .0011 - sway[1]) * ease(12, dt);
        this.kick *= Math.exp(-15 * dt);
        this.raise *= Math.exp(-13 * dt);
        this.fall += (Math.max(-.05, Math.min(.05, body.fall * -.007)) - this.fall) * ease(10, dt);
        const stride = body.grounded ? Math.min(1, body.speed / 6.5) : 0;
        this.bob += dt * (4 + stride * 7);

        const aimed = gun.aimed * gun.aimed * (3 - 2 * gun.aimed), loose = 1 - aimed * .85;
        const [hx, hy, hz] = HIP[asset.id], { sight } = asset.points;
        // aiming puts the sight on the middle of the screen
        const x = hx * (1 - aimed) - sight[0] * aimed, y = hy * (1 - aimed) - sight[1] * aimed, z = hz + (-.1 - sight[2] * .2) * aimed;

        // a reload dips the gun and turns it over
        const reload = gun.progress < 0 ? 0 : Math.sin(Math.min(1, gun.progress * 1.02) * Math.PI) ** .6;
        const tug = gun.progress < 0 ? 0 : Math.sin(gun.progress * 26) * .012;
        const down = this.raise + body.lowered * 1.4;

        instance.matrix.set(camera.worldMatrix);
        instance.matrix
            .translate(
                x - sway[0] * .5 * loose + Math.sin(this.bob * .5) * .009 * stride * loose,
                y + sway[1] * .5 * loose - Math.abs(Math.cos(this.bob * .5)) * .009 * stride * loose + this.fall * loose - down * .32 - reload * .07 + tug,
                z + this.kick * .055 * (1 - aimed * .4) + reload * .03,
            )
            .rotateY(-sway[0] * 1.6 * loose + reload * .25)
            .rotateX(-sway[1] * 1.4 * loose + this.kick * .075 * (1 - aimed * .6) - down * .9 + reload * .32)
            .rotateZ(-sway[0] * 1.2 * loose + reload * .5);
    }

    /** Where a point of the gun is in the world. */
    point(name: "muzzle" | "eject"): Point {
        const m = this.instance.matrix, [x, y, z] = this.asset!.points[name];
        return [0, 1, 2].map(k => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]) as Point;
    }
}
