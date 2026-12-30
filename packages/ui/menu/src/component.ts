import { bind, CustomElement, html, property } from "@papit/web-component";
import "@papit/button";
import "@papit/input";

import { encodeQr } from "./qr";
import { loadSettings, saveSettings, type Graphics, type Settings, type Size } from "./settings";
import sheet from "./style.css" with { type: "css" };

/** The game you're in with others, as the menu shows it. */
export type RoomView = {
    code: string;
    link: string;
    teams: boolean;
    size: Size;
    /** may pick the kind of game */
    host: boolean;
    players: { id: string; name: string; team: 0 | 1; me: boolean }[];
};
export type Screen = "main" | "solo" | "room" | "settings";

const QUIET_ZONE = 4;
const SHIPS: Record<Size, [label: string, about: string]> = { s: ["Small", "107 m, on deck only. Best for two to four."], m: ["Medium", "121 m, a shorter hold and engine room."], l: ["Large", "150 m, the whole ship."] };
const KEYS = [["W A S D", "run, hold Shift to walk quietly"], ["Space, Ctrl", "jump, crouch"], ["Mouse", "left shoots, right aims"], ["1 2 3, Q", "guns, the last one"], ["R, F", "reload, pick up"], ["G", "tap to put the gun down, hold to throw it"], ["Tab", "the score"], ["Overboard?", "swim to a yellow ladder. Fast."]];
const TOUCH = [["Left thumb", "move, a small push walks quietly"], ["Drag anywhere", "look round, on the trigger too"], ["Overboard?", "swim to a yellow ladder. Fast."]];

/**
 * Every menu of the game, over the view of the ship.
 *
 * @element ws-menu
 * @fires go - on board, or back to where you were
 * @fires solo - alone, to look round
 * @fires create @fires leave @fires arrange - move the touch buttons
 * @fires join - `CustomEvent<string>` the code
 * @fires mode - `CustomEvent<"free" | "teams">` @fires team - `CustomEvent<0 | 1>`
 * @fires size - `CustomEvent<"s" | "m" | "l">` how long the ship is
 * @fires settings - `CustomEvent<Settings>`
 */
export class Menu extends CustomElement {
    static sheet = sheet;

    @property({ type: String, rerender: true }) screen: Screen = "main";
    @property({ type: Object, attribute: false, rerender: true }) room: RoomView | null = null;
    /** What it's busy with, buttons wait meanwhile. */
    @property({ type: String, attribute: false, rerender: true }) status: string = "";
    @property({ type: String, attribute: false, rerender: true }) error: string = "";
    /** You were on board already. */
    @property({ type: Boolean, attribute: false, rerender: true }) aboard: boolean = false;
    @property({ type: Boolean, reflect: true, rerender: true }) touch: boolean = false;

    settings: Settings = loadSettings();
    private previous: Screen = "main";
    private code = "";
    private copied = false;
    private drawn = "";

    private say(type: string, detail?: unknown) { this.dispatchEvent(new CustomEvent(type, { detail })); }

    private change(part: Partial<Settings>) {
        this.settings = { ...this.settings, ...part };
        saveSettings(this.settings);
        this.say("settings", this.settings);
        this.requestUpdate();
    }

    @bind private handleGo() { this.say("go"); }
    @bind private handleSolo() { this.say("solo"); }
    @bind private handleCreate() { this.say("create"); }
    @bind private handleLeave() { this.say("leave"); }
    @bind private handleArrange() { this.say("arrange"); }
    @bind private handleFree() { this.say("mode", "free"); }
    @bind private handleTeams() { this.say("mode", "teams"); }
    @bind private handleSize(event: Event) {
        const size = (event.currentTarget as HTMLElement).dataset.value as Size;
        this.change({ size });
        this.say("size", size);
    }
    @bind private handleRed() { this.say("team", 0); }
    @bind private handleBlue() { this.say("team", 1); }
    @bind private handleSettings() { this.previous = this.screen; this.screen = "settings"; }
    @bind private handleBack() { this.screen = this.previous; }
    @bind private handleName(event: Event) { this.settings.name = valueOf(event).slice(0, 16); }
    @bind private handleNamed() { this.change({}); }
    @bind private handleCode(event: Event) { this.code = valueOf(event); }
    @bind private handleJoin(event: Event) { event.preventDefault(); this.say("join", this.code); }
    @bind private handleMouse(event: Event) { this.change({ mouse: Number(valueOf(event)) }); }
    @bind private handleVolume(event: Event) { this.change({ volume: Number(valueOf(event)) }); }
    @bind private handleGraphics(event: Event) { this.change({ graphics: (event.currentTarget as HTMLElement).dataset.value as Graphics }); }

