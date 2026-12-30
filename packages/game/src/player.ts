import type { Camera } from "@papit/game-engine";
import { Mover, type Point3, type Solids } from "@web-shooter/mover";
import type { Stage } from "@web-shooter/renderer";
import type { Shark } from "@web-shooter/sharks";
import { DECK, dry, roomAt, SPEED, type Ship } from "@web-shooter/ship";
import { FALL } from "@web-shooter/net";
import { Gun, GUNS } from "@web-shooter/weapons";

import type { Assets } from "./assets";
import type { Controls } from "./controls";
import type { Drop, Drops } from "./drops";
import type { Effects } from "./effects";
import type { Hud } from "./hud";
import type { Sound } from "./sound";
import { Viewmodel } from "./viewmodel";
import type { Wildlife } from "./wildlife";

/** One of each, in the order of the keys. */
const SLOTS = ["stg-44", "ithaca-m37", "m1911"];
/** m/s with it in your hands: light guns run faster */
const RUN: Record<string, number> = { "stg-44": 6.5, "ithaca-m37": 6.6, "m1911": 7 };
const EMPTY_HANDS = 7.2;
const BITE = 34;
/** Holding G longer than this throws. */
const THROW_AFTER = .22;
const RANGE = 220;
/** m/s of a landing that starts to hurt (two containers high), and that kills (seven of them). */
const HARD = 14.7, DEADLY = 26;
/** Seconds nobody can hurt you after you start again, until you shoot. */
const SAFE = 2;

export type World = { ship: Ship; solids: Solids; stage: Stage; assets: Assets; effects: Effects; drops: Drops; sound: Sound; hud: Hud; controls: Controls; camera: Camera };

/** Something a shot can hit, `t` metres off. */
export type Target = { t: number; hit: (gun: string) => void };

/** You: body, eyes, guns and health. */
export class Player {
    readonly mover: Mover;
    health = 100;
    /** the wildlife needs the player for its bites, so it comes in later */
    wildlife!: Wildlife;

    /** The others, when there are any: the first one in a shot's way. */
    foes?: (from: Point3, direction: Point3, reach: number) => Target | null;
    /** the captain */
    crew?: (from: Point3, direction: Point3, reach: number) => Target | null;
    onshot?: (gun: string, ends: Point3[]) => void;
    ondied?: (by: string | null, gun: string | null, head: boolean) => void;
    ondrop?: (drop: Drop) => void;
    ontake?: (drop: Drop) => void;
    /** picks a place to start again */
    places?: () => number;
    /** walks quietly, however far the stick is */
    soft = false;
    /** there's something to pick up or press here */
    canUse = false;

    private readonly guns: (Gun | null)[] = SLOTS.map(() => null);
    private readonly view: Viewmodel;
    private slot = 2;
    private before = 0;
    /** the kick of the last shots, springs back */
    private readonly punch = [0, 0];
    private dip = 0;
    private lean = 0;
    private eyeY = 0;
    private lowered = 0;
    private walked = 0;
    private hurt = 0;
    private dead = 0;
    private gripped: Shark | null = null;
    private holdingG = -1;
    private blown = 0;
    private safe = 0;

    constructor(private readonly world: World) {
        const { ship, solids, stage, controls } = world;
        this.mover = new Mover(solids, { ladders: ship.ladders, water: (x, z) => stage.water(x, z), current: [0, SPEED * .6] });
        this.view = new Viewmodel(stage);
        controls.onkey = (code, down) => this.key(code, down);
        controls.onwheel = direction => this.next(direction);
        this.spawn(0);
    }

    get eye(): Point3 { return [this.mover.feet.x, this.eyeY, this.mover.feet.z]; }
    get gun() { return this.guns[this.slot]; }
    get lying() { return this.dead > 0; }
    get holding() { return this.gun ? SLOTS[this.slot] : null; }
    get ahead() { return this.direction(); }
    get swimming() { return this.mover.mode === "swim"; }
    /** What the sharks can get at. */
    get prey() {
        const { mode, feet } = this.mover;
        return { position: feet, reachable: !this.dead && (mode === "swim" || (mode === "ladder" && feet.y < -.3)) };
    }

