import { Camera, GameEngine, GameObject, supported } from "@papit/game-engine";
import { loadSettings, Menu, saveSettings, type RoomView, type Settings } from "@web-shooter/menu";
import { Solids, type Point3 } from "@web-shooter/mover";
import { cleanName, explain, invited, Room, type Mode, type Size } from "@web-shooter/net";
import { Instance, Stage } from "@web-shooter/renderer";
import { buildShip } from "@web-shooter/ship";
import { DAMAGE, GUNS } from "@web-shooter/weapons";

import { loadAssets } from "./assets";
import { Buoy } from "./buoy";
import { Captain } from "./captain";
import { Controls } from "./controls";
import { Drops } from "./drops";
import { Effects } from "./effects";
import { Hud } from "./hud";
import { HullSounds } from "./hull-sounds";
import { HEAD, LEGS, Online } from "./online";
import { Player, type Target, type World } from "./player";
import { Sharpness } from "./sharpness";
import { Sound } from "./sound";
import { Touch } from "./touch";
import { Wildlife } from "./wildlife";

/** The ship and everyone on it: puts the parts together and runs them in order. */
export class Match extends GameObject {
    readonly player: Player;
    readonly wildlife: Wildlife;
    readonly touch: Touch | null;
    readonly sharpness: Sharpness;
    online: Online | null = null;
    /** you're on the ship, else the menu flies round it */
    aboard = false;
    private readonly captain: Captain;
    private readonly buoy: Buoy;
    private readonly hull: HullSounds;
    private readonly props: Instance[] = [];
    private horn = 40;
    private flown = 0;

    constructor(readonly parts: World, readonly menu: Menu, canvas: HTMLElement) {
        super();
        this.sharpness = new Sharpness(canvas);
        const { stage, assets, effects, sound, drops, ship, hud, controls } = parts;
        this.player = new Player(parts);
        this.wildlife = this.player.wildlife = new Wildlife(stage, assets, effects, sound, shark => this.player.bitten(shark));
        this.captain = new Captain(stage, assets.captain, ship.captain, text => { if (this.aboard) hud.say(text); });
        this.player.crew = (from, direction, reach) => this.mutiny(from, direction, reach);
        this.buoy = new Buoy(stage, sound);
        this.hull = new HullSounds(sound);
        this.furnish();
        sound.start("engine", [0, 3.4, 20], 6);

        this.touch = controls.touch ? new Touch(controls) : null;
        menu.touch = controls.touch;
        this.listen();
        this.use(menu.settings);
        const code = invited();
        if (code) void this.enter(room => room.join(code));
    }

    // ------------------------------------------------------------------ the ship

    /** What stands and lies around on it. */
    private furnish() {
        const { player, props, parts: { stage, assets, drops, ship } } = this;
        for (const prop of props.splice(0)) stage.things.splice(stage.things.indexOf(prop), 1);
        for (const { model, at, yaw } of ship.props)
        {
            const prop = new Instance(assets.props[model]);
            prop.matrix.translate(at[0], at[1], at[2]).rotateY(yaw);
            stage.things.push(prop);
            props.push(prop);
        }
        drops.clear();
        for (const { gun, at } of ship.guns) drops.add(player.make(gun), assets.guns[gun], at, [0, 0, 0], 1, [0, 0, 1], at);
        this.wildlife.round(ship);
    }

    /** Onto a longer or shorter ship. Everyone holds on to the same `ship` and `solids`, so those change inside. */
    private sail(size: Size) {
        const { player, parts: { ship, solids, stage } } = this;
        if (ship.size === size) return;
        Object.assign(ship, buildShip(size));
        solids.fill(ship.solids);
        stage.board(ship);
        player.mover.setting.ladders = ship.ladders;
        this.furnish();
        if (this.aboard) player.spawn();
    }

    /** The captain in a shot's way. */
    private mutiny(from: Point3, direction: Point3, reach: number): Target | null {
        const { captain, parts: { effects, hud, sound } } = this, at = captain.cast(from, direction, reach);
        return at && { t: at.t, hit: gun => {
            const alive = captain.alive;
            effects.wound([0, 1, 2].map(k => from[k] + direction[k] * at.t), direction);
            hud.mark();
            sound.play("body", { volume: .3, rate: 1.9 });
            captain.shot(DAMAGE[gun] * (at.head ? HEAD : at.legs ? LEGS : 1), gun, at.head);
            if (alive && !captain.alive) hud.say("You shot the captain. Who's steering now?");
        } };
    }

    // ------------------------------------------------------------------ the menu

    private listen() {
        const { menu, touch, parts: { controls } } = this;
        const on = <T>(type: string, handler: (detail: T) => void) => menu.addEventListener(type, event => handler((event as CustomEvent<T>).detail));
        on("go", () => this.go());
        on("solo", () => { menu.screen = "solo"; this.sail(menu.settings.size); this.go(); });
        on("create", () => void this.enter(room => room.create("free", this.parts.stage.hour, menu.settings.size)));
        on<string>("join", code => void this.enter(room => room.join(code)));
        on("leave", () => this.ashore());
        on<Mode>("mode", mode => this.online?.room.setMode(mode));
        on<Size>("size", size => this.online ? this.online.room.setSize(size) : this.sail(size));
        on<0 | 1>("team", team => this.online?.room.setTeam(team));
        on<Settings>("settings", settings => this.use(settings));
        on("arrange", () => { menu.hidden = true; touch?.arrange(() => { menu.hidden = false; }); });
        if (touch) touch.onlayout = layout => { menu.settings.layout = layout; menu.dispatchEvent(new CustomEvent("settings", { detail: menu.settings })); };
        controls.onstop = () => { menu.hidden = false; };
    }

