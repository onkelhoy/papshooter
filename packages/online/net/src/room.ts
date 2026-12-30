import { GameError, GameNetwork, type EndReason, type Game } from "@papit/game-network";
import type { Channel } from "@papit/webrtc";

import { APP, cleanCode, linkTo, longCode, newCode, signalUrl, TIMING, VERSION } from "./config";
import { packPose, readPose } from "./pose";
import { count, enter, newRound, pass } from "./rounds";
import type { Death, Hit, Mode, Mutiny, Pose, Round, Shot, Size, Thrown } from "./types";

/** What's sent all the time may get lost, the next one is on its way already. */
const MEDIA = { channels: { pose: { ordered: false, maxRetransmits: 0 } } };
const MOST_PLAYERS = 10;
/** ms between poses to someone who only has the reliable way open */
const SLOW_POSE = 100;

export type RoomEvents = {
    round: Round;
    pose: { id: string; pose: Pose };
    shot: { id: string; shot: Shot };
    /** someone hit me */
    hit: { id: string; hit: Hit };
    died: { id: string; death: Death };
    threw: { id: string; thrown: Thrown };
    took: { id: string; drop: string };
    /** someone shot the captain */
    captain: Mutiny & { id: string };
    left: string;
    /** what it's doing, to show while you wait. "" when it's fine */
    status: string;
    end: EndReason;
};
const SIZES: readonly Size[] = ["s", "m", "l"];
type Handler<T> = (detail: T) => void;

/**
 * A game with friends, peer to peer. Everyone says where they are, what they shoot and when they die. The host
 * only keeps the clock and the score, and the next in line goes on with those when the host drops.
 *
 * - to everyone: `shot`, `died`, `threw`, `took`, `captain` and poses · to who was hit: `hit`
 * - guest → host: `team` · host → everyone: `round`
 */
export class Room {
    round: Round = newRound("free", 10, "l");
    private game: Game | null = null;
    private readonly network: GameNetwork;
    private channel: Channel | null = null;
    private readonly handlers = new Map<keyof RoomEvents, Set<Handler<any>>>();
    private readonly slow = new Map<string, number>();
    private ticking = 0;
    private ticked = 0;
    private closed = false;

    /** `guns` in an order everyone has, poses only say the number. */
    constructor(private name: string, private readonly guns: readonly string[]) {
        this.network = new GameNetwork({ signal: signalUrl(), app: APP, version: VERSION, profile: { name }, timing: TIMING });
        this.network.addEventListener("status", () => { if (!this.game) this.emit("status", this.waiting); });
        this.network.addEventListener("trying", () => this.emit("status", "Getting you back in…"));
    }

    on<K extends keyof RoomEvents>(event: K, handler: Handler<RoomEvents[K]>) {
        if (!this.handlers.has(event)) this.handlers.set(event, new Set());
        this.handlers.get(event)!.add(handler);
    }

    private emit<K extends keyof RoomEvents>(event: K, detail: RoomEvents[K]) { for (const handler of this.handlers.get(event) ?? []) handler(detail); }

    private get waiting() { return String(this.network.status) === "waking" ? "Waking up the server, this can take a minute…" : "Connecting…"; }

    get me() { return this.game?.me ?? ""; }
    get code() { return this.game ? this.game.code.slice(0, 4) : ""; }
    get link() { return this.code && linkTo(this.code); }
    get isHost() { return !!this.game?.isHost; }
    get score() { return this.round.scores.find(({ id }) => id === this.me); }
    /** Red or blue, null when everyone is on their own. */
    get team() { return this.round.mode === "teams" ? this.score?.team ?? null : null; }

    // ------------------------------------------------------------------ getting in

    async create(mode: Mode, hour: number, size: Size, code = newCode()): Promise<void> {
        this.emit("status", this.waiting);
        // nobody has a fresh code, no need to look for it long
        this.network.config.timing.unknownFor = 0;
        const game = await this.network.createGame({ code: longCode(code), name: `${this.name}'s game`, ownership: "shared", max: MOST_PLAYERS, media: MEDIA });
        // someone else has it: another one
        if (!game.isHost) { game.leave(); return this.create(mode, hour, size); }
        this.round = newRound(mode, hour, size);
        this.enter(game);
    }

