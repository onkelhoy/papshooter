import type { Point3 } from "@web-shooter/mover";
import { FALL, LIMIT, ranked, teamKills, type Death, type Pose, type Room, type Round, type Shot } from "@web-shooter/net";
import { DAMAGE, GUNS } from "@web-shooter/weapons";

import type { Captain } from "./captain";
import type { Player, World } from "./player";
import { Soldier, type Kit } from "./soldier";

const POSES_PER_SECOND = 20;
export const HEAD = 3.4, LEGS = .75;

/** You and the others: sends what you do, shows what they do. */
export class Online {
    private readonly soldiers = new Map<string, Soldier>();
    /** what one pull of the trigger did to each */
    private readonly hits = new Map<string, { damage: number; head: boolean }>();
    private owed = 0;
    private thrown = 0;
    private aboard = false;

    constructor(private readonly world: World, private readonly player: Player, readonly room: Room, private readonly captain: Captain) {
        player.foes = (from, direction, reach) => this.aim(from, direction, reach);
        player.onshot = (gun, ends) => this.shot(gun, ends);
        player.ondied = (by, gun, head) => room.died({ by, gun, head });
        player.ondrop = drop => { const { body: { position: p, velocity: v, angularVelocity: s } } = drop; drop.id = `${room.me}-${this.thrown++}`; room.threw({ id: drop.id, gun: drop.asset.id, rounds: drop.gun.rounds, at: [p.x, p.y, p.z], velocity: [v.x, v.y, v.z], yaw: drop.yaw, spin: [s.x, s.y, s.z] }); };
        player.ontake = drop => room.took(drop.id);
        player.places = () => this.place();

        const { drops, assets, stage, hud } = world;
        room.on("pose", ({ id, pose }) => this.soldier(id).take(pose));
        room.on("left", id => { this.soldiers.get(id)?.remove(); this.soldiers.delete(id); });
        room.on("shot", ({ id, shot }) => this.fired(id, shot));
        room.on("hit", ({ id, hit }) => player.hit(hit.damage, id, hit.gun, hit.head));
        room.on("died", ({ id, death }) => this.fell(id, death));
        room.on("threw", ({ thrown: { id, gun, rounds, at, velocity, yaw, spin } }) => {
            const made = player.make(gun);
            made.oncue = undefined;
            made.rounds = Math.max(0, Math.min(made.rounds, rounds | 0));
            drops.add(made, assets.guns[gun], at, velocity, yaw, spin).id = id;
        });
        room.on("took", ({ drop }) => { const taken = drops.list.find(({ id }) => id === drop); if (taken) drops.take(taken); });
        room.on("captain", ({ id, gun, head }) => { captain.fall(); this.mourn(this.name(id), gun, head, false); });
        captain.onfell = (gun, head) => { room.captain({ gun, head }); this.mourn(this.name(room.me), gun, head, true); };
        let number = room.round.number;
        room.on("round", round => {
            if (room.isHost) round.hour = stage.hour;
            else if (Math.abs(round.hour - stage.hour) > .15) stage.hour = round.hour;
            for (const [id, soldier] of this.soldiers) soldier.wear(this.kit(id));
            if (round.number !== number) { number = round.number; if (this.aboard) player.spawn(); }
            hud.score(this.scores(round));
        });
        hud.score(this.scores(room.round));
    }

    /** Back to being alone. */
    close() {
        const { player } = this;
        this.captain.onfell = undefined;
        for (const soldier of this.soldiers.values()) soldier.remove();
        this.soldiers.clear();
        player.foes = player.onshot = player.ondied = player.ondrop = player.ontake = player.places = undefined;
        this.world.hud.score(null);
        this.room.leave();
    }

    /** The captain is dead, everyone should know who did it. */
    private mourn(killer: string | null, gun: string, head: boolean, mine: boolean) { this.world.hud.killed({ killer: killer ?? "Someone", victim: "The captain", gun: GUNS[gun]?.name ?? null, head, mine }); }

    private name(id: string | null) { return this.room.round.scores.find(score => score.id === id)?.name ?? null; }
    private teamOf(id: string) { return this.room.round.scores.find(score => score.id === id)?.team; }
    private friend(id: string) { return this.room.team !== null && this.teamOf(id) === this.room.team; }
    private kit(id: string): Kit { return this.room.round.mode === "free" ? "sailor" : this.teamOf(id) ? "blue" : "red"; }

    private soldier(id: string) {
        let soldier = this.soldiers.get(id);
        if (soldier) return soldier;
        const { stage, assets, sound } = this.world;
        this.soldiers.set(id, soldier = new Soldier(stage, assets.soldier, assets.guns, this.kit(id)));
        soldier.onstep = at => sound.at(`step-${1 + Math.floor(Math.random() * 6)}`, at, { volume: .7, near: 2.4 });
        return soldier;
    }

    private scores(round: Round) {
        const teams = round.mode === "teams", list = ranked(round.scores).map(({ id, name, team, kills, deaths }) => ({ name, kills, deaths, me: id === this.room.me, team: teams ? team : null }));
        return { left: round.left, over: round.over, limit: LIMIT[round.mode], list, teams: teams ? [teamKills(round, 0), teamKills(round, 1)] as [number, number] : null };
    }