    spawn(index = this.places?.() ?? Math.floor(Math.random() * this.world.ship.spawns.length)) {
        const { at, yaw } = this.world.ship.spawns[index], { controls } = this.world;
        this.mover.place(at);
        controls.yaw = yaw;
        controls.pitch = 0;
        this.health = 100;
        this.dead = this.hurt = 0;
        this.safe = SAFE;
        this.gripped = null;
        this.eyeY = this.mover.eye;
        this.guns.fill(null);
        for (const id of ["stg-44", "m1911"]) this.guns[SLOTS.indexOf(id)] = this.make(id);
        this.slot = -1;
        this.select(0);
    }

    /** Not on the ship: the hands are out of sight. */
    away() { this.view.instance.visible = false; }

    make(id: string) {
        const gun = new Gun(id);
        gun.oncue = cue => this.world.sound.gun(id, cue, this.scene());
        return gun;
    }

    // ------------------------------------------------------------------ guns

    private select(slot: number) {
        if (slot === this.slot || !this.guns[slot]) return;
        this.gun?.cancel();
        this.gun?.aim(false);
        if (this.slot >= 0) this.before = this.slot;
        this.slot = slot;
        this.view.hold(this.world.assets.guns[SLOTS[slot]]);
        this.world.sound.play("whoosh", { volume: .25, rate: 1.4 });
    }

    private next(direction: number) {
        for (let i = 1; i <= SLOTS.length; i++)
        {
            const slot = (Math.max(0, this.slot) + direction * i + SLOTS.length * 3) % SLOTS.length;
            if (this.guns[slot]) return this.select(slot);
        }
    }

    private key(code: string, down: boolean) {
        if (code === "Tab") this.world.hud.board(down);
        if (this.dead) return;
        if (code === "KeyG")
        {
            if (down) this.holdingG = 0;
            else if (this.holdingG >= 0) { this.letGo(this.holdingG > THROW_AFTER); this.holdingG = -1; }
        }
        if (!down) return;
        if (code.startsWith("Digit")) this.select(Number(code.slice(5)) - 1);
        else if (code === "KeyQ") this.select(this.before);
        else if (code === "KeyR") this.gun?.reload();
        else if (code === "KeyF") this.pickUp();
    }

    /** Throws the gun in your hands, or lays it down in front of you. */
    private letGo(thrown: boolean) {
        const { gun, eye } = this, { assets, controls, drops, solids, sound } = this.world;
        if (!gun) return;
        const [x, y, z] = this.direction(0, thrown ? .12 : 0), { velocity } = this.mover;
        // not through the wall you stand at
        const room = Math.min(.55, Math.max(0, (solids.cast(eye, [x, y, z], 1)?.t ?? 1) - .3));
        const at: Point3 = [eye[0] + x * room, eye[1] - .15 + y * room, eye[2] + z * room], power = thrown ? 10.5 : 1.2;
        gun.cancel();
        gun.oncue = undefined;
        const drop = drops.add(gun, assets.guns[SLOTS[this.slot]], at, [x * power + velocity.x, y * power + (thrown ? 1.5 : 0), z * power + velocity.z], controls.yaw + (thrown ? 0 : 1.2), thrown ? [-7, 3, 2] : [0, 0, 2.4]);
        this.ondrop?.(drop);
        sound.play("whoosh", { volume: thrown ? .6 : .2 });

        this.guns[this.slot] = null;
        this.view.hold(null);
        const other = [this.before, 0, 1, 2].find(slot => this.guns[slot]);
        this.slot = -1;
        if (other !== undefined) this.select(other);
    }

    private pickUp() {
        if (this.atHorn) return this.blow();
        const { drops, assets, sound } = this.world, drop = drops.near(this.eye, this.direction());
        if (!drop) return;
        const { id } = drop.asset, slot = SLOTS.indexOf(id);
        drops.take(drop);
        this.ontake?.(drop);
        const { rounds } = drop.gun;
        const gun = this.make(id);
        // a second one gives you the fuller magazine
        gun.rounds = Math.max(rounds, this.guns[slot]?.rounds ?? 0);
        this.guns[slot] = gun;
        sound.play(`${id}/mag-in-1`, { volume: .6 });
        if (this.slot === slot) this.view.hold(assets.guns[id]);
        else this.select(slot);
    }

    private get atHorn() {
        const { horn } = this.world.ship, { eye } = this;
        return !this.dead && Math.hypot(horn[0] - eye[0], horn[1] - eye[1], horn[2] - eye[2]) < 1.7;
    }

