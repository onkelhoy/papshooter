import { MeshBuilder } from "@papit/game-mesh";
import type { Point3 } from "@web-shooter/mover";
import { Instance, Model, type Stage } from "@web-shooter/renderer";
import { ball, BEAM, disc, of, SPEED, tube } from "@web-shooter/ship";

import type { Sound } from "./sound";

/** Metres ahead where it comes out of the mist, and behind where it's gone. */
const AHEAD = -175, BEHIND = 165;
/** Two short flashes, then a pause: seconds from the start of each. */
const FLASHES = [0, .75], EVERY = 5, LIT = .4;
/** Rings of light round the lamp: size, how strong. */
const GLOW = [[.2, .95], [.55, .34], [1.4, .13], [3.2, .05]] as const;
const LAMP = 3.95;

/** A bell buoy. It stays where it is, the ship goes by: you hear it before you see it. */
export class Buoy {
    readonly at: Point3 = [BEAM + 24, 0, -70];
    private readonly body = new Instance([new Model(shape())]);
    private ring = 2;
    private clock = 0;

    constructor(private readonly stage: Stage, private readonly sound: Sound) {
        this.body.tint[3] = 1;
        stage.things.push(this.body);
    }

    update(dt: number, eye: ArrayLike<number>) {
        const { at, stage, body } = this, { time } = stage;
        at[2] += SPEED * dt;
        // the next one is on the other side
        if (at[2] > BEHIND) { at[2] = AHEAD; at[0] = -Math.sign(at[0]) * (BEAM + 18 + Math.random() * 16); }
        at[1] = stage.water(at[0], at[2]);
        const lean = [Math.sin(time * 1.15) * .1 + Math.sin(time * .67) * .06, Math.sin(time * .93 + 1) * .09];
        body.matrix.identity();
        body.matrix.translate(at[0], at[1], at[2]).rotateZ(lean[0]).rotateX(lean[1]);

        // the sea rings it, never in time
        if ((this.ring -= dt) < 0)
        {
            const soft = Math.random();
            this.ring = 2.4 + Math.random() * 4.5;
            this.sound.at("bell", [at[0], at[1] + 2, at[2]], { volume: .3 + soft * .3, near: 9 });
        }

        this.clock = (this.clock + dt) % EVERY;
        const since = FLASHES.map(from => this.clock - from).find(value => value >= 0 && value < LIT);
        if (since === undefined) return;
        const m = body.matrix, lamp = [0, 1, 2].map(k => m[4 + k] * LAMP + m[12 + k]);
        const far = Math.hypot(lamp[0] - eye[0], lamp[1] - eye[1], lamp[2] - eye[2]), power = Math.sin(since / LIT * Math.PI) * Math.exp(-far / 75);
        // gone after this frame, the mist makes it wider further off
        for (const [size, alpha] of GLOW) stage.particles.emit({ kind: "drop", at: lamp, colour: [1, .8, .42], size: size * (1 + far / 60), life: dt * 1.5, alpha: alpha * power * 2.4, glow: true });
    }
}

/** Red, with a cage on top, a bell in it and a lamp over that. */
function shape() {
    const b = new MeshBuilder(), red = "#a5352b", steel = of("bare", "#8b9092"), dark = "#2c3438";
    b.add(tube(red, [0, -.7, 0], [0, .62, 0], 1.15, 1.15, 32)).add(tube(red, [0, .62, 0], [0, .86, 0], 1.15, .8, 32)).add(disc(red, [0, .86, 0], [0, 1, 0], .8, 32)).add(tube(dark, [0, .12, 0], [0, .3, 0], 1.2, 1.2, 32));
    for (let i = 0; i < 4; i++)
    {
        const a = (i + .5) / 4 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = (i + 1.5) / 4 * Math.PI * 2;
        b.add(tube(red, [c * .78, .8, s * .78], [c * .3, 3.5, s * .3], .045, .035, 10));
        for (const [y, r] of [[1.7, .62], [2.9, .41]]) b.add(tube(red, [c * r, y, s * r], [Math.cos(n) * r, y, Math.sin(n) * r], .028, .028, 8));
    }
    // the bell and its clappers
    b.add(tube(steel, [0, 2.9, 0], [0, 2.55, 0], .02, .02, 8)).add(ball("#a8843c", [0, 2.45, 0], [.2, .14, .2], 20)).add(tube("#a8843c", [0, 2.46, 0], [0, 2.02, 0], .2, .36, 28));
    for (const s of [-1, 1]) b.add(tube(steel, [s * .44, 2.7, 0], [s * .44, 2.12, 0], .014, .014, 6)).add(ball(steel, [s * .44, 2.08, 0], [.055, .055, .055], 12));
    b.add(tube(dark, [0, 3.46, 0], [0, 3.62, 0], .36, .36, 24)).add(disc(dark, [0, 3.62, 0], [0, 1, 0], .36, 24)).add(tube(dark, [0, 3.62, 0], [0, 3.78, 0], .14, .14, 16));
    b.add(ball(of("glow", "#ffdc9a"), [0, LAMP, 0], [.13, .17, .13], 18)).add(tube(dark, [0, 4.12, 0], [0, 4.22, 0], .16, .05, 18));
    return b.build();
}
