type Rgb = readonly [number, number, number];
type Mood = { zenith: Rgb; horizon: Rgb; cloud: Rgb; dome: Rgb; sun: Rgb; bright: number };

/** Colours on the screen for the sky, light for what lies under it. */
const NIGHT: Mood = { zenith: [.07, .105, .17], horizon: [.15, .195, .255], cloud: [.19, .24, .31], dome: [.075, .105, .16], sun: [.3, .4, .58], bright: .42 };
const DAWN: Mood = { zenith: [.42, .47, .58], horizon: [.83, .7, .63], cloud: [.93, .77, .68], dome: [.5, .48, .52], sun: [2.9, 1.62, .86], bright: .86 };
const DAY: Mood = { zenith: [.44, .56, .66], horizon: [.72, .775, .8], cloud: [.88, .9, .905], dome: [.66, .74, .8], sun: [2.45, 2.25, 1.95], bright: 1 };

const smooth = (from: number, to: number, value: number) => { const t = Math.max(0, Math.min(1, (value - from) / (to - from))); return t * t * (3 - 2 * t); };

/** The light at an hour of the day, 0..24. Up at six in the east, over the port bow, down at eighteen. */
export function daylight(hour: number) {
    const angle = (hour - 6) / 12 * Math.PI, height = Math.sin(angle), day = smooth(.1, .5, height), night = smooth(.02, -.24, height), dusk = 1 - day - night;
    const mix = (pick: (mood: Mood) => Rgb): Rgb => [0, 1, 2].map(k => pick(DAY)[k] * day + pick(DAWN)[k] * dusk + pick(NIGHT)[k] * night) as unknown as Rgb;
    // the moon takes over from the sun while both are down, when neither gives light
    const moon = height < -.02, turn = moon ? angle + Math.PI : angle, up = Math.abs(height), power = smooth(.0, .16, up);
    const way = [-Math.cos(turn) * .85, up * .82 + .1, -.4], length = Math.hypot(...way);
    const light = moon ? NIGHT.sun : mix(mood => mood === NIGHT ? DAWN.sun : mood.sun);
    return {
        to: way.map(value => value / length), sun: light.map(value => value * power), zenith: mix(({ zenith }) => zenith), horizon: mix(({ horizon }) => horizon),
        cloud: mix(({ cloud }) => cloud), dome: mix(({ dome }) => dome), bright: DAY.bright * day + DAWN.bright * dusk + NIGHT.bright * night, night,
    };
}
