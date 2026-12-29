/** Direction x / z, waves per metre (radians), height, speed. A calm, long swell. The shader gets the same numbers. */
const WAVES = [
    [.86, .51, .075, .16, .7],
    [.42, -.91, .16, .07, 1.05],
    [-.62, .78, .37, .03, 1.6],
] as const;

/** How the ship lies in the water now: the world tilts, the ship stays put. */
export type Sway = { roll: number; pitch: number; heave: number };

/** Height of the water. The one truth for floating, sharks and splashes, the same as what's drawn. */
export function waterHeight(x: number, z: number, time: number, sway: Sway) {
    let y = sway.heave + x * sway.roll + z * sway.pitch;
    for (const [dx, dz, k, height, speed] of WAVES) y += Math.sin((x * dx + z * dz) * k + time * speed) * height;
    return y;
}

/** A heavy, slow roll: some ten seconds from side to side and back, never twice the same. */
export function swayAt(time: number, out: Sway, amount = 1) {
    out.roll = (Math.sin(time * .56) * .026 + Math.sin(time * .39 + 1) * .013) * amount;
    out.pitch = (Math.sin(time * .43 + 2) * .0055 + Math.sin(time * .29) * .003) * amount;
    out.heave = Math.sin(time * .48 + .7) * .22 * amount;
}

const f = (value: number) => value.toFixed(4);
/** `wave(x, z)`: height, and the slope along x and z. */
export const WAVES_WGSL = /* wgsl */ `
fn wave(p: vec2f) -> vec3f {
    var out = vec3f(frame.sea.z + p.x * frame.sea.x + p.y * frame.sea.y, frame.sea.x, frame.sea.y);
    var a = 0.0;
${WAVES.map(([dx, dz, k, height, speed]) => `    a = (p.x * ${f(dx)} + p.y * ${f(dz)}) * ${f(k)} + frame.eye.w * ${f(speed)};
    out += vec3f(sin(a) * ${f(height)}, cos(a) * ${f(height * k * dx)}, cos(a) * ${f(height * k * dz)});`).join("\n")}
    return out;
}`;
