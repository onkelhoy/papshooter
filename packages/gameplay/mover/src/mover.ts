import { Vector3 } from "@papit/vector";

import { turn, type Solids } from "./solids";
import type { Ladder, MoveInput, MoverSetting, Point3, Solid } from "./types";

/** fixed steps, so every machine moves the same */
const STEP = 1 / 120;
/** a foot this far over an edge still stands */
const EDGE = .15;
/** how far below the feet the ground still holds them, walking down stairs */
const SNAP = .4;
/** water this far over the feet makes them float */
const FLOAT = 1.25;

/** 1 unit in Source is .0254 m: 250 u/s run, 301 u/s jump, 800 u/s² gravity. */
const DEFAULTS: MoverSetting = {
    radius: .32, height: 1.83, crouched: 1.3,
    run: 6.6, walk: 3.4, crouch: 2.6, swim: 2.9, climb: 3.6,
    gravity: 20.3, jump: 7.4, step: .45,
    friction: 6, accelerate: 9, airAccelerate: 14, airSpeed: .8,
};

export type MoveMode = "walk" | "ladder" | "swim";

/**
 * A player's body the way Counter-Strike moves it: friction and acceleration on the ground, strafing in the air,
 * plus ladders and swimming. No camera and no keys: `update(dt, input)`.
 */
export class Mover {
    readonly feet = Vector3.zero;
    readonly velocity = Vector3.zero;
    readonly setting: MoverSetting;
    mode: MoveMode = "walk";
    grounded = true;
    crouching = false;
    height: number;
    /** downwards speed of a landing this update, m/s */
    landed = 0;
    /** entered the water this update, with this speed */
    splashed = 0;
    jumped = false;
    ladder: Ladder | null = null;

    private left = 0;
    /** no grabbing again right after letting go */
    private slippery = 0;

    constructor(private readonly solids: Solids, setting: Partial<MoverSetting> = {}) {
        this.setting = { ...DEFAULTS, ...setting };
        this.height = this.setting.height;
    }

    /** horizontal, m/s */
    get speed() { return Math.hypot(this.velocity.x, this.velocity.z); }
    get eye() { return this.feet.y + this.height - .17; }

    place([x, y, z]: Point3) {
        this.feet.x = x; this.feet.y = y; this.feet.z = z;
        this.velocity.fill(0);
        this.mode = "walk";
        this.ladder = null;
        this.grounded = true;
    }

    update(dt: number, input: MoveInput) {
        this.landed = this.splashed = 0;
        this.jumped = false;
        this.left += Math.min(dt, .1);
        while (this.left >= STEP)
        {
            this.left -= STEP;
            this.slippery = Math.max(0, this.slippery - STEP);
            this.step(STEP, input);
        }
    }

    private step(dt: number, input: MoveInput) {
        this.crouch(dt, input.crouch && this.mode !== "swim");

        const deep = this.depth();
        if (this.mode !== "ladder" && deep > FLOAT && this.mode !== "swim")
        {
            this.splashed = Math.max(.1, -this.velocity.y);
            this.velocity.y *= .35;
            this.mode = "swim";
            this.grounded = false;
        }
        else if (this.mode === "swim" && deep < FLOAT - .35) this.mode = "walk";

        if (this.mode !== "ladder") this.grab(input);
        if (this.mode === "ladder") this.climb(dt, input);
        else if (this.mode === "swim") this.swim(dt, input);
        else this.walk(dt, input);
    }

    private depth() {
        const { water } = this.setting;
        return water ? water(this.feet.x, this.feet.z) - this.feet.y : -Infinity;
    }

    private crouch(dt: number, wanted: boolean) {
        const { height, crouched } = this.setting;
        // no standing up into a ceiling
        if (!wanted && this.height < height && this.ceiling(this.feet.y + height) < this.feet.y + height) wanted = true;
        this.crouching = wanted;
        const target = wanted ? crouched : height;
        this.height += Math.sign(target - this.height) * Math.min(Math.abs(target - this.height), dt * 5);
    }

    // ------------------------------------------------------------------ on foot

