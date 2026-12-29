import "@papit/joystick";
import type { Joystick, Layout } from "@papit/joystick";

import type { Controls } from "./controls";

const ICONS = {
    fire: `<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>`,
    aim: `<circle cx="12" cy="12" r="2.5"/><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>`,
    jump: `<path d="M12 20V5M5 12l7-7 7 7"/>`,
    crouch: `<path d="M12 4v15M5 12l7 7 7-7"/>`,
    reload: `<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5"/>`,
    swap: `<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>`,
    use: `<path d="M12 4v10M7 10l5 5 5-5M4 20h16"/>`,
    throw: `<path d="M4 18C6 9 11 6 19 7M15 3l4 4-4 4"/>`,
    menu: `<path d="M5 7h14M5 12h14M5 17h14"/>`,
};
type Button = keyof typeof ICONS;

/** Percent of the screen. */
const PLACES: Record<Button, [x: number, y: number]> = { fire: [86, 62], aim: [73, 80], jump: [93, 84], crouch: [83, 88], reload: [74, 58], swap: [93, 40], use: [50, 76], throw: [83, 38], menu: [95, 9] };
/** buttons that are a key on a keyboard */
const KEYS: Partial<Record<Button, string>> = { jump: "Space", reload: "KeyR", use: "KeyF", throw: "KeyG" };

const CSS = `
.touch { position: fixed; inset: 0; z-index: 1; height: auto; width: auto; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
    --joystick-size: 7rem; --joystick-base-color: #14212a55; --joystick-color: #eef3f4aa; --joystick-border: 1px solid #eef3f466; --joystick-button-size: 3.4rem; }
.touch[hidden] { display: none; }
.touch pap-joystick-button { color: #eef3f4; opacity: .82; }
.touch pap-joystick-button[hidden] { display: none; }
.touch [name="fire"] { --joystick-button-size: 5.2rem; }
.touch [name="menu"] { --joystick-button-size: 2.8rem; }
.touch [on] { color: #f3b73b; }
.touch svg { width: 46%; height: 46%; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.arranged { position: fixed; z-index: 3; left: 50%; top: 14%; transform: translateX(-50%); display: flex; gap: 8px; padding: 10px 14px; background: #14212ae6; border-radius: 6px; color: #eef3f4; font: 500 1rem "Avenir Next", system-ui, sans-serif; align-items: center; }
.arranged button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 6px; font: inherit; background: #f3b73b; color: #14212a; }
.arranged button + button { background: #eef3f433; color: inherit; }`;

/** Thumbs: the stick under the left one, looking with any other finger, and buttons you can put where you like. */
export class Touch {
    private readonly pad = document.createElement("pap-joystick") as Joystick;
    private readonly buttons = {} as Record<Button, HTMLElement>;
    /** fingers that look round, and where they were */
    private readonly looking = new Map<number, [number, number]>();
    private readonly fresh: Layout;
    onlayout?: (layout: Layout) => void;

    constructor(private readonly controls: Controls) {
        const style = document.createElement("style");
        style.textContent = CSS;
        document.head.append(style);
        const { pad } = this;
        pad.className = "touch";
        pad.hidden = true;
        this.fresh = {};
        for (const [name, icon] of Object.entries(ICONS) as [Button, string][])
        {
            const button = this.buttons[name] = document.createElement("pap-joystick-button"), [x, y] = PLACES[name];
            button.setAttribute("name", name);
            button.setAttribute("aria-label", name);
            button.style.cssText = `--x: ${x}%; --y: ${y}%`;
            button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
            button.addEventListener("press", () => this.press(name, true));
            button.addEventListener("release", () => this.press(name, false));
            pad.append(button);
            this.fresh[name] = { x, y };
        }
        // before the joystick sees it: only the left thumb is for walking
        pad.addEventListener("pointerdown", event => this.touched(event), true);
        window.addEventListener("pointermove", event => this.dragged(event));
        for (const type of ["pointerup", "pointercancel"] as const) window.addEventListener(type, event => this.looking.delete(event.pointerId));
        document.body.append(pad);
        // no zoom, no text selection, no swiping the page away
        for (const type of ["gesturestart", "dblclick"]) document.addEventListener(type, event => { if (!pad.hidden) event.preventDefault(); });
    }

    private get button() { return Object.values(this.buttons); }

    private touched(event: PointerEvent) {
        if (this.pad.editable) return;
        const on = this.button.find(button => event.composedPath().includes(button));
        if (!on && event.clientX < innerWidth * .42) return;
        // the trigger and aiming turn you too, like in arrow-warfare
        if (!on || on === this.buttons.fire || on === this.buttons.aim) this.looking.set(event.pointerId, [event.clientX, event.clientY]);
        if (!on) event.stopPropagation();
    }

    private dragged({ pointerId, clientX, clientY }: PointerEvent) {
        const last = this.looking.get(pointerId);
        if (!last || !this.controls.playing) return;
        this.controls.look(clientX - last[0], clientY - last[1]);
        last[0] = clientX; last[1] = clientY;
    }

    private press(name: Button, down: boolean) {
        const { controls } = this, key = KEYS[name];
        if (!controls.playing) return;
        if (key) controls.press(key, down);
        else if (name === "fire") controls.buttons[0] = down;
        else if (!down) return;
        else if (name === "aim") controls.buttons[2] = !controls.buttons[2];
        else if (name === "crouch") controls.press("KeyC", !controls.down("KeyC"));
        else if (name === "swap") controls.onwheel?.(1);
        else controls.stop();
    }

    /** Every frame: what the stick says, and which buttons make sense now. */
    update(canUse: boolean) {
        const { pad, controls, buttons } = this;
        pad.hidden = !controls.playing && !pad.editable;
        if (pad.hidden) { this.looking.clear(); return; }
        if (pad.editable) return;
        controls.stick[0] = pad.x;
        controls.stick[1] = -pad.y;
        buttons.use.hidden = !canUse;
        buttons.aim.toggleAttribute("on", controls.buttons[2]);
        buttons.crouch.toggleAttribute("on", controls.down("KeyC"));
    }

    /** A soft push walks. */
    get walking() { return this.pad.strength > 0 && this.pad.strength < .55; }

    set layout(layout: Layout) { this.pad.layout = { ...this.fresh, ...layout }; }

    /** Drag the buttons where you want them. */
    arrange(done: () => void) {
        const { pad } = this, bar = document.createElement("div");
        bar.className = "arranged";
        bar.innerHTML = `<span>Drag the buttons</span><button type="button">Done</button><button type="button">Reset</button>`;
        const [ready, reset] = bar.querySelectorAll("button");
        this.buttons.use.hidden = pad.hidden = false;
        pad.editable = true;
        ready.addEventListener("click", () => { pad.editable = false; pad.hidden = true; bar.remove(); this.onlayout?.(pad.layout); done(); });
        reset.addEventListener("click", () => { this.layout = {}; });
        document.body.append(bar);
    }
}