    /** Back into it after a reload, or in as someone new. Rejects with a `GameError`. */
    async join(code: string) {
        const clean = cleanCode(code);
        if (!clean) throw new GameError("not-found");
        this.emit("status", this.waiting);
        const last = this.network.last;
        const game = last?.code === longCode(clean) ? await this.network.resume() : null;
        this.enter(game ?? await this.network.joinGame(longCode(clean)));
    }

    leave() {
        this.stop();
        this.network.close();
    }

    private stop() {
        this.closed = true;
        clearInterval(this.ticking);
        this.game = this.channel = null;
        history.replaceState(history.state, "", linkTo(null));
    }

    private enter(game: Game) {
        if (this.closed) return game.leave();
        this.game = game;
        history.replaceState(history.state, "", linkTo(this.code));
        this.listen();

        const from = <T>(type: string, handler: (data: T, id: string) => void) => game.onMessage(type, (data, id) => { if (data && typeof data === "object") handler(data as T, id); });
        from<Round>("round", (round, id) => { if (id === game.host && !this.isHost && Array.isArray(round.scores) && SIZES.includes(round.size)) this.show(round); });
        from<Shot>("shot", (shot, id) => { if (Array.isArray(shot.ends) && shot.ends.every(isPoint) && this.guns.includes(shot.gun)) this.emit("shot", { id, shot: { gun: shot.gun, ends: shot.ends.slice(0, 9) } }); });
        from<Hit>("hit", (hit, id) => { if (hit.damage > 0) this.emit("hit", { id, hit: { ...hit, damage: Math.min(200, hit.damage) } }); });
        from<Death>("died", (death, id) => this.fell(id, death));
        from<Thrown>("threw", (thrown, id) => { if (this.guns.includes(thrown.gun) && isPoint(thrown.at) && isPoint(thrown.velocity) && isPoint(thrown.spin)) this.emit("threw", { id, thrown }); });
        from<{ drop: string }>("took", ({ drop }, id) => this.emit("took", { id, drop: String(drop) }));
        from<Mutiny>("captain", ({ gun, head }, id) => { if (this.guns.includes(gun)) this.emit("captain", { id, gun, head: !!head }); });
        from<{ team: number }>("team", ({ team }, id) => this.change(id, team === 1 ? 1 : 0));
        from<{ data: number[] }>("pose", ({ data }, id) => { if (Array.isArray(data)) this.posed(id, new Float32Array(data).buffer); });

        game.on("join", ({ player, previous }) => {
            if (previous) this.emit("left", previous);
            if (this.isHost) { enter(this.round, player.id, nameOf(player.profile), previous); this.tell(); }
        });
        game.on("leave", ({ player, reason }) => {
            this.emit("left", player.id);
            if (!this.isHost) return;
            // who only dropped keeps the score, until the round is over
            if (reason !== "dropped") this.round.scores = this.round.scores.filter(({ id }) => id !== player.id);
            this.tell();
        });
        game.on("host", () => this.take());
        game.on("reconnecting", () => this.emit("status", "Connection lost, getting you back in…"));
        game.on("reconnected", () => { this.listen(); this.emit("status", ""); });
        game.on("end", reason => { if (this.game === game) { this.stop(); this.network.close(); this.emit("end", reason); } });

        this.ticked = performance.now();
        // not in the drawing loop: that stops while the host looks at another tab
        this.ticking = window.setInterval(() => this.tick(), 1000);
        this.take();
        this.emit("status", "");
        this.emit("round", this.round);
    }

    /** The clock and the score are mine from now on, when I'm the host. */
    private take() {
        const { game } = this;
        if (!game?.isHost) return;
        const here = new Set(game.players.map(({ id }) => id));
        this.round.scores = this.round.scores.filter(({ id }) => here.has(id));
        for (const { id, profile } of game.players) enter(this.round, id, id === game.me ? this.name : nameOf(profile));
        this.tell();
    }

    // ------------------------------------------------------------------ the round

