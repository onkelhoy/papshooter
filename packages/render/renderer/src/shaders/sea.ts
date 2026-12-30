import { BOW, DECK, STERN } from "@web-shooter/ship";

import { WAVES_WGSL } from "../sea";
import { COMMON } from "./common";

/** Cells along each side of the sea grid, fine near the eye. */
export const SEA_CELLS = 160;

/** Polywar's water, in grey: one calm sheet, long soft streaks across the wind, broken foam only where it meets the hull. */
export const SEA = /* wgsl */ `${COMMON}${WAVES_WGSL}
struct Water { @builtin(position) position: vec4f, @location(0) world: vec3f, @location(1) slope: vec2f }

fn spread(t: f32) -> f32 { return t * 40 + t * t * t * t * t * 860; }

@vertex fn vertex(@builtin(vertex_index) index: u32) -> Water {
    let corners = array(vec2f(0, 0), vec2f(0, 1), vec2f(1, 1), vec2f(0, 0), vec2f(1, 1), vec2f(1, 0));
    let cell = index / 6;
    let grid = (vec2f(f32(cell % ${SEA_CELLS}u), f32(cell / ${SEA_CELLS}u)) + corners[index % 6]) / ${SEA_CELLS}.0 * 2 - 1;
    // the grid follows in steps, so the water doesn't swim along with the eye
    let p = floor(frame.eye.xz / 2) * 2 + vec2f(spread(grid.x), spread(grid.y));
    let w = wave(p);
    let world = vec3f(p.x, w.x, p.y);
    return Water(frame.view * vec4f(world, 1), world, w.yz);
}

fn soft(p: vec2f) -> f32 { return noise(vec3f(p, 0)); }
/** How visible something \`size\` metres wide is at this pixel, it fades before it can shimmer. */
fn pixels(size: f32, metres: f32) -> f32 { return clamp(size / max(metres, 1e-5) - .3, 0, 1); }
/** Noise pulled long across the wind, moved along. */
fn streaks(p: vec2f, size: vec2f, drift: f32) -> f32 {
    let d = vec2f(.86, .51);
    let q = vec2f(dot(p, vec2f(-d.y, d.x)), dot(p, d) - drift);
    return soft(q / size) * .65 + soft(q / (size * vec2f(.45, .55)) + 7.3) * .35;
}
/** Small wind ripples as a slope. */
fn ripples(p: vec2f, scale: f32, drift: f32) -> vec2f {
    let e = .35;
    let at = streaks(p, vec2f(1.5, .5) * scale, drift);
    return vec2f(streaks(p + vec2f(e * scale, 0), vec2f(1.5, .5) * scale, drift) - at, streaks(p + vec2f(0, e * scale), vec2f(1.5, .5) * scale, drift) - at);
}

/** What stands on the ship, seen in the water: the painted hull, then the towers above it. */
fn mirrored(p: vec3f, r: vec3f, edge: f32) -> vec4f {
    let s = sign(p.x);
    let toward = -r.x * s;
    if (toward <= .02 || abs(p.x) < 6) { return vec4f(0); }
    let t = max(edge, 0) / toward;
    let z = plan(p.z + r.z * t);
    let y = p.y + r.y * t;
    let ends = smoothstep(${(BOW + 4).toFixed(1)}, ${(BOW + 16).toFixed(1)}, z) * smoothstep(${(STERN + 1).toFixed(1)}, ${(STERN - 2).toFixed(1)}, z);
    // only its colours, run together: the water is never still enough for more
    let hull = mix(vec3f(.24, .15, .17), vec3f(.38, .16, .25), smoothstep(.2, 3.0, y));
    let pick = soft(vec2f(z / 9 + s * 31, y / 4.5));
    let cargo = mix(vec3f(.36, .19, .22), vec3f(.24, .33, .41), smoothstep(.3, .7, pick));
    let colour = mix(hull, cargo, smoothstep(${DECK - 2}.0, ${DECK + 3}.0, y));
    return vec4f(colour, ends * smoothstep(${DECK + 17}.0, ${DECK + 5}.0, y) * exp(-t / 26));
}

@fragment fn fragment(in: Water, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    let p = in.world;
    let time = frame.eye.w;
    let edge = abs(p.x) - hullWidth(p.z, 0);
    let metres = length(fwidth(p.xz));
    let shipZ = plan(p.z);
    let along = shipZ > ${(BOW + 3).toFixed(1)} && shipZ < ${STERN.toFixed(1)};
    if (along && edge < -.12) { discard; } // that's the ship

    let ray = p - frame.eye.xyz;
    let far = length(ray);
    let v = -ray / far;

    if (frame.sea.w > .5)
    {
        // from below: the sky in a round window above you, the water's own colour around it
        let day = .2 + .8 * frame.zenith.w;
        let shake = ripples(p.xz, 2.2, time * .5);
        let window = smoothstep(.5, .74, -v.y + (shake.x + shake.y) * .8);
        let colour = mix(vec3f(.2, .34, .37), vec3f(.66, .77, .8), window) * day;
        return vec4f(inMist(colour, p, 0), 1);
    }

    // the ship makes way, so the water goes by
    let w = vec2f(p.x, p.z - frame.cloud.w);
    let day = .2 + .8 * frame.zenith.w;

    let calm = pixels(.5, metres);
    let slope = ripples(w, 1.0, time * .45) * .34 * calm + ripples(w, 4.2, time * .6) * .2 * pixels(2, metres) + ripples(w + 40, 19, time * .8) * .11;
    let n = normalize(vec3f(-in.slope.x - slope.x, 1, -in.slope.y - slope.y));
    let grazing = pow(1 - max(dot(n, v), 0), 5);

    // grey blue, deeper right below you, with big soft patches
    let patchy = soft(w / 34 + time * .012) * .6 + soft(w / 13 - time * .02) * .4;
    var colour = mix(vec3f(.17, .245, .29), vec3f(.235, .325, .37), patchy);
    let wind = streaks(w, vec2f(9, 1.5), time * .5);
    colour *= (1 + (wind - .5) * .3 * pixels(1.5, metres)) * day;

    // sky and ship in it
    let r = reflect(-v, n);
    var above = mix(frame.mist.rgb, frame.zenith.rgb, smoothstep(0, .55, max(r.y, 0)));
    let ship = mirrored(p, normalize(vec3f(r.x, max(r.y, .02), r.z)), edge);
    above = mix(above, ship.rgb * .92 * day, ship.a);
    colour = mix(colour, above, .1 + grazing * .66 + ship.a * .14);

    let sun = pow(max(dot(r, frame.sun.xyz), 0), 90);
    colour += frame.sunlight.rgb * .22 * sun * inSun(p + vec3f(0, .3, 0)) * calm;

    // foam along the hull: crisp, broken, washing in and out
    var foam = 0.0;
    if (along && edge < 4)
    {
        let sway = sin(time * .8 + soft(p.xz / 14) * 6.28);
        let width = (.34 + 1.5 * smoothstep(-50, -80, shipZ)) * (1 + .4 * sway);
        let rough = fbm(vec3f(w / .9, time * .05));
        let band = 1 - smoothstep(width - .04, width + .04, edge + (rough - .5) * .55);
        let holes = smoothstep(.36, .46, fbm(vec3f(w / .32, time * -.06)));
        let loose = (1 - smoothstep(.5, 1.7, edge)) * smoothstep(.62, .68, fbm(vec3f(w / .5 + 3, time * .04)));
        foam = max(band * max(holes, 1 - smoothstep(0, .1, edge)), loose * .7) * pixels(.25, metres);
    }
    // the wake: churned water behind the stern, spreading and dying down, and two lines off the bow
    let behind = shipZ - ${(STERN - 1).toFixed(1)};
    if (behind > 0)
    {
        let reach = 10 + behind * .13;
        let within = smoothstep(reach, reach * .55, abs(p.x) + (soft(w / 5) - .5) * 5);
        let churn = fbm(vec3f(w / vec2f(1.5, 3.4), time * .12));
        foam = max(foam, within * exp(-behind / 42) * smoothstep(.44, .6, churn) * pixels(.8, metres));
        colour = mix(colour, colour * 1.16 + .02 * day, within * exp(-behind / 110));
    }
    let bow = p.z - frame.swing.z - ${(BOW + 5).toFixed(1)};
    if (bow > 0)
    {
        let off = abs(abs(p.x) - 3 - bow * .36 - (soft(w / 6) - .5) * 1.6);
        foam = max(foam, smoothstep(1.3, .2, off) * exp(-bow / 48) * smoothstep(.45, .62, fbm(vec3f(w / vec2f(1.1, 2.2), time * .1))) * pixels(.6, metres));
    }
    colour = mix(colour, vec3f(.78, .83, .84) * day, foam * .85);

    // close by you look into it, that's how you see what swims below
    let alpha = mix(.74, 1.0, clamp(grazing * 3 + far * .022 + foam + ship.a * .3, 0, 1));
    return vec4f(through(colour, p, in.position.xy, 0) * alpha, alpha);
}`;

export const SKY = /* wgsl */ `${COMMON}
struct Sky { @builtin(position) position: vec4f, @location(0) ray: vec3f }
@vertex fn vertex(@builtin(vertex_index) index: u32) -> Sky {
    let p = vec2f(f32(index & 1) * 4 - 1, f32(index >> 1) * 4 - 1);
    return Sky(vec4f(p, 1, 1), frame.ahead.xyz + frame.right.xyz * p.x * frame.right.w + frame.up.xyz * p.y * frame.up.w);
}
@fragment fn fragment(in: Sky) -> @location(0) vec4f {
    let ray = normalize(in.ray);
    if (frame.sea.w > .5) { return vec4f(mistColour(frame.eye.xyz + ray, 0), 1); }
    let colour = skyColour(ray);
    return vec4f(colour + air(frame.eye.xyz + ray * 60, in.position.xy) * (1 - colour * .75), 1);
}`;
