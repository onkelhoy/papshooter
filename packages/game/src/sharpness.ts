/** Pixels at most: more than this nobody sees, and it only costs. Phones are small. */
const MOST = { low: 1e6, medium: 2.1e6, high: 4.2e6 }, PHONE = .5;
const LOW = .5, STEP = .86, SMOOTH = 1 / 54;

/**
 * Keeps the game smooth on any screen: draws fewer pixels while frames take too long, and tries more again later.
 * The canvas gets smaller and is stretched back, everything in html stays sharp.
 */
export class Sharpness {
    /** the sharpest it gets on this screen */
    private top = 1;
    private scale = 1;
    private most = MOST.high;
    private time = 0;
    private frames = 0;
    private good = 0;
    /** seconds of smooth running before it tries more, longer each time that failed */
    private patience = 12;
    private last = performance.now();

    constructor(private readonly canvas: HTMLElement) {
        canvas.style.transformOrigin = "0 0";
        addEventListener("resize", () => this.fit());
    }

    set quality(value: keyof typeof MOST) {
        this.most = MOST[value] * (matchMedia("(pointer: coarse)").matches ? PHONE : 1);
        this.scale = this.top;
        this.fit();
    }

    private fit() {
        const pixels = innerWidth * innerHeight * devicePixelRatio ** 2, before = this.top;
        this.top = Math.min(1, Math.sqrt(this.most / pixels));
        this.set(Math.min(this.top, this.scale / before * this.top));
    }

    update() {
        const now = performance.now(), took = (now - this.last) / 1000;
        this.last = now;
        // a pause or another tab says nothing
        if (took > .25) { this.time = this.frames = 0; return; }
        this.time += took;
        if (++this.frames < 45) return;
        const average = this.time / this.frames;
        this.good = average < SMOOTH ? this.good + this.time : 0;
        this.time = this.frames = 0;
        const low = LOW * this.top;
        if (average > SMOOTH && this.scale > low)
        {
            if (this.scale < this.top) this.patience = Math.min(240, this.patience * 1.6);
            this.set(Math.max(low, this.scale * STEP));
        }
        else if (this.good > this.patience && this.scale < this.top) { this.good = 0; this.set(Math.min(this.top, this.scale / STEP)); }
    }

    private set(scale: number) {
        const { style } = this.canvas;
        this.scale = scale;
        style.width = `${100 * scale}vw`;
        style.height = `${100 * scale}vh`;
        style.transform = scale === 1 ? "" : `scale(${1 / scale})`;
    }
}
