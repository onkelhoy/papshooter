import { Box, RigidBody, World } from "@papit/rigidbody";
import type { Solid, Solids } from "@web-shooter/mover";
import { Instance, type Stage } from "@web-shooter/renderer";
import { dry } from "@web-shooter/ship";
import type { Gun } from "@web-shooter/weapons";

import type { GunAsset } from "./assets";
import type { Effects } from "./effects";
import type { Sound } from "./sound";

type Point = [number, number, number];
export type Drop = { /** the same for everyone in the game */ id: string; yaw: number; age: number; gun: Gun; asset: GunAsset; body: RigidBody; instance: Instance; wet: number; quiet: number; /** the map puts it back here */ home: Point | null };

const BACK_AFTER = 20;
/** Thrown guns are gone after this, else the deck fills up. */
const LIES_FOR = 60;

/** Guns that lie around or fly through the air, as `@papit/rigidbody` boxes. Only the solids near a moving one are in the world. */
export class Drops {
    readonly list: Drop[] = [];
    private readonly world = new World({ gravity: { x: 0, y: -14, z: 0 }, sleepSpeed: .25, sleepTime: .3 });
    private readonly walls = new Map<Solid, RigidBody>();
    private readonly returning: { drop: Drop; left: number }[] = [];

    constructor(private readonly solids: Solids, private readonly stage: Stage, private readonly effects: Effects, private readonly sound: Sound) { }

    add(gun: Gun, asset: GunAsset, at: Point, velocity: Point, yaw: number, spin: Point, home: Point | null = null, id = "") {
        const [w, h, d] = asset.size;
        const body = new RigidBody({
            shape: new Box(Math.max(w, .06), h * .8, d * .95), mass: 3, position: { x: at[0], y: at[1], z: at[2] }, velocity: { x: velocity[0], y: velocity[1], z: velocity[2] },
            angularVelocity: { x: spin[0], y: spin[1], z: spin[2] }, friction: .6, restitution: .22, linearDamping: .1, angularDamping: .8,
        });
        // thrown on its side, that's how it comes to rest
        body.rotation.setAxisAngle(0, 1, 0, yaw);
        const instance = new Instance(asset.models);
        const drop: Drop = { id: home ? `map ${home}` : id, yaw, age: 0, gun, asset, body, instance, wet: 0, quiet: 0, home };
        this.world.add(body);
        this.list.push(drop);
        this.stage.things.push(instance);
        return drop;
    }

    /** Nothing lies around any more. */
    clear() {
        for (const drop of [...this.list]) this.take(drop);
        this.returning.length = 0;
        for (const body of this.walls.values()) this.world.remove(body);
        this.walls.clear();
    }

    take(drop: Drop) {
        this.world.remove(drop.body);
        this.list.splice(this.list.indexOf(drop), 1);
        this.stage.things.splice(this.stage.things.indexOf(drop.instance), 1);
        if (drop.home) this.returning.push({ drop, left: BACK_AFTER });
    }

    /** The one you look at, or stand on. */
    near(eye: ArrayLike<number>, direction: ArrayLike<number>, reach = 2.6): Drop | null {
        let best: Drop | null = null, most = .6;
        for (const drop of this.list)
        {
            const { position } = drop.body, d = [position.x - eye[0], position.y - eye[1], position.z - eye[2]], far = Math.hypot(...d);
            if (far > reach || drop.wet) continue;
            const facing = (d[0] * direction[0] + d[1] * direction[1] + d[2] * direction[2]) / far + (far < 2 ? .15 : 0);
            if (facing > most) { most = facing; best = drop; }
        }
        return best;
    }

    /** `fresh` makes a full gun for one the map puts back. */
    update(dt: number, fresh: (id: string) => Gun) {
        for (let i = this.returning.length - 1; i >= 0; i--)
        {
            const entry = this.returning[i];
            if ((entry.left -= dt) > 0) continue;
            this.returning.splice(i, 1);
            const { asset, home } = entry.drop;
            this.add(fresh(asset.id), asset, home!, [0, 0, 0], 1, [0, 0, 1], home);
        }

        for (const drop of [...this.list]) if (!drop.home && (drop.age += dt) > LIES_FOR) this.take(drop);

        const awake = this.list.filter(({ body }) => !body.sleeping);
        if (awake.length)
        {
            for (const { body } of awake) this.wall(body);
            const before = awake.map(({ body }) => Math.abs(body.velocity.y));
            this.world.update(dt);
            awake.forEach((drop, i) => {
                drop.quiet = Math.max(0, drop.quiet - dt);
                const lost = before[i] - Math.abs(drop.body.velocity.y);
                if (lost > 1.6 && !drop.quiet && !drop.wet) { drop.quiet = .12; const { x, y, z } = drop.body.position; this.sound.impact("rail", [x, y, z], Math.min(2, lost * .4)); }
                this.float(drop, dt);
            });
        }
        else if (this.walls.size)
        {
            for (const body of this.walls.values()) this.world.remove(body);
            this.walls.clear();
        }

        for (const { body, instance, asset: { middle } } of this.list)
        {
            body.matrix(instance.matrix);
            instance.matrix.translate(-middle[0], -middle[1], -middle[2]);
        }
    }

    private wall({ position }: RigidBody) {
        for (const solid of this.solids.near(position.x, position.z))
        {
            if (this.walls.has(solid)) continue;
            const { min, max, yaw } = solid;
            // a thin wall gets some body behind it, a fast gun must not slip through
            const body = new RigidBody({ shape: new Box(max[0] - min[0], max[1] - min[1], max[2] - min[2]), friction: .7, position: { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 } });
            if (yaw) body.rotation.setAxisAngle(0, 1, 0, yaw);
            this.walls.set(solid, this.world.add(body));
        }
    }

    /** Overboard: a splash, then it sinks for good. */
    private float(drop: Drop, dt: number) {
        const { body } = drop, { position, velocity } = body;
        if (!drop.wet && position.y < this.stage.water(position.x, position.z) && !dry(position.x, position.z))
        {
            drop.wet = .001;
            this.effects.splash([position.x, this.stage.water(position.x, position.z), position.z], .6);
        }
        if (!drop.wet) return;
        drop.wet += dt;
        const keep = Math.exp(-3 * dt);
        velocity.x *= keep; velocity.z *= keep;
        velocity.y = Math.max(velocity.y, -1.6);
        if (drop.wet > 6) this.take(drop);
    }
}