    /** Our own horn, up on the funnel. After a while the other ship answers. */
    private blow() {
        const { sound, ship, effects } = this.world;
        if (this.blown > 0) return;
        this.blown = 6;
        sound.at("horn", ship.funnel, { volume: 1, near: 45, rate: .82 });
        effects.blast(ship.funnel);
        setTimeout(() => sound.at("horn", [160, 10, -190], { volume: .5, near: 90 }), 7000);
    }

    /** Where you look, or `yaw` / `pitch` radians beside it. */
    private direction(yaw = 0, pitch = 0): Point3 {
        const { controls } = this.world, y = controls.yaw + yaw, p = controls.pitch + this.punch[0] + pitch, flat = Math.cos(p);
        return [-Math.sin(y + this.punch[1]) * flat, Math.sin(p), -Math.cos(y + this.punch[1]) * flat];
    }

    private shoot(gun: Gun) {
        const { effects, solids, controls, stage } = this.world, { eye, mover } = this, id = SLOTS[this.slot];
        const moving = mover.grounded ? mover.speed / 6.5 : 1.4, steady = mover.crouching && mover.grounded ? .6 : 1;
        const [yaw, pitch] = gun.scatter(moving, steady), { pellets = 1, pelletSpread = 0 } = gun.caliber;
        const muzzle = this.view.point("muzzle"), ends: Point3[] = [];
        this.safe = 0;

        for (let i = 0; i < pellets; i++)
        {
            const angle = Math.random() * Math.PI * 2, off = Math.sqrt(Math.random()) * pelletSpread;
            const direction = this.direction(yaw + Math.cos(angle) * off, pitch + Math.sin(angle) * off);
            const wall = solids.cast(eye, direction, RANGE), sea = this.sea(eye, direction, wall?.t ?? RANGE);
            // whoever is first in its way
            const reach = wall?.t ?? RANGE, animal = [this.foes?.(eye, direction, reach), this.crew?.(eye, direction, reach), this.wildlife.cast(eye, direction, reach)].reduce<Target | null>((first, next) => next && next.t < (first?.t ?? Infinity) ? next : first, null);
            stage.nudge(eye, direction, wall?.t ?? RANGE);
            const t = animal?.t ?? sea ?? wall?.t ?? RANGE;
            const end: Point3 = [eye[0] + direction[0] * t, eye[1] + direction[1] * t, eye[2] + direction[2] * t];
            if (sea !== null && (!animal || sea < animal.t)) effects.splash([eye[0] + direction[0] * sea, eye[1] + direction[1] * sea, eye[2] + direction[2] * sea], .3);
            ends.push(end);
            if (animal) animal.hit(id);
            else if (sea === null && wall) effects.hit(wall);
            if (i < 3) effects.tracer(muzzle, end);
        }

        this.onshot?.(id, ends);
        const { kick, climb, side } = gun.recoil();
        this.punch[0] += kick; this.punch[1] += side * .6;
        controls.pitch = Math.min(1.54, controls.pitch + climb);
        this.view.shoot(id === "stg-44" ? .55 : id === "m1911" ? .85 : 1.4);
        effects.muzzle(muzzle, this.direction(), id === "ithaca-m37");
    }

    /** How far to the water along a shot, null when something else is first. */
    private sea(from: Point3, direction: Point3, reach: number) {
        const { stage } = this.world;
        if (direction[1] >= 0 || from[1] < stage.water(from[0], from[2])) return null;
        let t = -from[1] / direction[1];
        t = (stage.water(from[0] + direction[0] * t, from[2] + direction[2] * t) - from[1]) / direction[1];
        if (dry(from[0] + direction[0] * t, from[2] + direction[2] * t)) return null;
        return t > 0 && t < reach ? t : null;
    }