    /** Far from who's after you, on your own end of the ship with teams. */
    private place() {
        const { spawns } = this.world.ship, { team } = this.room, foes = [...this.soldiers].filter(([id, soldier]) => soldier.alive && !this.friend(id)).map(([, { at }]) => at);
        const choices = spawns.map(({ at }, i) => ({ i, near: Math.min(80, ...foes.map(foe => Math.hypot(foe[0] - at[0], (foe[1] - at[1]) * 3, foe[2] - at[2]))) + Math.random() * 18, z: at[2] }));
        const own = team === null ? choices : choices.filter(({ z }) => team === 0 ? z < -15 : z > 15);
        return own.sort((a, b) => b.near - a.near)[0].i;
    }

    // ------------------------------------------------------------------ shooting

    private aim(from: Point3, direction: Point3, reach: number) {
        let best: { t: number; hit: (gun: string) => void } | null = null;
        for (const [id, soldier] of this.soldiers)
        {
            const at = soldier.cast(from, direction, best?.t ?? reach);
            if (!at) continue;
            best = { t: at.t, hit: gun => {
                this.world.effects.wound([0, 1, 2].map(k => from[k] + direction[k] * at.t), direction);
                if (this.friend(id) || this.room.round.over) return;
                const far = gun === "ithaca-m37" ? Math.max(.25, 1 - Math.max(0, at.t - 7) / 26) : gun === "m1911" ? Math.max(.6, 1 - at.t / 120) : 1;
                const sum = this.hits.get(id) ?? { damage: 0, head: false };
                sum.damage += DAMAGE[gun] * far * (at.head ? HEAD : at.legs ? LEGS : 1);
                sum.head ||= at.head;
                this.hits.set(id, sum);
            } };
        }
        return best;
    }

    private shot(gun: string, ends: Point3[]) {
        const { room, hits, world: { hud, sound } } = this, short = (value: number) => Math.round(value * 100) / 100;
        room.shot({ gun, ends: ends.map(end => end.map(short) as Point3) });
        for (const [id, { damage, head }] of hits) room.hit(id, { damage: Math.round(damage), head, gun });
        if (hits.size) { hud.mark(); sound.play("body", { volume: .35, rate: 1.9 }); }
        hits.clear();
    }

    /** Someone else's shot: the flash, the bang and what it hits. */
    private fired(id: string, { gun, ends }: Shot) {
        const soldier = this.soldiers.get(id), { effects, solids, sound } = this.world;
        if (!soldier?.pose) return;
        const from = soldier.muzzle, first = ends[0] ?? from, long = Math.hypot(...first.map((value, k) => value - from[k])) || 1;
        effects.muzzle(from, first.map((value, k) => (value - from[k]) / long) as Point3, gun === "ithaca-m37");
        const inside = !!solids.cast([from[0], from[1] + .3, from[2]], [0, 1, 0], 6);
        sound.at(`${gun}/shot-${inside ? "indoor" : "open"}-${1 + Math.floor(Math.random() * 2)}`, from, { volume: .95, near: 9 });
        ends.forEach((end, i) => {
            const d = end.map((value, k) => value - from[k]), far = Math.hypot(...d);
            if (i < 3) effects.tracer(from, end);
            // the wall right behind where it ended
            const wall = far > .5 && solids.cast(from, d.map(value => value / far) as Point3, far + .3);
            if (wall && wall.t > far - .3) effects.hit(wall);
        });
    }

    private fell(id: string, { by, gun, head }: Death) {
        const { hud, sound, effects } = this.world, { me } = this.room, soldier = this.soldiers.get(id), killer = by === id ? null : this.name(by);
        hud.killed({ killer, victim: this.name(id) ?? "Someone", gun: gun && GUNS[gun] ? GUNS[gun].name : null, head, mine: by === me || id === me, fell: gun === FALL });
        if (id === me && gun !== FALL) hud.say(killer ? `${killer} got you with the ${GUNS[gun ?? ""]?.name ?? "gun"}` : "The sea got you");
        if (soldier) { effects.blood([soldier.at[0], soldier.at[1] + 1.1, soldier.at[2]], 8); sound.at("body", soldier.at, { volume: .7, near: 4, rate: .7 }); }
    }

    // ------------------------------------------------------------------ every frame

    /** `aboard`: you walk round, else the others don't see you yet. */
    update(dt: number, aboard: boolean) {
        const { room, player, world: { controls, hud } } = this;
        for (const soldier of this.soldiers.values()) soldier.update(dt);
        this.aboard = aboard;
        if (!aboard) return;
        if ((this.owed += dt * POSES_PER_SECOND) >= 1)
        {
            this.owed %= 1;
            const { mover } = player, { x, y, z } = mover.feet;
            const pose: Pose = { at: [x, y, z], yaw: controls.yaw, pitch: controls.pitch, crouching: mover.crouching, dead: player.lying, swimming: player.swimming, grounded: mover.grounded, aiming: controls.aiming, gun: player.holding, time: performance.now() / 1000 };
            room.pose(pose);
        }

        // who's that?
        const eye = player.eye, direction = player.ahead, wall = this.world.solids.cast(eye, direction, 60);
        let seen = "", near = wall?.t ?? 60;
        for (const [id, soldier] of this.soldiers) { const at = soldier.cast(eye, direction, near); if (at) { near = at.t; seen = this.name(id) ?? ""; } }
        hud.who(seen);
    }
}
