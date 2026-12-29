import { Vector3 } from "@papit/vector";

/**
 * patrol: round the ship, fin out. chase: someone fell in, fast to them. circle: round them, closer and closer.
 * dive: the fin goes under, now you can't see it. strike: up at them. hold: jaws shut, shaking. leave: off, to come again.
 */
export type SharkState = "patrol" | "chase" | "circle" | "dive" | "strike" | "hold" | "leave";

export type Prey = {
    readonly position: Vector3;
    /** in the water, or on a ladder low enough to be snapped at */
    reachable: boolean;
};

export type SharksSetting = {
    count: number;
    /** height of the water at x / z */
    water: (x: number, z: number) => number;
    /** moves a point out of the ship's hull */
    keepOut: (point: Vector3, margin: number) => void;
    /** half size of the round trip along x and z */
    route: [number, number];
    onbite?: (shark: Shark) => void;
    onstate?: (shark: Shark) => void;
    random?: () => number;
};

/** the back this deep leaves the fin in the air */
const FIN = .66;
const SPEED: Record<SharkState, number> = { patrol: 2.6, chase: 8.5, circle: 5, dive: 5.5, strike: 13, hold: 2, leave: 6 };
/** rad/s */
const TURN: Record<SharkState, number> = { patrol: .9, chase: 2.6, circle: 2.4, dive: 3, strike: 5, hold: 6, leave: 2 };

export class Shark {
    readonly position = Vector3.zero;
    readonly velocity = Vector3.zero;
    state: SharkState = "patrol";
    /** seconds in this state */
    since = 0;
    /** place on the round trip, radians */
    angle = 0;
    /** which way round, 1 or -1 */
    side = 1;
    yaw = 0;
    pitch = 0;
    roll = 0;
    /** seconds of swimming, faster when it swims faster: time for the clip */
    stroke = 0;
    /** circle for this long before the next dive */
    patience = 0;

    get speed() { return this.velocity.magnitude; }
}

/** The sharks round the ship. Headless: no drawing, no sound, `onbite` and `onstate` tell the game. */
export class Sharks {
    readonly list: Shark[] = [];
    private readonly target = Vector3.zero;
    private readonly random: () => number;

    constructor(private readonly setting: SharksSetting) {
        this.random = setting.random ?? Math.random;
        for (let i = 0; i < setting.count; i++)
        {
            const shark = new Shark();
            shark.angle = i / setting.count * Math.PI * 2;
            shark.side = i % 2 ? -1 : 1;
            this.route(shark);
            shark.position.set(this.target);
            this.list.push(shark);
        }
    }

    /** Metres from the nearest one to `point`. */
    nearest(point: Vector3) {
        let best = Infinity;
        for (const { position } of this.list) best = Math.min(best, Vector3.distance(position, point));
        return best;
    }

    /** Someone is being hunted right now. */
    get hunting() { return this.list.some(({ state }) => state !== "patrol" && state !== "leave"); }

    /** A bullet in the side: off for a while. */
    scare(shark: Shark) {
        this.enter(shark, "leave");
    }

    update(dt: number, prey: Prey | null) {
        const food = prey?.reachable ? prey : null;
        for (const shark of this.list)
        {
            shark.since += dt;
            this.think(shark, food);
            this.move(shark, dt);
        }
    }

    private enter(shark: Shark, state: SharkState) {
        if (shark.state === state) return;
        shark.state = state;
        shark.since = 0;
        // the first one comes soon, the next ones let you hope
        if (state === "circle") shark.patience = 1.2 + this.random() * 2.6;
        this.setting.onstate?.(shark);
    }

