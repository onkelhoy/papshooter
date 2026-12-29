import { Camera, GameEngine, GameObject, supported } from "@papit/game-engine";
import { Solids } from "@web-shooter/mover";
import { Instance, Stage } from "@web-shooter/renderer";
import { buildShip } from "@web-shooter/ship";

import { loadAssets } from "./assets";
import { Captain } from "./captain";
import { Controls } from "./controls";
import { Drops } from "./drops";
import { Effects } from "./effects";
import { Hud } from "./hud";
import { Player, type World } from "./player";
import { Sharpness } from "./sharpness";
import { Sound } from "./sound";
import { Wildlife } from "./wildlife";

/** One round on the ship: puts the parts together and runs them in order. */
export class Match extends GameObject {
    readonly player: Player;
    readonly wildlife: Wildlife;
    private readonly captain: Captain;
    private horn = 40;
    private readonly sharpness: Sharpness;

    constructor(readonly parts: World, canvas: HTMLElement) {
        super();
        this.sharpness = new Sharpness(canvas);
        const { stage, assets, effects, sound, drops, ship, hud } = parts;
        this.player = new Player(parts);
        this.wildlife = this.player.wildlife = new Wildlife(stage, assets, effects, sound, shark => this.player.bitten(shark));
        this.captain = new Captain(stage, assets.captain, ship.captain, text => hud.say(text));
        for (const { model, at, yaw } of ship.props)
        {
            const prop = new Instance(assets.props[model]);
            prop.matrix.translate(at[0], at[1], at[2]).rotateY(yaw);
            stage.things.push(prop);
        }
        for (const { gun, at } of ship.guns) drops.add(this.player.make(gun), assets.guns[gun], at, [0, 0, 0], 1, [0, 0, 1], at);
        sound.at("engine", [0, 3.4, 26], { volume: .45, near: 5 }, true);
    }

    override update(dt: number) {
        const { effects, drops, hud, controls, sound, camera } = this.parts, { player, wildlife } = this;
        this.sharpness.update();
        hud.playing(controls.locked);
        wildlife.sharks.update(dt, player.prey);
        player.update(dt);
        wildlife.update(dt);
        drops.update(dt, id => player.make(id));
        effects.update(dt, camera.position);

        this.captain.update(dt, camera.position);
        // another ship, somewhere in the mist
        if ((this.horn -= dt) < 0)
        {
            this.horn = 90 + Math.random() * 80;
            sound.at("horn", [160, 10, -190], { volume: .4, near: 90 });
        }
    }
}

/** Starts the game on a canvas. */
export async function start(query = "canvas"): Promise<Match> {
    if (!await supported()) throw new Error("This browser has no WebGPU. Try a recent Chrome, Edge or Safari.");

    const engine = new GameEngine({ name: "main", query, type: "webgpu", contextSetting: { samples: 4, alpha: "opaque" } });
    const layer = engine.layers.main, ship = buildShip(), stage = new Stage(layer, ship), sound = new Sound();
    const assets = await loadAssets();
    await sound.load(Object.keys(assets.guns));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) stage.swaying = 0;

    const solids = new Solids(ship.solids), effects = new Effects(stage, ship, sound), camera = layer.camera = new Camera({ fov: 1.25, near: .03, far: 900 });
    const match = new Match({
        ship, solids, stage, assets, effects, sound, camera,
        drops: new Drops(solids, stage, effects, sound), hud: new Hud(document.body), controls: new Controls(engine),
    }, layer.element);
    // everything is in the scene now
    await stage.prepare();
    // moves first, then it's drawn
    engine.add(match);
    engine.add(stage);
    engine.start();
    return match;
}