    /** The share sheet on a phone, else the link is copied. */
    @bind
    private async handleShare() {
        const url = this.room?.link;
        if (!url) return;
        if (this.touch && navigator.share) return void navigator.share({ url }).catch(() => undefined);
        try { await navigator.clipboard.writeText(url); }
        catch { return void window.prompt("Copy the link", url); }
        this.copied = true;
        this.requestUpdate();
        setTimeout(() => { this.copied = false; this.requestUpdate(); }, 2000);
    }

    update() {
        super.update();
        const holder = this.shadowRoot?.querySelector<HTMLElement>(".qr"), link = this.room?.link ?? "";
        // a new holder is empty again
        if (holder && link && (this.drawn !== link || !holder.firstChild)) { this.drawn = link; holder.replaceChildren(qr(link)); }
        return undefined;
    }

    private get keys() {
        return html`<dl>${(this.touch ? TOUCH : KEYS).map(([key, what]) => html`<div><dt>${key}</dt><dd>${what}</dd></div>`)}</dl>`;
    }

    private get main() {
        return html`
            <h1>Pap Shooter</h1>
            <p class="lead">One cargo ship, ten sailors, cold water.</p>
            <label>Your name <pap-input aria-label="Your name" maxlength="16" autocomplete="nickname" value="${this.settings.name}" @input="${this.handleName}" @change="${this.handleNamed}"></pap-input></label>
            <pap-button size="large" @click="${this.handleCreate}">Create a game</pap-button>
            <form @submit="${this.handleJoin}">
                <pap-input aria-label="Code of a game" placeholder="Code" maxlength="6" autocomplete="off" autocapitalize="characters" @input="${this.handleCode}"></pap-input>
                <pap-button variant="outline" @click="${this.handleJoin}">Join</pap-button>
            </form>
            <div class="row">
                <pap-button variant="outline" @click="${this.handleSolo}">Look round alone</pap-button>
                <pap-button variant="clear" @click="${this.handleSettings}">Settings</pap-button>
            </div>
        `;
    }

    private ship(size: Size) {
        const option = (value: Size) => html`<button type="button" data-value="${value}" aria-pressed="${String(size === value)}" @click="${this.handleSize}">${SHIPS[value][0]}</button>`;
        return html`<div class="ship"><div class="choice" role="group" aria-label="Size of the ship">${option("s")}${option("m")}${option("l")}</div><p>${SHIPS[size][1]}</p></div>`;
    }

    private get solo() {
        return html`
            <h1>Pap Shooter</h1>
            ${this.ship(this.settings.size)}
            <pap-button size="large" @click="${this.handleGo}">${this.aboard ? "Carry on" : "Go on board"}</pap-button>
            <div class="row">
                <pap-button variant="outline" @click="${this.handleSettings}">Settings</pap-button>
                <pap-button variant="clear" @click="${this.handleLeave}">Leave</pap-button>
            </div>
            ${this.keys}
        `;
    }

    private crew(team: 0 | 1 | null) {
        return html`<ul>${this.room!.players.filter(player => team === null || player.team === team).map(({ name, me }) => html`<li class="${me ? "me" : ""}">${name}</li>`)}</ul>`;
    }

