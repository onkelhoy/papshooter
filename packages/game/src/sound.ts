import { AudioMixer, type Voice } from "@papit/audio";
import type { Cue } from "@web-shooter/weapons";

import { makeSounds } from "./synth";

type Point = ArrayLike<number>;
type Heard = { volume?: number; rate?: number; /** metres it carries at full volume */ near?: number };

const GUN_SOUNDS = ["shot-open", "shot-walls", "shot-indoor", "dry", "mag-in", "mag-out", "slide", "bolt-open", "bolt-close", "round-in"] as const;
const LOOPS = { wind: "/audio/weather/wind-light.m4a" };

/** All sound of the game over `@papit/audio`: one shots in 3D, and beds that follow where you are. */
export class Sound {
    readonly mixer = new AudioMixer({ buses: ["ambience", "sfx"] });
    private readonly beds = new Map<string, Voice>();

    async load(guns: string[]) {
        const { mixer } = this;
        for (const [id, buffer] of Object.entries(makeSounds(mixer.context))) mixer.add(id, buffer);

        const files = Object.entries(LOOPS).map(([id, url]) => [id, url]);
        for (let i = 1; i <= 6; i++) files.push([`step-${i}`, `/audio/steps/step-${i}.m4a`], [`wetstep-${i}`, `/audio/steps/wetstep-${i}.m4a`]);
        for (const [id, count] of [["plate", 4], ["clink", 3], ["wood", 3]] as const) for (let i = 1; i <= count; i++) files.push([`${id}-${i}`, `/audio/impacts/${id}-${i}.m4a`]);
        files.push(["body", "/audio/impacts/body.m4a"]);
        for (const gun of guns) for (const sound of GUN_SOUNDS) for (const n of [1, 2]) files.push([`${gun}/${sound}-${n}`, `/audio/guns/${gun}/${sound}-${n}.wav`]);
        // a missing sound is a quiet gun, not a broken game
        const loaded = await Promise.allSettled(files.map(([id, url]) => mixer.load(id, url)));
        loaded.forEach((result, i) => { if (result.status === "rejected") console.warn(`sound ${files[i][0]} is missing`, result.reason); });

        for (const bed of [...Object.keys(LOOPS), "under", "swell", "engine-deep"]) this.bed(bed, "ambience");
    }

    /** 0..1 */
    set volume(value: number) { this.mixer.master.volume = value; }

    private bed(id: string, bus: string) {
        if (this.mixer.has(id)) this.beds.set(id, this.mixer.play(id, { bus, loop: true, volume: 0 }));
    }

    /** Fades a bed to `volume`, nothing happens when it's on its way there. */
    level(id: string, volume: number, seconds = .5) {
        const voice = this.beds.get(id);
        if (voice && Math.abs(voice.target - volume) > .015) voice.fadeTo(volume, { seconds, curve: "linear" });
    }

    /** The machine itself, down in the engine room. */
    start(id: string, at: Point, near: number) { this.machine = this.at(id, at, { volume: .3, near, rate: 1 }, true); }
    engine(volume: number) { if (this.machine && Math.abs(this.machine.target - volume) > .015) this.machine.fadeTo(volume, { seconds: .8, curve: "linear" }); }
    private machine: Voice | null = null;

    /** In your own ears. */
    play(id: string, { volume = 1, rate = 1 }: Heard = {}, bus = "sfx") {
        if (this.mixer.has(id)) this.mixer.play(id, { bus, volume, rate: rate * (.96 + Math.random() * .08) });
    }

    /** Somewhere in the world. */
    at(id: string, at: Point, { volume = 1, rate = 1, near = 3 }: Heard = {}, loop = false): Voice | null {
        if (!this.mixer.has(id)) return null;
        return this.mixer.play(id, { volume, loop, rate: rate * (.95 + Math.random() * .1), spatial: { position: point(at), refDistance: near, rolloff: 1.2, panningModel: "HRTF" } });
    }

    /** A bullet or something heavy against the ship: recorded hits, a dull body under a short bright edge. */
    impact(surface: string, at: Point, loud = 1) {
        const pick = (id: string, count: number) => `${id}-${1 + Math.floor(Math.random() * count)}`;
        if (surface === "wood") { this.at(pick("wood", 3), at, { volume: .5 * loud, near: 4 }); return; }
        const thin = surface === "rail" || surface === "pipe";
        this.at(pick("plate", 4), at, { volume: (thin ? .16 : .34) * loud, near: 4, rate: thin ? 1.5 : .85 + Math.random() * .3 });
        if (thin) this.at(pick("clink", 3), at, { volume: .1 * loud, near: 3, rate: 1.1 });
        else this.at("body", at, { volume: .3 * loud, near: 4, rate: .8 });
    }

    gun(gun: string, cue: Cue, scene: "open" | "walls" | "indoor") {
        if (cue === "eject") return;
        this.play(`${gun}/${cue === "shot" ? `shot-${scene}` : cue}-${1 + Math.floor(Math.random() * 2)}`, { volume: cue === "shot" ? .75 : .5 });
    }

    step(wet: boolean, hollow: boolean, loud: number) {
        this.play(`${wet ? "wetstep" : "step"}-${1 + Math.floor(Math.random() * 6)}`, { volume: .5 * loud, rate: .92 });
        if (hollow) this.play("body", { volume: .07 * loud, rate: 1.5 });
    }

    listen(position: Point, yaw: number, pitch: number) {
        const flat = Math.cos(pitch);
        this.mixer.setListener(point(position), { x: -Math.sin(yaw) * flat, y: Math.sin(pitch), z: -Math.cos(yaw) * flat }, { x: 0, y: 1, z: 0 });
    }
}

const point = (at: Point) => ({ x: at[0], y: at[1], z: at[2] });