    private walk(dt: number, input: MoveInput) {
        const { setting, velocity: v, feet } = this;
        const [x, z] = wish(input);
        const top = this.crouching ? setting.crouch : input.walk ? setting.walk : setting.run;

        // a held key keeps hopping
        if (input.jump && this.grounded)
        {
            v.y = setting.jump;
            this.grounded = false;
            this.jumped = true;
        }

        if (this.grounded)
        {
            const speed = this.speed;
            if (speed > 0)
            {
                const keep = Math.max(0, speed - Math.max(speed, 2) * setting.friction * dt) / speed;
                v.x *= keep; v.z *= keep;
            }
            this.accelerate(x, z, top, setting.accelerate * top * dt);
            v.y = 0;
        }
        else
        {
            this.accelerate(x, z, Math.min(top, setting.airSpeed), setting.airAccelerate * top * dt);
            v.y -= setting.gravity * dt;
        }

        const reach = this.grounded ? setting.step : .15;
        let y = feet.y + v.y * dt;
        this.slide(feet.x + v.x * dt, y, feet.z + v.z * dt, reach);

        if (v.y > 0)
        {
            const ceiling = this.ceiling(y + this.height);
            if (y + this.height > ceiling) { y = ceiling - this.height; v.y = 0; }
        }

        const floor = this.floor(Math.max(feet.y, y) + reach);
        if (y <= floor || (this.grounded && y - floor < SNAP))
        {
            if (!this.grounded) this.landed = Math.max(this.landed, -v.y);
            y = floor;
            v.y = 0;
            this.grounded = true;
        }
        else this.grounded = false;
        feet.y = y;
    }

    /** Source's accelerate: adds speed only up to `top` along the wish, so turning in the air gains some. */
    private accelerate(x: number, z: number, top: number, most: number) {
        const add = top - (this.velocity.x * x + this.velocity.z * z);
        if (add <= 0 || (!x && !z)) return;
        const gain = Math.min(most, add);
        this.velocity.x += x * gain;
        this.velocity.z += z * gain;
    }

    // ------------------------------------------------------------------ in the water

    private swim(dt: number, input: MoveInput) {
        const { setting, velocity: v, feet } = this;
        const [x, z] = wish(input);
        const diving = input.forward > 0 && input.pitch < -.5;
        const flat = input.forward && diving ? Math.cos(input.pitch) : 1;
        const pull = 1 - Math.exp(-2.6 * dt);

        const [cx, cz] = setting.current ?? [0, 0];
        v.x += (x * setting.swim * flat + cx - v.x) * pull;
        v.z += (z * setting.swim * flat + cz - v.z) * pull;

        // floats with the eyes just over the waves, unless swimming down
        const surface = setting.water!(feet.x, feet.z) - (setting.height - .17) + .16;
        const up = diving ? Math.sin(input.pitch) * setting.swim : Math.max(-2, Math.min(2.4, (surface - feet.y) * 3));
        v.y += (up - v.y) * (1 - Math.exp(-4 * dt));

        const y = feet.y + v.y * dt;
        this.slide(feet.x + v.x * dt, y, feet.z + v.z * dt, .1);
        feet.y = y;
    }

    // ------------------------------------------------------------------ ladders

    private grab(input: MoveInput) {
        if (this.slippery > 0 || input.forward <= 0) return;
        const { x, y, z } = this.feet;
        for (const ladder of this.setting.ladders ?? [])
        {
            if (y < ladder.bottom - 1.2 || y > ladder.top - .3) continue;
            if (Math.hypot(x - ladder.x, z - ladder.z) > .75) continue;
            // only when looking at it
            if (Math.cos(input.yaw - ladder.yaw) < .35) continue;
            this.ladder = ladder;
            this.mode = "ladder";
            this.velocity.fill(0);
            this.grounded = false;
            return;
        }
    }