    private get lobby() {
        const room = this.room;
        if (!room) return html`<h1>Pap Shooter</h1><p class="lead" role="status">${this.status || "Connecting…"}</p><pap-button variant="outline" @click="${this.handleLeave}">Cancel</pap-button>`;
        const mine = room.players.find(({ me }) => me)?.team;
        return html`
            <div class="invite">
                <div class="qr" role="img" aria-label="QR code of the link to this game"></div>
                <div>
                    <p class="code">${room.code}</p>
                    <pap-button size="small" variant="outline" @click="${this.handleShare}">${this.copied ? "Copied" : this.touch ? "Share" : "Copy link"}</pap-button>
                </div>
            </div>
            ${room.host ? html`
                <div class="choice" role="group" aria-label="Kind of game">
                    <button type="button" aria-pressed="${String(!room.teams)}" @click="${this.handleFree}">Free for all</button>
                    <button type="button" aria-pressed="${String(room.teams)}" @click="${this.handleTeams}">Teams</button>
                </div>
                ${this.ship(room.size)}` : html`<p>${room.teams ? "Red against blue, 40 kills" : "Free for all, 20 kills"}. ${SHIPS[room.size][0]} ship.</p>`}
            ${room.teams ? html`
                <div class="teams">
                    <section class="red"><h2>Red</h2>${this.crew(0)}${mine === 1 ? html`<pap-button size="small" variant="outline" @click="${this.handleRed}">Join red</pap-button>` : ""}</section>
                    <section class="blue"><h2>Blue</h2>${this.crew(1)}${mine === 0 ? html`<pap-button size="small" variant="outline" @click="${this.handleBlue}">Join blue</pap-button>` : ""}</section>
                </div>` : this.crew(null)}
            <pap-button size="large" @click="${this.handleGo}">${this.aboard ? "Carry on" : "Go on board"}</pap-button>
            <div class="row">
                <pap-button variant="outline" @click="${this.handleSettings}">Settings</pap-button>
                <pap-button variant="clear" @click="${this.handleLeave}">Leave</pap-button>
            </div>
            ${this.keys}
        `;
    }

    private get options() {
        const { mouse, volume, graphics } = this.settings;
        const quality = (value: Graphics, label: string) => html`<button type="button" data-value="${value}" aria-pressed="${String(graphics === value)}" @click="${this.handleGraphics}">${label}</button>`;
        return html`
            <h1>Settings</h1>
            <label class="slide">${this.touch ? "Look speed" : "Mouse speed"} <output>${mouse.toFixed(2)}</output><input type="range" min=".2" max="3" step=".05" value="${String(mouse)}" @input="${this.handleMouse}"></label>
            <label class="slide">Sound <output>${Math.round(volume * 100)}%</output><input type="range" min="0" max="1" step=".05" value="${String(volume)}" @input="${this.handleVolume}"></label>
            <p class="label">Graphics</p>
            <div class="choice" role="group" aria-label="Graphics">${quality("low", "Fast")}${quality("medium", "Medium")}${quality("high", "Sharp")}</div>
            ${this.touch ? html`<pap-button variant="outline" @click="${this.handleArrange}">Move the buttons</pap-button>` : ""}
            <pap-button size="large" @click="${this.handleBack}">Done</pap-button>
        `;
    }

    render() {
        const page = this.screen === "settings" ? this.options : this.screen === "room" ? this.lobby : this.screen === "solo" ? this.solo : this.main;
        return html`<main>${page}${this.error ? html`<p class="error" role="alert">${this.error}</p>` : ""}</main>`;
    }
}

const valueOf = (event: Event) => String((event.currentTarget as HTMLInputElement).value ?? "");

/** One path, not a square per dot. */
function qr(link: string) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), code = encodeQr(link);
    if (!code) return svg;
    const side = code.size + QUIET_ZONE * 2, path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", `0 0 ${side} ${side}`);
    svg.setAttribute("shape-rendering", "crispEdges");
    path.setAttribute("d", code.modules.map((dark, i) => dark ? `M${i % code.size + QUIET_ZONE} ${Math.floor(i / code.size) + QUIET_ZONE}h1v1h-1z` : "").join(""));
    svg.append(path);
    return svg;
}

declare global {
    interface HTMLElementTagNameMap { "ws-menu": Menu }
}