    private think(shark: Shark, prey: Prey | null) {
        const { target } = this, { state, position } = shark;

        if (!prey && state !== "patrol" && state !== "leave") this.enter(shark, "leave");
        if (prey && (state === "patrol" || (state === "leave" && shark.since > 2.4))) this.enter(shark, "chase");

        switch (shark.state)
        {
            case "patrol":
                this.route(shark);
                return;
            case "leave":
                target.set([position.x + shark.velocity.x * 2, -4, position.z + shark.velocity.z * 2]);
                if (!prey && shark.since > 4) this.enter(shark, "patrol");
                return;
            case "chase":
                this.around(shark, prey!, 7);
                if (Vector3.distance(position, prey!.position) < 9) this.enter(shark, "circle");
                return;
            case "circle":
                this.around(shark, prey!, Math.max(3.4, 7 - shark.since * 1.1));
                // one at a time, the others keep their fins up
                if (shark.since > shark.patience && !this.list.some(({ state }) => state === "dive" || state === "strike" || state === "hold")) this.enter(shark, "dive");
                return;
            case "dive":
                this.around(shark, prey!, 5);
                target.y = prey!.position.y - 5.5;
                if (shark.since > 1.5) this.enter(shark, "strike");
                return;
            case "strike":
                target.set(prey!.position);
                target.y += .5;
                if (Vector3.distance(position, target) < 1.7)
                {
                    this.enter(shark, "hold");
                    this.setting.onbite?.(shark);
                }
                else if (shark.since > 2.5) this.enter(shark, "circle");
                return;
            case "hold":
                target.set(prey!.position);
                target.y -= 1.5;
                if (shark.since > .7) this.enter(shark, "leave");
        }
    }

    /** The next bit of the way round the ship. */
    private route(shark: Shark) {
        const [x, z] = this.setting.route, { target } = this;
        target.set([Math.cos(shark.angle) * x, 0, Math.sin(shark.angle) * z]);
        target.y = this.setting.water(target.x, target.z) - FIN;
        if (Math.hypot(target.x - shark.position.x, target.z - shark.position.z) < 7) shark.angle += shark.side * .12;
    }

    /** A little further along a ring round the prey, fin out. */
    private around(shark: Shark, { position }: Prey, radius: number) {
        const angle = Math.atan2(shark.position.z - position.z, shark.position.x - position.x) + shark.side * .7;
        const { target } = this;
        target.x = position.x + Math.cos(angle) * radius;
        target.z = position.z + Math.sin(angle) * radius;
        target.y = this.setting.water(target.x, target.z) - FIN;
    }

    private move(shark: Shark, dt: number) {
        const { target } = this, { position, velocity, state } = shark;
        this.setting.keepOut(target, 1.6);
        const dx = target.x - position.x, dy = target.y - position.y, dz = target.z - position.z;
        const distance = Math.hypot(dx, dy, dz) || 1, speed = SPEED[state];

        const turn = 1 - Math.exp(-TURN[state] * dt);
        const before = shark.yaw;
        velocity.x += (dx / distance * speed - velocity.x) * turn;
        velocity.y += (dy / distance * speed - velocity.y) * turn;
        velocity.z += (dz / distance * speed - velocity.z) * turn;
        position.x += velocity.x * dt; position.y += velocity.y * dt; position.z += velocity.z * dt;
        this.setting.keepOut(position, 1.1);

        // only a strike comes out of the water
        const top = this.setting.water(position.x, position.z) - (state === "strike" || state === "hold" ? .1 : FIN);
        if (position.y > top) { position.y = top; velocity.y = Math.min(0, velocity.y); }

        // the model looks along +z
        shark.yaw = Math.atan2(velocity.x, velocity.z);
        shark.pitch = Math.atan2(-velocity.y, Math.hypot(velocity.x, velocity.z));
        const swing = Math.atan2(Math.sin(shark.yaw - before), Math.cos(shark.yaw - before)) / Math.max(dt, 1e-3);
        shark.roll += (Math.max(-.5, Math.min(.5, swing * .25)) + (state === "hold" ? Math.sin(shark.since * 38) * .5 : 0) - shark.roll) * Math.min(1, dt * 8);
        shark.stroke += dt * (.5 + shark.speed * .16);
    }

}