    private use(settings: Settings) {
        const { controls, sound } = this.parts;
        controls.speed = settings.mouse;
        sound.volume = settings.volume;
        this.sharpness.quality = settings.graphics;
        if (this.touch) this.touch.layout = settings.layout;
        saveSettings(settings);
        this.online?.room.rename(cleanName(settings.name));
    }

    /** On board. The menu goes away once the mouse is ours. */
    private go() {
        if (!this.aboard) { this.aboard = this.menu.aboard = true; this.player.spawn(this.online ? undefined : 0); }
        this.parts.controls.start();
    }

    /** Into a game with others, `how` makes or finds it. */
    private async enter(how: (room: Room) => Promise<void>) {
        const { menu, parts } = this;
        this.ashore();
        menu.screen = "room";
        const room = new Room(cleanName(menu.settings.name), Object.keys(GUNS));
        this.pending = room;
        room.on("status", text => { menu.status = text; if (text && this.online) parts.hud.say(text); });
        room.on("round", ({ size }) => { if (this.pending === room) { this.sail(size); menu.room = view(room); } });
        room.on("end", reason => { if (this.pending === room) { this.ashore(); menu.error = explain(reason); } });
        try
        {
            await how(room);
            if (this.pending !== room) return room.leave();
            this.online = new Online(parts, this.player, room, this.captain);
            menu.room = view(room);
        }
        catch (error)
        {
            if (this.pending !== room) return;
            console.warn("couldn't get into the game", error);
            this.ashore();
            menu.error = explain(error);
        }
    }
    private pending: Room | null = null;

    private ashore() {
        const { menu, pending } = this;
        this.pending = null;
        if (this.online) this.online.close();
        else pending?.leave();
        this.online = menu.room = null;
        this.aboard = menu.aboard = false;
        menu.error = menu.status = "";
        menu.screen = "main";
        this.parts.controls.stop();
        menu.hidden = false;
    }

    // ------------------------------------------------------------------ every frame

    override update(dt: number) {
        const { effects, drops, hud, controls, sound, camera } = this.parts, { player, wildlife, touch, menu } = this;
        this.sharpness.update();
        if (controls.playing && !menu.hidden) { menu.hidden = true; menu.error = ""; }
        hud.playing(this.aboard && menu.hidden);
        touch?.update(player.canUse);
        player.soft = !!touch?.walking;

        wildlife.sharks.update(dt, this.aboard ? player.prey : { ...player.prey, reachable: false });
        if (this.aboard) player.update(dt);
        else this.fly(dt);
        this.online?.update(dt, this.aboard);
        wildlife.update(dt);
        drops.update(dt, id => player.make(id));
        effects.update(dt, camera.position);

        this.captain.update(dt, camera.position);
        this.buoy.update(dt, camera.position);
        if (this.aboard) this.hull.update(dt, camera.position);
        // another ship, somewhere in the mist
        if ((this.horn -= dt) < 0)
        {
            this.horn = 90 + Math.random() * 80;
            sound.at("horn", [160, 10, -190], { volume: .4, near: 90 });
        }
    }

    /** Slowly past the bow, behind the menu. */
    private fly(dt: number) {
        const { camera, sound } = this.parts, angle = -.62 + Math.sin((this.flown += dt) * .035) * .3;
        this.player.away();
        camera.position.set([Math.sin(angle) * 74, 15 + Math.sin(this.flown * .05) * 3, this.parts.ship.bow + 48 - Math.cos(angle) * 82]);
        // a bit to the left of the ship, the menu is there
        camera.rotation.set([-.02, Math.PI - angle + .24, 0]);
        camera.fov = 1;
        sound.listen([camera.position.x, camera.position.y, camera.position.z], Math.PI - angle, 0);
        sound.level("wind", .12, 1);
        sound.level("swell", .1, 1);
        sound.level("engine-deep", 0, 1);
        sound.engine(.15);
    }
}

const view = (room: Room): RoomView => ({
    code: room.code, link: room.link, teams: room.round.mode === "teams", size: room.round.size, host: room.isHost,
    players: room.round.scores.map(({ id, name, team }) => ({ id, name, team, me: id === room.me })),
});

/** Starts the game on a canvas. */
export async function start(query = "canvas"): Promise<Match> {
    if (!await supported()) throw new Error("This browser has no WebGPU. Try a recent Chrome, Edge or Safari.");

    const engine = new GameEngine({ name: "main", query, type: "webgpu", contextSetting: { samples: 4, alpha: "opaque" } });
    const layer = engine.layers.main, ship = buildShip(loadSettings().size), stage = new Stage(layer, ship), sound = new Sound();
    const assets = await loadAssets();
    await sound.load(Object.keys(assets.guns));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) stage.swaying = 0;

    const solids = new Solids(ship.solids), effects = new Effects(stage, ship, sound), camera = layer.camera = new Camera({ fov: 1.25, near: .03, far: 900 });
    const menu = new Menu();
    document.body.append(menu);
    const match = new Match({
        ship, solids, stage, assets, effects, sound, camera,
        drops: new Drops(solids, stage, effects, sound), hud: new Hud(document.body), controls: new Controls(engine),
    }, menu, layer.element);
    // everything is in the scene now
    await stage.prepare();
    // moves first, then it's drawn
    engine.add(match);
    engine.add(stage);
    engine.start();
    return match;
}