    /** What the shot sounds like here. */
    private scene() {
        const { solids } = this.world, { eye } = this;
        if (solids.cast(eye, [0, 1, 0], 6)) return "indoor";
        return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, z]) => solids.cast(eye, [x, 0, z], 5)).length > 1 ? "walls" : "open";
    }

    // ------------------------------------------------------------------ the sea

    bitten(shark: Shark) {
        const { sound, effects } = this.world;
        this.gripped = shark;
        this.health -= BITE;
        this.hurt = 1;
        this.mover.velocity.y = -5;
        sound.play("bite", { volume: 1 });
        effects.blood([this.mover.feet.x, this.mover.feet.y + .8, this.mover.feet.z], 16);
        if (this.health <= 0) this.die(null, null, false);
    }

    /** Someone shot you. */
    hit(damage: number, by: string, gun: string, head: boolean) {
        if (this.dead || this.safe > 0) return;
        const { sound } = this.world;
        this.health -= damage;
        this.hurt = Math.min(1, this.hurt + damage / 60);
        this.punch[0] += damage * .0008;
        sound.play("body", { volume: .8, rate: 1.1 });
        if (this.health <= 0) this.die(by, gun, head);
    }

    /** Came down too hard. Water is softer. */
    private fall(speed: number) {
        const damage = (speed - HARD) / (DEADLY - HARD) * 100;
        if (this.dead || damage <= 0) return;
        const { sound, hud } = this.world;
        this.health -= damage;
        this.hurt = Math.min(1, this.hurt + .3 + damage / 60);
        this.punch[0] -= .05 + damage * .001;
        sound.play("body", { volume: .8, rate: .75 });
        if (this.health > 0) return;
        this.die(null, FALL, false);
        hud.say("That was too high");
    }

    private die(by: string | null, gun: string | null, head: boolean) {
        this.health = 0;
        // whoever comes by can have it
        if (this.gun) this.letGo(false);
        this.dead = .001;
        this.ondied?.(by, gun, head);
        this.view.hold(null);
        this.world.sound.play("thud", { volume: .6 });
    }

    // ------------------------------------------------------------------ every frame

    update(dt: number) {
        const { controls, camera, sound, effects, hud, drops, stage } = this.world, { mover, punch } = this;
        const { lying } = this, [right, forward] = controls.move;
        this.safe -= dt;
        mover.setting.run = this.gun ? RUN[SLOTS[this.slot]] : EMPTY_HANDS;
        const aiming = controls.aiming = controls.buttons[2] && !!this.gun;
        mover.update(dt, {
            forward: lying ? 0 : forward, right: lying ? 0 : right, yaw: controls.yaw, pitch: controls.pitch,
            jump: !lying && controls.down("Space"), crouch: controls.down("ControlLeft", "KeyC"), walk: this.soft || controls.down("ShiftLeft", "ShiftRight") || aiming,
        });

        // the jaws have you
        if (this.gripped)
        {
            if (this.gripped.state === "hold") { mover.velocity.y -= 14 * dt; mover.velocity.x += this.gripped.velocity.x * dt * 3; mover.velocity.z += this.gripped.velocity.z * dt * 3; }
            else this.gripped = null;
        }

        this.blown -= dt;
        // the sun runs while you hold T
        stage.hours = !this.foes && controls.down("KeyT") ? 1.6 : 24 / 900;
        this.steps(dt);
        this.hands(dt, lying);

        // eyes: smooth over stairs, dip on a landing, lean into a strafe
        const target = mover.eye;
        this.eyeY = mover.grounded && Math.abs(target - this.eyeY) < .7 ? this.eyeY + (target - this.eyeY) * (1 - Math.exp(-20 * dt)) : target;
        const keep = Math.exp(-11 * dt);
        punch[0] *= keep; punch[1] *= keep;
        this.dip *= Math.exp(-9 * dt);
        const across = (mover.velocity.x * Math.cos(controls.yaw) - mover.velocity.z * Math.sin(controls.yaw)) / 7;
        this.lean += (across * -.011 - this.lean) * (1 - Math.exp(-9 * dt));
        const shaken = this.gripped ? Math.sin(stage.time * 41) * .09 : this.swimming ? Math.sin(stage.time * 1.3) * .018 : 0;
        const surface = stage.water(mover.feet.x, mover.feet.z);
        if (this.dead) this.dead += dt;
        camera.position.set([mover.feet.x, this.eyeY - this.dip - Math.min(1, this.dead) * (this.swimming ? 0 : 1.1), mover.feet.z]);
        camera.rotation.set([controls.pitch + punch[0] + shaken * .6, controls.yaw + punch[1], this.lean + shaken + Math.min(1, this.dead) * .5]);

        const { gun } = this;
        camera.fov = 1.25 - (gun?.aimed ?? 0) * .3;
        this.lowered += ((mover.mode === "walk" && !lying ? 0 : 1) - this.lowered) * (1 - Math.exp(-11 * dt));
        this.view.update(dt, camera, gun, { speed: mover.speed, grounded: mover.grounded, fall: mover.velocity.y, lowered: this.lowered }, controls.moved);
        controls.moved[0] = controls.moved[1] = 0;

        const eye: Point3 = [camera.position.x, camera.position.y, camera.position.z], under = this.swimming && eye[1] < surface;
        sound.listen(eye, controls.yaw, controls.pitch);
        this.listen(under);
        if (under) effects.specks(eye, dt);
        this.hurt = Math.max(0, this.hurt - dt * .7);

        const drop = lying || this.swimming ? null : drops.near(eye, this.direction());
        this.canUse = this.atHorn || !!drop;
        const key = controls.touch ? "" : "F  ";
        hud.show({
            health: this.health, gun: gun?.spec.name ?? null, rounds: gun?.rounds ?? 0, magazine: gun?.spec.magazine ?? 0, reloading: (gun?.reloading ?? 0) > 0,
            slots: SLOTS.map((id, i) => ({ name: this.guns[i] ? GUNS[id].name : null, active: i === this.slot })),
            gap: 3 + (gun ? gun.spread(mover.grounded ? mover.speed / 6.5 : 1.4, mover.crouching ? .6 : 1) * 420 : 0) + punch[0] * 60,
            hour: stage.hour,
            prompt: this.atHorn ? `${key}sound the horn` : drop ? `${key}take the ${drop.gun.spec.name}` : this.swimming && !lying ? "Swim to a yellow ladder" : "",
            aimed: (gun?.aimed ?? 0) > .5 || mover.mode !== "walk", hurt: Math.max(this.hurt, lying ? 1 : 0), under, dead: lying,
        });
        if (this.dead > 3.4) this.spawn();
    }

    private steps(dt: number) {
        const { mover } = this, { sound, effects, stage } = this.world;
        if (mover.landed > 3) { this.dip = Math.min(.16, mover.landed * .012); sound.step(false, true, Math.min(1.6, mover.landed * .15)); }
        this.fall(mover.landed);
        if (mover.jumped) sound.step(false, false, .6);
        if (mover.splashed) { effects.splash([mover.feet.x, stage.water(mover.feet.x, mover.feet.z), mover.feet.z], Math.min(2, .5 + mover.splashed * .15)); sound.play("splash", { volume: .8 }); }
        const quiet = mover.crouching || mover.speed < 3.8;
        this.walked += mover.mode === "ladder" ? Math.abs(mover.velocity.y) * dt * 1.8 : mover.grounded ? mover.speed * dt : 0;
        if (this.walked < 2.3) return;
        this.walked = 0;
        if (!quiet || mover.mode === "ladder") sound.step(false, mover.feet.y < DECK - 1 || mover.feet.y > DECK + 1, mover.mode === "ladder" ? .7 : 1);
    }

    private hands(dt: number, lying: boolean) {
        const { gun, mover } = this, { controls } = this.world;
        if (this.holdingG >= 0) this.holdingG += dt;
        if (!gun) return;
        const busy = lying || mover.mode !== "walk";
        gun.update(dt);
        gun.aim(controls.buttons[2] && !busy);
        if (!busy && gun.trigger(controls.buttons[0]) === "shot") this.shoot(gun);
    }

    /** Wind on top, the hum of the ship below, the swell when you're near the water. */
    private listen(under: boolean) {
        const { sound } = this.world, { x, y, z } = this.mover.feet, inside = roomAt(x, y + 1, z) > 0, high = Math.max(0, this.eyeY - DECK - 4);
        const side = Math.max(0, 1 - Math.max(0, 16 - Math.abs(x)) / 4);
        // the closer to the engine the louder: through the whole hull below, a hum on deck
        const room = roomAt(x, y + 1, z);
        sound.level("engine-deep", under ? .1 : room === 2 ? .75 : room === 1 ? .32 : room ? .07 : .04, .8);
        sound.engine(room === 2 ? 1 : room === 1 ? .7 : .3);
        sound.level("under", under ? .5 : 0, .15);
        sound.level("swell", under || inside ? 0 : this.swimming ? .16 : .1 * side, 1);
        sound.level("wind", under ? 0 : inside ? .015 : .1 + Math.min(.12, high * .008), 1);
    }
}

