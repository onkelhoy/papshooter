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

export type Scores = { left: number; over: boolean; limit: number; list: { name: string; kills: number; deaths: number; me: boolean; team: 0 | 1 | null }[]; teams: [number, number] | null };

const HTML = /* html */ `
<div class="under"></div><div class="hurt"></div><div class="dead"></div>
<div class="cross"><i></i><i></i><i></i><i></i></div>
<p class="clock"></p><p class="prompt"></p><p class="said"></p>
<div class="health"><b></b><span><i></i></span></div>
<div class="slots"></div>
<div class="ammo"><b></b><small></small><em></em></div>
<p class="who"></p><div class="feed" aria-live="polite"></div><div class="tally" hidden><b></b><span></span><b></b></div>
<table class="board" hidden></table>`;

/** The page on top of the canvas. Only touches the DOM when something changed. */
export class Hud {
    private readonly root: ShadowRoot;
    private readonly parts = new Map<string, HTMLElement>();
    private readonly last = new Map<string, string | number | boolean>();

    private quiet = 0;
    private scores: Scores | null = null;
    private asked = false;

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

    /** Nothing on the screen while the menu is there. */
    playing(on: boolean) { this.set("playing", on, () => { (this.root.host as HTMLElement).hidden = !on; }); }

    /** Who you're looking at. */
    who(name: string) { this.set("who", name, () => { this.part(".who").textContent = name; }); }

    /** You hit someone. */
    mark() {
        const cross = this.part(".cross");
        cross.classList.remove("hit");
        void cross.offsetWidth;
        cross.classList.add("hit");
    }

    killed({ killer, victim, gun, head, mine, fell }: { killer: string | null; victim: string; gun: string | null; head: boolean; mine: boolean; fell?: boolean }) {
        const line = document.createElement("p"), feed = this.part(".feed");
        line.textContent = killer ? `${killer}  ${gun ?? "gun"}${head ? ", head" : ""}  ${victim}` : `${victim} ${fell ? "fell" : "went to the sharks"}`;
        line.classList.toggle("mine", mine);
        feed.append(line);
        while (feed.children.length > 5) feed.firstChild!.remove();
        setTimeout(() => line.remove(), 7000);
    }

    /** The round, null when you're alone. */
    score(score: Scores | null) {
        this.scores = score;
        this.part(".tally").hidden = !score;
        if (score)
        {
            const { teams, list, left } = score, me = list.find(({ me }) => me), best = list.find(({ me }) => !me);
            const [first, clock, second] = this.part(".tally").children, seconds = Math.ceil(left);
            first.textContent = String(teams ? teams[0] : me?.kills ?? 0);
            second.textContent = String(teams ? teams[1] : best?.kills ?? 0);
            clock.textContent = score.over ? `next in ${seconds}` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
            this.part(".tally").classList.toggle("teams", !!teams);
        }
        this.table();
    }

    board(on: boolean) { this.asked = on; this.table(); }

    private table() {
        const { scores, asked } = this, board = this.part(".board");
        board.hidden = !scores || !(asked || scores.over);
        if (board.hidden || !scores) return;
        const row = (cells: (string | number)[], kind: string, head = false) => { const tr = document.createElement("tr"); tr.className = kind; tr.append(...cells.map(text => { const cell = document.createElement(head ? "th" : "td"); cell.textContent = String(text); return cell; })); return tr; };
        const { teams, list, limit, over } = scores, won = teams ? teams[0] === teams[1] ? "Draw" : teams[0] > teams[1] ? "Red wins" : "Blue wins" : `${list[0]?.name ?? "Nobody"} wins`;
        const caption = document.createElement("caption");
        caption.textContent = over ? won : `First to ${limit}`;
        board.replaceChildren(caption, row(["", "Kills", "Deaths"], "", true), ...[...list].sort((a, b) => (a.team ?? 0) - (b.team ?? 0)).map(({ name, kills, deaths, me, team }) => row([name, kills, deaths], `${me ? "me" : ""} ${team === null ? "" : team ? "blue" : "red"}`)));
    }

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
