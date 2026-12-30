/** Sounds made out of sums and noise, for what we have no recording of. */
type Wave = (time: number, noise: number) => number;

function render(context: BaseAudioContext, seconds: number, wave: Wave, loop = false) {
    const rate = 32000, fade = loop ? .4 : 0, length = Math.floor(seconds * rate), extra = Math.floor(fade * rate);
    const raw = new Float32Array(length + extra);
    for (let i = 0; i < raw.length; i++) raw[i] = wave(i / rate, Math.random() * 2 - 1);
    // the end runs over into the start, so a loop has no seam
    for (let i = 0; i < extra; i++) raw[i] = raw[i] * Math.sqrt(i / extra) + raw[length + i] * Math.sqrt(1 - i / extra);
    const buffer = context.createBuffer(1, length, rate), out = buffer.getChannelData(0);
    let peak = .001;
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(raw[i]));
    for (let i = 0; i < length; i++) out[i] = raw[i] / peak;
    return buffer;
}

/** One pole low pass, `amount` 0..1 of the way per sample. */
function low(amount: number) {
    let value = 0;
    return (input: number) => value += (input - value) * amount;
}
const sin = (hertz: number, time: number) => Math.sin(time * hertz * Math.PI * 2);
const decay = (time: number, speed: number) => Math.exp(-time * speed);
/** Up in `up` seconds, down over the rest. */
const swell = (time: number, up: number, whole: number) => time < up ? time / up : Math.max(0, 1 - (time - up) / (whole - up));

