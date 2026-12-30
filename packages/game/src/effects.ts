import type { Voice } from "@papit/audio";
import type { Point3, SolidHit } from "@web-shooter/mover";
import type { Stage } from "@web-shooter/renderer";
import type { Pipe, Ship } from "@web-shooter/ship";

import type { Sound } from "./sound";

type Leak = { at: Point3; normal: Point3; holds: Pipe["holds"]; age: number; owed: number; voice: Voice | null };

const LEAK_SECONDS = 14;
const LEAKS = 10;
const spread = (amount: number) => (Math.random() - .5) * 2 * amount;

/** What bullets, water and weather do to the air: sparks, splashes, steam, smoke and mist. */
export class Effects {
    private readonly leaks: Leak[] = [];
    private smoke = 0;
    private wisp = 0;
    private steam = 0;

    constructor(private readonly stage: Stage, private readonly ship: Ship, private readonly sound: Sound) { }

    /** A bullet hit something hard. */
    hit({ point, normal, solid }: SolidHit) {
        const { particles } = this.stage, wood = solid.surface === "wood";
        const colour = wood ? [.55, .45, .34] as const : [.62, .64, .63] as const;
        const out = (speed: number, side: number): Point3 => [normal[0] * speed + spread(side), normal[1] * speed + spread(side), normal[2] * speed + spread(side)];

        particles.emit({ kind: "mark", at: point, axis: normal, colour: wood ? [.22, .17, .12] : [.13, .14, .15], size: wood ? .05 : .042, life: 40, alpha: .95 });
        particles.emit({ at: point, velocity: out(.8, .3), colour, size: .06, grow: .7, life: .45, alpha: .55, drag: 3 });
        for (let i = 0; i < (wood ? 5 : 7); i++)
        {
            if (wood) particles.emit({ kind: "drop", at: point, velocity: out(2.5, 1.8), colour: [.5, .4, .28], size: .02, life: .5, gravity: 14 });
            else
            {
                const v = out(4 + Math.random() * 3, 3.4);
                particles.emit({ kind: "streak", at: point, velocity: v, axis: v.map(value => value * .022), colour: [1, .78, .4], size: .008, life: .12 + Math.random() * .18, gravity: 12, glow: true });
            }
        }
        this.sound.impact(solid.surface, point);
        if (solid.pipe !== undefined) this.leak(point, normal, this.ship.pipes[solid.pipe].holds);
    }

    /** Steam off the horn. */
    blast(at: Point3) {
        for (let i = 0; i < 26; i++) this.stage.particles.emit({ at: [at[0], at[1] - 1, at[2] - 3], velocity: [spread(1.5), 2 + Math.random() * 3, -5 + spread(2)], colour: [.9, .92, .93], size: .3, grow: 1.6, life: 2 + Math.random(), alpha: .5, drag: 1.4, ease: .1 });
    }

    splash(at: ArrayLike<number>, power: number) {
        const { particles } = this.stage, count = Math.round(6 + power * 16);
        for (let i = 0; i < count; i++)
        {
            const angle = Math.random() * Math.PI * 2, out = Math.random() * 1.6 * power;
            particles.emit({ kind: "drop", at, velocity: [Math.cos(angle) * out, (1.5 + Math.random() * 3.4) * (.5 + power * .5), Math.sin(angle) * out], colour: [.75, .81, .83], size: .02 + Math.random() * .035 * power, life: .9, gravity: 11, alpha: .9 });
        }
        for (let i = 0; i < 2 + power * 3; i++) particles.emit({ at, velocity: [spread(power), .8 + Math.random() * power, spread(power)], colour: [.78, .84, .86], size: .12 + power * .2, grow: 1.1 * power, life: .6, alpha: .6, drag: 2 });
        this.sound.at(power > .7 ? "splash" : "plop", at, { volume: Math.min(1, .35 + power * .5), near: 5, rate: power > 1.2 ? .8 : 1 });
    }

    blood(at: ArrayLike<number>, amount: number) {
        for (let i = 0; i < amount; i++) this.stage.particles.emit({ at, velocity: [spread(1.2), spread(.7), spread(1.2)], colour: [.34, .04, .05], size: .15, grow: .55, life: 1.6 + Math.random(), alpha: .6, drag: 1.6 });
    }

    /** A bullet went in: a small spray behind it, you still see who you shoot at. */
    wound(at: ArrayLike<number>, direction: Point3) {
        for (let i = 0; i < 5; i++) this.stage.particles.emit({ kind: "drop", at, velocity: [direction[0] * 2 + spread(1.1), direction[1] * 2 + 1 + spread(.8), direction[2] * 2 + spread(1.1)], colour: [.36, .04, .05], size: .018, life: .45, gravity: 9, alpha: .9 });
        this.stage.particles.emit({ at, colour: [.36, .05, .06], size: .05, grow: .35, life: .3, alpha: .4, drag: 2 });
    }

    muzzle(at: Point3, direction: Point3, big: boolean) {
        const { particles, flash } = this.stage;
        flash.at = at;
        flash.power = big ? 1.7 : 1.1;
        particles.emit({ kind: "drop", at, colour: [1, .8, .45], size: big ? .16 : .1, life: .045, glow: true, alpha: .9 });
        for (let i = 0; i < 3; i++)
        {
            const v = direction.map(value => value * (.1 + Math.random() * .16) * (big ? 1.5 : 1) + spread(.035));
            particles.emit({ kind: "streak", at: at.map((value, k) => value + v[k] / 2), axis: v, colour: [1, .7, .32], size: .025, life: .05, glow: true });
        }
        particles.emit({ at, velocity: direction.map(value => value * 1.6), colour: [.7, .72, .72], size: .04, grow: .5, life: .4, alpha: .22, drag: 3 });
    }

