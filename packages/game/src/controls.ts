import type { GameEngine } from "@papit/game-engine";

/** Keys through the engine's keyboard, the look by pointer lock. */
export class Controls {
    yaw = 0;
    pitch = 0;
    /** radians per mouse pixel */
    sensitivity = .001;
    /** mouse buttons held: 0 fire, 2 aim */
    readonly buttons = [false, false, false];
    /** mouse pixels since the last `rest`, for the gun's sway */
    readonly moved = [0, 0];
    onkey?: (code: string, down: boolean) => void;
    onwheel?: (direction: number) => void;

    private readonly held = new Set<string>();
    private rolled = 0;
    private rolling = 0;

    constructor(engine: GameEngine) {
        const canvas = engine.canvas;
        canvas.addEventListener("click", () => { if (!this.locked) void canvas.requestPointerLock(); });
        canvas.addEventListener("contextmenu", event => event.preventDefault());
        document.addEventListener("mousemove", event => {
            if (!this.locked) return;
            this.look(event.movementX, event.movementY);
        });
        document.addEventListener("mousedown", event => { if (this.locked) this.buttons[event.button] = true; });
        document.addEventListener("mouseup", event => { this.buttons[event.button] = false; });
        document.addEventListener("wheel", event => this.wheel(event), { passive: true });
        // physical keys, so WASD sits in the same place on every layout
        document.addEventListener("keydown", event => {
            if (event.repeat || !this.locked) return;
            this.held.add(event.code);
            this.onkey?.(event.code, true);
            if (event.code === "Space" || event.code === "Tab") event.preventDefault();
        });
        document.addEventListener("keyup", event => {
            if (this.held.delete(event.code)) this.onkey?.(event.code, false);
        });
        window.addEventListener("blur", () => this.release());
        document.addEventListener("pointerlockchange", () => { if (!this.locked) this.release(); });
    }

    get locked() { return document.pointerLockElement !== null; }

    down(...codes: string[]) { return codes.some(code => this.held.has(code)); }
    axis(minus: string, plus: string) { return Number(this.held.has(plus)) - Number(this.held.has(minus)); }

    look(x: number, y: number) {
        this.yaw -= x * this.sensitivity;
        this.pitch = Math.max(-1.54, Math.min(1.54, this.pitch - y * this.sensitivity));
        this.moved[0] += x; this.moved[1] += y;
    }

    /** One gun per flick: a trackpad sends dozens of these, and keeps rolling after you let go. */
    private wheel({ deltaY, deltaMode, timeStamp }: WheelEvent) {
        if (!this.locked) return;
        if (timeStamp - this.rolled > 180) this.rolling = 0;
        const fresh = this.rolling === 0;
        this.rolled = timeStamp;
        this.rolling += Math.abs(deltaMode ? deltaY * 30 : deltaY);
        if (fresh || this.rolling > 900) { this.rolling = 1; this.onwheel?.(Math.sign(deltaY)); }
    }

    private release() {
        this.held.clear();
        this.buttons.fill(false);
    }
}