    private climb(dt: number, input: MoveInput) {
        const { feet, velocity: v, setting } = this, ladder = this.ladder!;
        if (input.jump)
        {
            this.letGo();
            v.x = Math.sin(ladder.yaw) * 3.5; v.z = Math.cos(ladder.yaw) * 3.5; v.y = 2.5;
            return;
        }
        const up = input.forward * (input.pitch < -.6 ? -1 : 1);
        v.x = v.z = 0;
        v.y = up * setting.climb;
        const ease = 1 - Math.exp(-14 * dt);
        feet.x += (ladder.x - feet.x) * ease;
        feet.z += (ladder.z - feet.z) * ease;
        feet.y += v.y * dt;

        if (feet.y >= ladder.top)
        {
            const exit = ladder.exit;
            this.place(exit);
            this.slippery = .4;
        }
        else if (up < 0 && (feet.y <= ladder.bottom || feet.y <= this.floor(feet.y + .3))) this.letGo();
    }

    letGo() {
        this.ladder = null;
        this.mode = "walk";
        this.slippery = .5;
    }

    // ------------------------------------------------------------------ boxes

    /** The highest top under the feet, up to `from`. */
    private floor(from: number) {
        let y = -Infinity;
        for (const solid of this.solids.near(this.feet.x, this.feet.z))
        {
            const top = solid.max[1];
            if (top > y && top <= from && this.over(solid)) y = top;
        }
        return y;
    }

    /** The lowest underside over the feet, below `head`. */
    private ceiling(head: number) {
        let y = Infinity;
        for (const solid of this.solids.near(this.feet.x, this.feet.z))
        {
            const bottom = solid.min[1];
            if (bottom < y && bottom < head && bottom >= this.feet.y + this.setting.crouched - .1 && this.over(solid)) y = bottom;
        }
        return y;
    }

    private over(solid: Solid) {
        const [x, z] = this.local(solid, this.feet.x, this.feet.z);
        return x > solid.min[0] - EDGE && x < solid.max[0] + EDGE && z > solid.min[2] - EDGE && z < solid.max[2] + EDGE;
    }

    private local(solid: Solid, x: number, z: number): [number, number] {
        if (!solid.yaw) return [x, z];
        const [lx, , lz] = turn([x, 0, z], centre(solid), -solid.yaw);
        return [lx, lz];
    }

    /** Moves the feet to x / z, out of every box they would be in. Tops within `reach` are floors. */
    private slide(x: number, y: number, z: number, reach: number) {
        const { feet, velocity: v, setting: { radius } } = this;
        for (let pass = 0; pass < 3; pass++)
        {
            let clear = true;
            for (const solid of this.solids.near(x, z))
            {
                const { min, max } = solid;
                if (y >= max[1] - reach || y + this.height <= min[1]) continue;
                const [lx, lz] = this.local(solid, x, z);
                const dx = lx - Math.max(min[0], Math.min(lx, max[0])), dz = lz - Math.max(min[2], Math.min(lz, max[2]));
                const distance = Math.hypot(dx, dz);
                if (distance >= radius) continue;

                let nx: number, nz: number, push: number;
                if (distance > 1e-6) { nx = dx / distance; nz = dz / distance; push = radius - distance; }
                else
                {
                    // the centre is inside: out the nearest side
                    const sides = [lx - min[0], max[0] - lx, lz - min[2], max[2] - lz], side = sides.indexOf(Math.min(...sides));
                    nx = side === 0 ? -1 : side === 1 ? 1 : 0;
                    nz = side === 2 ? -1 : side === 3 ? 1 : 0;
                    push = sides[side] + radius;
                }
                if (solid.yaw) [nx, , nz] = turn([nx, 0, nz], [0, 0, 0], solid.yaw);
                x += nx * push; z += nz * push;
                const into = v.x * nx + v.z * nz;
                if (into < 0) { v.x -= into * nx; v.z -= into * nz; }
                clear = false;
            }
            if (clear) break;
        }
        feet.x = x; feet.z = z;
    }
}

const centre = ({ min, max }: Solid): Point3 => [(min[0] + max[0]) / 2, 0, (min[2] + max[2]) / 2];

/** The keys as a unit direction, yaw 0 looks along -z. */
function wish({ forward, right, yaw }: MoveInput): [number, number] {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const x = -sin * forward + cos * right, z = -cos * forward - sin * right, length = Math.hypot(x, z);
    return length > 0 ? [x / Math.max(1, length), z / Math.max(1, length)] : [0, 0];
}