    tracer(from: Point3, to: Point3) {
        const d = to.map((value, k) => value - from[k]), length = Math.hypot(...d);
        if (length < 4) return;
        // a short piece of light on its way, quicker than you can follow
        const piece = Math.min(length * .4, 9), speed = Math.min(420, length / .05);
        this.stage.particles.emit({
            kind: "streak", at: from.map((value, k) => value + d[k] / length * (piece / 2 + 1)), velocity: d.map(value => value / length * speed), axis: d.map(value => value / length * piece),
            colour: [1, .86, .6], size: .011, life: Math.max(.03, (length - piece) / speed), alpha: .55, glow: true,
        });
    }

    private leak(at: Point3, normal: Point3, holds: Pipe["holds"]) {
        if (this.leaks.length >= LEAKS) this.stop(0);
        const voice = this.sound.at(holds === "water" ? "gush" : holds, at, { volume: holds === "water" ? .3 : .55, near: 2.5 }, true);
        this.leaks.push({ at, normal, holds, age: 0, owed: 0, voice });
    }

    private stop(index: number) {
        const [leak] = this.leaks.splice(index, 1);
        leak.voice?.stop({ seconds: .6 });
    }

    update(dt: number, eye: ArrayLike<number>) {
        const { particles } = this.stage;
        for (let i = this.leaks.length - 1; i >= 0; i--)
        {
            const leak = this.leaks[i], { at, normal, holds } = leak;
            leak.age += dt;
            if (leak.age > LEAK_SECONDS) { this.stop(i); continue; }
            // full pressure at first, then it dies down
            const pressure = Math.min(1, (LEAK_SECONDS - leak.age) / 7);
            leak.voice?.gain.gain.setTargetAtTime((holds === "water" ? .3 : .55) * pressure, leak.voice.context.currentTime, .1);
            leak.owed += dt * (holds === "water" ? 60 : 38);
            while (leak.owed >= 1)
            {
                leak.owed--;
                const push = (holds === "water" ? 2.6 : 6.5 + Math.random() * 2) * (.3 + pressure * .7), loose = holds === "water" ? .18 : .55;
                const velocity = [normal[0] * push + spread(loose), normal[1] * push + spread(loose), normal[2] * push + spread(loose)];
                if (holds === "water") particles.emit({ kind: "drop", at, velocity, colour: [.6, .7, .73], size: .022, life: .9, gravity: 10, alpha: .85 });
                else particles.emit({ at, velocity, colour: holds === "gas" ? [.8, .78, .62] : [.86, .89, .9], size: .035, grow: 1, life: .75 + Math.random() * .5, alpha: holds === "gas" ? .22 : .5 * (.4 + pressure * .6), drag: 3.2, gravity: -1.2 });
            }
        }

        this.smoke -= dt;
        if (this.smoke < 0)
        {
            this.smoke = .16;
            // heavy and dark, with a cough of black now and then
            const cough = Math.sin(this.stage.time * .37) > .75, grey = cough ? .13 : .22 + Math.random() * .08, [x, y, z] = this.ship.funnel;
            particles.emit({ at: [x + spread(.8), y, z + spread(1)], velocity: [1.2 + spread(.35), 2.6 + Math.random() * .8, 4.2 + spread(.4)], colour: [grey, grey * 1.02, grey * 1.05], size: .85, grow: 1.05, life: 12, alpha: cough ? .55 : .42, drag: .1, ease: .4 });
        }
        // warm air out of the ventilators
        this.steam -= dt;
        if (this.steam < 0 && this.ship.vents.length)
        {
            this.steam = .14;
            const [x, y, z] = this.ship.vents[Math.floor(Math.random() * this.ship.vents.length)];
            particles.emit({ at: [x + spread(.15), y, z + spread(.1)], velocity: [.35 + spread(.15), .7 + Math.random() * .4, .8 + spread(.2)], colour: [.84, .87, .88], size: .22, grow: .42, life: 3.2, alpha: .2, drag: .3, ease: .5 });
        }
        // low banks rolling over the water
        this.wisp -= dt;
        if (this.wisp < 0)
        {
            this.wisp = .3;
            const angle = Math.random() * Math.PI * 2, far = 14 + Math.random() * 55, x = eye[0] + Math.cos(angle) * far, z = eye[2] + Math.sin(angle) * far;
            if (Math.abs(x) > 24 || z < -88 || z > 74) particles.emit({ at: [x, .9 + Math.random() * 1.6, z], velocity: [.9, .04, .6], colour: [.72, .78, .8], size: 3 + Math.random() * 4, grow: .25, life: 11, alpha: .16, ease: 3 });
        }
    }

    /** Specks drifting past a diver's eyes. */
    specks(eye: ArrayLike<number>, dt: number) {
        if (Math.random() > dt * 40) return;
        this.stage.particles.emit({ kind: "drop", at: [eye[0] + spread(4), eye[1] + spread(3), eye[2] + spread(4)], velocity: [spread(.12), .05, spread(.12)], colour: [.5, .62, .6], size: .007 + Math.random() * .008, life: 3, alpha: .5, ease: .8 });
    }
}
