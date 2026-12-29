import type { GameEngine } from "@papit/game-engine";

/** radians per pixel, at speed 1 */
const MOUSE = .001, THUMB = .0052;

/** What you ask for: keys and a locked mouse, or the thumbs of `Touch`. */
export class Controls {
    yaw = 0;
    pitch = 0;
    /** times the normal speed of looking round */
    speed = 1;
    /** plays by touch, there's no mouse to lock */
    readonly touch = matchMedia("(pointer: coarse)").matches;
    /** mouse buttons held: 0 fire, 2 aim */
    readonly buttons = [false, false, false];
    /** mouse pixels since the last frame, for the gun's sway */
    readonly moved = [0, 0];
    /** the joystick, right and forward -1..1 */
    readonly stick = [0, 0];
    /** a gun with a sight is up, looking goes slower */
    aiming = false;
    onkey?: (code: string, down: boolean) => void;
    onwheel?: (direction: number) => void;
    /** you let go of the mouse, or the page went to the background */
    onstop?: () => void;

    private on = false;
    private readonly canvas: HTMLCanvasElement;
    private readonly held = new Set<string>();
    private rolled = 0;
    private rolling = 0;

    constructor(engine: GameEngine) {
        this.canvas = engine.canvas;
        this.canvas.addEventListener("contextmenu", event => event.preventDefault());
        document.addEventListener("mousemove", event => { if (this.playing && !this.touch) this.look(event.movementX, event.movementY); });
        document.addEventListener("mousedown", event => { if (this.playing && !this.touch) this.buttons[event.button] = true; });
        document.addEventListener("mouseup", event => { if (!this.touch) this.buttons[event.button] = false; });
        document.addEventListener("wheel", event => this.wheel(event), { passive: true });
        // physical keys, so WASD sits in the same place on every layout
        document.addEventListener("keydown", event => {
            if (!this.playing) return;
            if (["Space", "Tab", "ControlLeft"].includes(event.code)) event.preventDefault();
            if (!event.repeat) this.press(event.code, true);
        });
        document.addEventListener("keyup", event => this.press(event.code, false));
        window.addEventListener("blur", () => this.release());
        document.addEventListener("visibilitychange", () => { if (document.hidden && this.touch) this.stop(); });
        document.addEventListener("pointerlockchange", () => {
            const locked = document.pointerLockElement !== null;
            if (locked === this.on || this.touch) return;
            this.on = locked;
            this.release();
            if (!locked) this.onstop?.();
        });
    }

    get playing() { return this.on; }

    /** From a click: browsers only lock the mouse then. */
    start() {
        if (this.touch) { this.on = true; return; }
        // refused right after Escape: the menu stays, you click again
        void (this.canvas.requestPointerLock() as Promise<void> | undefined)?.catch?.(() => undefined);
    }

    stop() {
        if (!this.on) return;
        if (!this.touch) return document.exitPointerLock();
        this.on = false;
        this.release();
        this.onstop?.();
    }

    /** A key, or a button on the screen that stands for one. */
    press(code: string, down: boolean) {
        if (down) this.held.add(code);
        else if (!this.held.delete(code)) return;
        this.onkey?.(code, down);
    }

    down(...codes: string[]) { return codes.some(code => this.held.has(code)); }

    /** Right and forward, -1..1. */
    get move(): [number, number] {
        const key = (minus: string, plus: string) => Number(this.held.has(plus)) - Number(this.held.has(minus));
        return [this.stick[0] + key("KeyA", "KeyD"), this.stick[1] + key("KeyS", "KeyW")];
    }

    look(x: number, y: number) {
        const turn = (this.touch ? THUMB : MOUSE) * this.speed * (this.aiming ? .7 : 1);
        this.yaw -= x * turn;
        this.pitch = Math.max(-1.54, Math.min(1.54, this.pitch - y * turn));
        this.moved[0] += x; this.moved[1] += y;
    }

    /** One gun per flick: a trackpad sends dozens of these, and keeps rolling after you let go. */
    private wheel({ deltaY, deltaMode, timeStamp }: WheelEvent) {
        if (!this.playing) return;
        if (timeStamp - this.rolled > 180) this.rolling = 0;
        const fresh = this.rolling === 0;
        this.rolled = timeStamp;
        this.rolling += Math.abs(deltaMode ? deltaY * 30 : deltaY);
        if (fresh || this.rolling > 900) { this.rolling = 1; this.onwheel?.(Math.sign(deltaY)); }
    }

    private release() {
        for (const code of [...this.held]) this.press(code, false);
        this.buttons.fill(false);
        this.stick.fill(0);
    }
}
