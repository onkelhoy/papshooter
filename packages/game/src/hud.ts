import { CSS } from "./hud-style";

export type HudState = {
    health: number;
    gun: string | null;
    rounds: number;
    magazine: number;
    reloading: boolean;
    /** the guns you carry, by slot */
    slots: { name: string | null; active: boolean }[];
    /** half the gap of the crosshair, px */
    gap: number;
    prompt: string;
    /** of the day */
    hour: number;
    aimed: boolean;
    /** 0..1 */
    hurt: number;
    under: boolean;
    dead: boolean;
};

const HTML = /* html */ `
<div class="under"></div><div class="hurt"></div><div class="dead"></div>
<div class="cross"><i></i><i></i><i></i><i></i></div>
<p class="clock"></p><p class="prompt"></p><p class="said"></p>
<div class="health"><b></b><span><i></i></span></div>
<div class="slots"></div>
<div class="ammo"><b></b><small></small><em></em></div>
<section class="start">
    <h1>Pap Shooter</h1>
    <p>Click to play</p>
    <dl>
        <dt>W A S D</dt><dd>run, hold Shift to walk quietly</dd>
        <dt>Space, Ctrl</dt><dd>jump, crouch</dd>
        <dt>Mouse</dt><dd>left shoots, right aims</dd>
        <dt>1 2 3, Q</dt><dd>guns, the last one</dd>
        <dt>R</dt><dd>reload</dd>
        <dt>F</dt><dd>pick up</dd>
        <dt>G</dt><dd>tap to put the gun down, hold to throw it</dd>
        <dt>T</dt><dd>hold to let the day go by</dd>
        <dt>Overboard?</dt><dd>swim to a yellow ladder. Fast.</dd>
    </dl>
</section>`;

/** The page on top of the canvas. Only touches the DOM when something changed. */
export class Hud {
    private readonly root: ShadowRoot;
    private readonly parts = new Map<string, HTMLElement>();
    private readonly last = new Map<string, string | number | boolean>();

    private quiet = 0;

    constructor(parent: HTMLElement) {
        const host = document.createElement("div");
        this.root = host.attachShadow({ mode: "open" });
        this.root.innerHTML = `<style>${CSS}</style>${HTML}`;
        parent.append(host);
    }

    private part(selector: string) {
        let part = this.parts.get(selector);
        if (!part) this.parts.set(selector, part = this.root.querySelector<HTMLElement>(selector)!);
        return part;
    }

    private set(key: string, value: string | number | boolean, apply: () => void) {
        if (this.last.get(key) === value) return;
        this.last.set(key, value);
        apply();
    }

    /** A line of someone talking to you, for a few seconds. */
    say(text: string) {
        const part = this.part(".said");
        part.textContent = text;
        part.classList.add("on");
        clearTimeout(this.quiet);
        this.quiet = window.setTimeout(() => part.classList.remove("on"), 5200);
    }

    playing(on: boolean) { this.set("playing", on, () => { this.part(".start").hidden = on; }); }

    show(state: HudState) {
        const { health, gun, rounds, magazine, reloading, slots, prompt, aimed, under, dead } = state;
        const gap = Math.round(state.gap), hurt = Math.round(state.hurt * 50) / 50;
        this.set("health", Math.ceil(health), () => {
            this.part(".health b").textContent = String(Math.ceil(health));
            this.part(".health i").style.width = `${health}%`;
            this.part(".health").classList.toggle("low", health < 35);
        });
        this.set("ammo", `${gun} ${rounds} ${reloading}`, () => {
            this.part(".ammo").hidden = !gun;
            this.part(".ammo b").textContent = reloading ? "··" : String(rounds);
            this.part(".ammo small").textContent = `/ ${magazine}`;
            this.part(".ammo em").textContent = gun ?? "";
            this.part(".ammo").classList.toggle("low", rounds <= magazine * .2 && !reloading);
        });
        this.set("slots", JSON.stringify(slots), () => {
            this.part(".slots").replaceChildren(...slots.map(({ name, active }, i) => {
                const slot = document.createElement("span");
                slot.textContent = `${i + 1} ${name ?? ""}`;
                slot.className = active ? "active" : name ? "" : "empty";
                return slot;
            }));
        });
        this.set("cross", `${gap} ${aimed || !gun || dead}`, () => {
            this.part(".cross").style.setProperty("--gap", `${gap}px`);
            this.part(".cross").hidden = aimed || !gun || dead;
        });
        const clock = `${String(Math.floor(state.hour)).padStart(2, "0")}:${String(Math.floor(state.hour % 1 * 6) * 10).padStart(2, "0")}`;
        this.set("clock", clock, () => { this.part(".clock").textContent = clock; });
        this.set("prompt", prompt, () => { this.part(".prompt").textContent = prompt; });
        this.set("hurt", hurt, () => { this.part(".hurt").style.opacity = String(hurt); });
        this.set("under", under, () => { this.part(".under").hidden = !under; });
        this.set("dead", dead, () => { this.part(".dead").classList.toggle("on", dead); });
    }
}