    private show(round: Round) {
        this.round = round;
        this.emit("round", round);
    }

    private tell() {
        this.game?.broadcast("round", this.round);
        this.emit("round", this.round);
    }

    private tick() {
        const now = performance.now(), seconds = (now - this.ticked) / 1000;
        this.ticked = now;
        if (this.isHost)
        {
            const { number } = this.round;
            this.round = pass(this.round, seconds);
            // who dropped and never came back isn't in the new one
            if (this.round.number !== number) this.round.scores = this.round.scores.filter(({ id }) => this.game?.player(id));
            this.tell();
        }
        else this.round.left = Math.max(0, this.round.left - seconds);
    }

    /** Host only: a fresh round of the other kind. */
    setMode(mode: Mode) { this.restart(mode, this.round.size); }

    /** Host only: a fresh round on a longer or shorter ship. */
    setSize(size: Size) { this.restart(this.round.mode, size); }

    private restart(mode: Mode, size: Size) {
        const { round } = this;
        if (!this.isHost || (mode === round.mode && size === round.size)) return;
        this.round = newRound(mode, round.hour, size, round.number + 1, round.scores);
        this.tell();
    }

    setTeam(team: 0 | 1) {
        if (this.isHost) this.change(this.me, team);
        else if (this.game) this.game.send(this.game.host, "team", { team });
    }

    private change(id: string, team: 0 | 1) {
        const { scores } = this.round, score = scores.find(other => other.id === id);
        if (!this.isHost || !score) return;
        score.team = team;
        this.tell();
    }

    rename(name: string) {
        this.name = name;
        this.network.setProfile({ name });
        const mine = this.score;
        if (this.isHost && mine) { mine.name = name; this.tell(); }
    }

    private fell(id: string, death: Death) {
        this.emit("died", { id, death });
        if (this.isHost) { count(this.round, id, death); this.tell(); }
    }

    // ------------------------------------------------------------------ playing

    shot(shot: Shot) { this.game?.broadcast("shot", shot); }
    hit(id: string, hit: Hit) { this.game?.send(id, "hit", hit); }
    threw(thrown: Thrown) { this.game?.broadcast("threw", thrown); }
    took(drop: string) { this.game?.broadcast("took", { drop }); }
    captain(mutiny: Mutiny) { this.game?.broadcast("captain", mutiny); }
    died(death: Death) { this.game?.broadcast("died", death); this.fell(this.me, death); }

    pose(pose: Pose) {
        const { game, channel } = this;
        if (!game || game.closed) return;
        const data = packPose(pose, this.guns), open = new Set(channel?.peers), now = performance.now();
        for (const { id } of game.players)
        {
            if (id === game.me || (open.has(id) && channel!.send(id, data))) continue;
            if (now - (this.slow.get(id) ?? 0) < SLOW_POSE) continue;
            this.slow.set(id, now);
            game.send(id, "pose", { data: [...new Float32Array(data)] });
        }
    }

    private listen() {
        const channel = this.game?.network?.media.channel("pose") ?? null;
        if (!channel || channel === this.channel) return;
        this.channel = channel;
        channel.addEventListener("message", event => { const { peer, data } = (event as CustomEvent<{ peer: string; data: unknown }>).detail; this.posed(peer, data); });
    }

    private posed(id: string, data: unknown) {
        const pose = this.game?.player(id) && readPose(data, this.guns);
        if (pose) this.emit("pose", { id, pose });
    }
}

const nameOf = (profile: unknown) => cleanName((profile as { name?: unknown } | null)?.name);
const isPoint = (value: unknown) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
export const cleanName = (name: unknown) => String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 16) || "Sailor";

/** Why it didn't work, in words for a player. */
export function explain(reason: unknown) {
    const why = reason instanceof GameError ? reason.reason : reason;
    if (why === "not-found") return "No game with that code.";
    if (why === "full") return "That game is full.";
    if (why === "kicked" || why === "locked" || why === "password") return "You can't get into that game.";
    if (why === "host-left" || why === "gone") return "That game is over.";
    if (why === "left") return "";
    return "Couldn't connect. Try again.";
}