export function makeSounds(context: BaseAudioContext): Record<string, AudioBuffer> {
    const make = (seconds: number, wave: Wave, loop = false) => render(context, seconds, wave, loop);
    const phase = { gull: 0 };

    const whistle = (hertz: number, breath: number) => {
        const a = low(.35), b = low(.08);
        return make(2, (t, n) => {
            const hiss = a(n) - b(n), wobble = 1 + .012 * sin(5.3, t) + .006 * sin(13, t);
            return hiss * breath + (sin(hertz * wobble, t) * .3 + sin(hertz * 2.01 * wobble, t) * .1) * (.8 + .2 * sin(7, t));
        }, true);
    };
    const gull = (calls: number, pitch: number) => {
        phase.gull = 0;
        return make(calls * .42 + .3, t => {
            const call = Math.floor(t / .42), at = t - call * .42;
            if (call >= calls || at > .34) return 0;
            const bend = at < .07 ? at / .07 : 1 - (at - .07) * 1.5, hertz = pitch * (.72 + bend * .42) * (1 - call * .025);
            phase.gull += hertz / 32000 * Math.PI * 2;
            const p = phase.gull;
            return (Math.sin(p) + Math.sin(p * 2) * .7 + Math.sin(p * 3) * .45 + Math.sin(p * 4.02) * .2) * swell(at, .03, .34) * (1 - call * .1);
        });
    };
    const splash = (seconds: number, body: number) => {
        const a = low(.22), b = low(body);
        return make(seconds, (t, n) => a(n) * decay(t, 5 / seconds) * Math.min(1, t * 60) + b(n) * 6 * decay(t, 9 / seconds) + sin(70 - t * 30, t) * decay(t, 9) * .5);
    };

    /** Steel under strain: a few low tones that aren't in tune, bending while they swell. */
    const groan = (seconds: number, base: number, bend: number) => {
        const soft = low(.09), rough = low(.02), turns = [0, 0, 0, 0];
        return make(seconds, (t, n) => {
            const at = t / seconds, body = Math.sin(at * Math.PI) ** 2 * (.7 + .3 * sin(.9, t)), hertz = base * (1 + bend * Math.sin(at * Math.PI * .9));
            const tone = [1, 1.52, 2.31, 3.17].reduce((sum, ratio, i) => sum + Math.sin(turns[i] += hertz * ratio / 32000 * Math.PI * 2) * [1, .55, .3, .12][i], 0);
            return soft(tone * (.75 + rough(n) * 5)) * body;
        });
    };
    /** Bronze, struck by the sea. */
    const bell = () => {
        const edge = low(.5);
        return make(4.5, (t, n) => [[.5, .5, .9], [1, 1, 1.1], [1.19, .6, 1.5], [1.5, .3, 2.1], [2.01, .5, 2.4], [2.74, .22, 4], [3.76, .12, 6]].reduce((sum, [ratio, loud, speed]) => sum + sin(560 * ratio, t) * loud * decay(t, speed), 0) * Math.min(1, t * 400) + edge(n) * decay(t, 90) * .3);
    };
    const thump = low(.03), deep = low(.02), dull = low(.05);
    const under = low(.018), under2 = low(.03), hum = low(.12), crunch = low(.3), horn = low(.05), sea = low(.022), knock = low(.1);
    return {
        "steam": whistle(2850, 1.5),
        "gas": whistle(4300, .55),
        "gush": make(1.6, (() => { const a = low(.2), b = low(.03); return (_: number, n: number) => a(n) - b(n) * .5; })(), true),
        "gull-1": gull(3, 1650), "gull-2": gull(5, 1820), "gull-3": gull(1, 1480),
        "splash": splash(1.5, .02), "plop": splash(.45, .05),
        // the swimmer's ears: the sea pressing, small bubbles
        "under": make(6, (t, n) => under2(under(n)) * 9 + sin(52, t) * .06 + (Math.sin(t * 2.1) > .93 ? sin(420 + 300 * Math.sin(t * 40), t) * .02 : 0), true),
        "bite": make(1.1, (t, n) => {
            const snap = decay(t, 22) + .8 * decay(Math.abs(t - .17), 26) + .6 * decay(Math.abs(t - .36), 24);
            return crunch(n) * snap * 1.6 + sin(48, t) * decay(t, 5) + sin(173 + 40 * sin(31, t), t) * snap * .3;
        }),
        // a slow swell against the hull, far down: more a breath than a splash
        "swell": make(16, (t, n) => sea(n) * (.35 + .65 * Math.pow(.5 + .5 * sin(3 / 16, t), 2)), true),
        "engine": make(4, (t, n) => {
            const beat = Math.pow(.5 + .5 * sin(7, t), 3);
            return hum(sin(28, t) + sin(56, t) * .7 + sin(84.5, t) * .4 + n * beat * 1.6 + (beat > .9 ? sin(310, t) * .3 : 0));
        }, true),
        // the big diesel through the plates: slow heavy strokes, more felt than heard
        "engine-deep": make(4, (t, n) => {
            const at = t * 2.5 % 1, stroke = decay(at, 7) + .55 * decay((at + .5) % 1, 9);
            return thump(sin(41, t) * stroke * 2 + sin(62, t) * stroke + n * stroke * 1.4) + deep(sin(31, t) * .5 + n * .8) * .8
                // what small speakers can still play of it
                + (sin(93, t) * .3 + sin(124, t) * .24 + sin(186, t) * .14) * (.25 + stroke * .6);
        }, true),
        "groan-1": groan(5.5, 92, .22), "groan-2": groan(7, 74, -.16), "groan-3": groan(4, 112, .3),
        "knock": make(2.4, (t, n) => dull(n) * decay(t, 22) * 4 + (sin(86, t) + sin(131, t) * .5 + sin(203, t) * .2) * decay(t, 3.2) * Math.min(1, t * 200)),
        "bell": bell(),
        // another ship, far off in the mist
        "horn": make(5, t => horn((t * 73.4 % 1) + (t * 110.3 % 1) * .7 - .85) * Math.min(1, t * 2.5) * Math.min(1, (5 - t) * .55)),
        "thud": make(.25, (t, n) => knock(n) * decay(t, 30) * 5 + sin(130 - t * 200, t) * decay(t, 24)),
        "whoosh": make(.3, (() => { const a = low(.12); return (t: number, n: number) => a(n) * Math.sin(t / .3 * Math.PI) ** 2; })()),
    };
}
