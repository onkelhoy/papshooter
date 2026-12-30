import { AFT_OF, BEAM, BOW, BRIDGE, DECK, FORE_OF, QUARTER, RAKE, ROOMS, SHOULDER, STERN, WALL } from "@web-shooter/ship";

import { LAYERED } from "../noise";
import { SKY_FROM, SKY_SIZE } from "../occlusion";

/** Most lamps lit at once, the nearest ones. */
export const LIGHTS = 20;
/** float32 values in `Frame` */
export const FRAME_LENGTH = 16 * 2 + 4 * 14 + LIGHTS * 8;

const f = (value: number) => value.toFixed(3);
const v3 = (v: readonly number[]) => `vec3f(${v.map(f).join(", ")})`;

/** What every shader shares: the frame, noise, rooms, sky light, mist and the light in the air. */
export const COMMON = /* wgsl */ `
struct Light { place: vec4f, colour: vec4f }
struct Frame {
    view: mat4x4f,
    shadow: mat4x4f,
    eye: vec4f,      // w: time
    sun: vec4f,      // w: lamps in use
    mist: vec4f,     // rgb, w: how thick
    sea: vec4f,      // roll, pitch, heave, w: 1 under water
    right: vec4f,    // w: tan(fov / 2) * aspect
    up: vec4f,       // w: tan(fov / 2)
    ahead: vec4f,    // w: the room the eye is in
    flash: vec4f,    // the muzzle flash, w: how bright
    sunlight: vec4f, // the sun's light, or the moon's, w: how dark the night is
    zenith: vec4f,   // w: how bright it is out, 0..1
    cloud: vec4f,    // w: metres the ship has sailed
    dome: vec4f,     // light from the whole sky
    lens: vec4f,     // two numbers of the projection, then the size of the screen in pixels
    swing: vec4f,    // how far lamps on a cord hang aside, x / z, then metres cut out of the ship fore and aft
    lights: array<Light, ${LIGHTS}>,
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSampler: sampler_comparison;
@group(0) @binding(3) var skyMap: texture_3d<f32>;
@group(0) @binding(4) var smooth3: sampler;
@group(0) @binding(5) var repeat: sampler;
@group(0) @binding(6) var steelColour: texture_2d_array<f32>;
@group(0) @binding(7) var steelNormal: texture_2d_array<f32>;
@group(0) @binding(8) var steelRough: texture_2d_array<f32>;
@group(0) @binding(9) var letters: texture_2d_array<f32>;
@group(0) @binding(10) var airMap: texture_2d<f32>;

@group(0) @binding(11) var noiseCube: texture_3d<f32>;
@group(0) @binding(12) var lampLight: texture_3d<f32>;
@group(0) @binding(13) var lampWays: texture_3d<f32>;

fn hash(p: vec3f) -> f32 {
    var q = fract(p * vec3(.1031, .1030, .0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.x + q.y) * q.z);
}
/** Smooth noise, one cell per unit. */
fn noise(p: vec3f) -> f32 {
    let i = floor(p);
    let g = p - i;
    return textureSampleLevel(noiseCube, repeat, (i + g * g * (3 - 2 * g) + .5) / 64, 0).r;
}
/** Three layers of it. */
fn fbm(p: vec3f) -> f32 { return textureSampleLevel(noiseCube, repeat, p / ${f(LAYERED)}, 0).g; }

/** Where something is on the plan of the long ship: plan in the ship package. */
fn plan(z: f32) -> f32 { return z - select(0, frame.swing.z, z < ${f(FORE_OF)}) + select(0, frame.swing.w, z > ${f(AFT_OF)}); }
/** Half the hull's width, the same as hullWidth in the ship package. */
fn hullWidth(z0: f32, y: f32) -> f32 {
    var z = plan(z0);
    if (z < ${f(SHOULDER)}) { z -= (${f(DECK)} - max(y, 0)) * ${f(RAKE)} * (${f(SHOULDER)} - z) / ${f(SHOULDER - BOW)}; }
    if (z <= ${f(BOW)} || z > ${f(STERN)}) { return 0; }
    if (z < ${f(SHOULDER)}) { return ${f(BEAM)} * (1 - pow((${f(SHOULDER)} - z) / ${f(SHOULDER - BOW)}, 2.1)); }
    if (z > ${f(QUARTER)}) { let t = (z - ${f(QUARTER)}) / ${f(STERN - QUARTER)}; return ${f(BEAM)} - t * t * 2.2; }
    return ${f(BEAM)};
}

/** Which room a point is in, 0 is outside: roomAt in the ship package. */
fn room(at: vec3f) -> f32 {
    let p = vec3f(at.xy, plan(at.z));
${ROOMS.map(({ min, max }, i) => `    if (all(p > ${v3(min)}) && all(p < ${v3(max)})) { return ${i < 2 ? `select(${i + 1}.0, 0.0, abs(p.x) > hullWidth(at.z, p.y) - ${f(WALL - .1)})` : `${i + 1}.0`}; }`).join("\n")}
    return 0;
}

fn five(x: f32) -> f32 { let y = x * x; return y * y * x; }

/** How much sky reaches a point, 0..1. */
fn skyAt(p: vec3f) -> f32 {
    let uv = (p - ${v3(SKY_FROM)}) / ${v3(SKY_SIZE)};
    let edge = max(max(abs(uv.x - .5), abs(uv.z - .5)), uv.y - .5);
    return mix(textureSampleLevel(skyMap, smooth3, uv, 0).r, 1.0, smoothstep(.47, .5, edge));
}

fn shadowAt(p: vec3f) -> vec3f {
    let at = frame.shadow * vec4f(p, 1);
    return vec3f(at.xy * vec2f(.5, -.5) + .5, at.z);
}
fn inSun(p: vec3f) -> f32 {
    let at = shadowAt(p);
    return select(textureSampleCompareLevel(shadowMap, shadowSampler, at.xy, at.z - .0006), 1.0, any(at.xy < vec2f(0)) || any(at.xy > vec2f(1)));
}

/** Mist between the eye and a point: a light haze everywhere, thicker close over the water, in slow banks. Under water it's murk. */
fn mistAt(p: vec3f, here: f32) -> f32 {
    let ray = p - frame.eye.xyz;
    let far = length(ray);
    if (frame.sea.w > .5) { return 1 - exp(-far * .085); }
    if (frame.ahead.w > 0 && here > 0) { return 1 - exp(-far * .004); }
    let fall = 3.4;
    let a = exp(-max(frame.eye.y, 0) / fall);
    let b = exp(-max(p.y, 0) / fall);
    let rise = (max(p.y, 0) - max(frame.eye.y, 0)) / fall;
    let low = select((a - b) / rise, (a + b) * .5, abs(rise) < .01);
    let bank = .6 + .8 * noise(vec3f(p.x * .03 + frame.eye.w * .06, p.y * .1, p.z * .03 - frame.eye.w * .04));
    let thick = far * (.0088 + .044 * low * bank) * frame.mist.w;
    return 1 - exp(-thick * sqrt(sqrt(thick)));
}
fn mistColour(p: vec3f, here: f32) -> vec3f {
    if (frame.sea.w > .5)
    {
        let down = normalize(p - frame.eye.xyz).y;
        return mix(vec3f(.05, .11, .13), vec3f(.24, .38, .41), smoothstep(-.7, .8, down)) * (.25 + .75 * frame.zenith.w);
    }
    let ray = p - frame.eye.xyz;
    let toward = max(dot(normalize(ray), frame.sun.xyz), 0);
    // pale close by, darker the further you look: that's what makes it deep
    let depth = mix(vec3f(1), HORIZON, smoothstep(25, 150, length(ray)));
    return mix(frame.mist.rgb * depth + frame.sunlight.rgb * .05 * five(toward), vec3f(.2, .21, .21), f32(here > 0) * .8);
}
fn inMist(colour: vec3f, p: vec3f, here: f32) -> vec3f { return mix(colour, mistColour(p, here), mistAt(p, here)); }

/** The light you see in the air itself: sun shafts through gaps and hatches, and a glow round every lamp in the room. Slow, the air pass does it on a small picture. */
fn march(p: vec3f, pixel: vec2f) -> vec3f {
    if (frame.sea.w > .5) { return vec3f(0); }
    let ray = p - frame.eye.xyz;
    let far = length(ray);
    let way = ray / max(far, .001);
    var sum = vec3f(0);

    const STEPS = 24;
    let reach = min(far, 48);
    let stride = reach / f32(STEPS);
    // every pixel starts a bit further along, that hides the steps
    let start = fract(52.9829189 * fract(dot(pixel, vec2f(.06711056, .00583715))));
    var shaft = 0.0;
    for (var i = 0; i < STEPS; i++)
    {
        let at = frame.eye.xyz + way * stride * (f32(i) + start);
        let dust = .55 + .9 * noise(at * vec3f(.55, .35, .55) + vec3f(frame.eye.w * .11, frame.eye.w * -.05, 0));
        shaft += inSun(at) * dust * select(.35, 1.0, room(at) > 0);
    }
    let toward = .45 + .75 * pow(max(dot(way, frame.sun.xyz), 0), 3);
    sum += frame.sunlight.rgb * .42 * shaft * stride * toward * .0073;

    for (var i = 0; i < i32(frame.sun.w); i++)
    {
        let light = frame.lights[i];
        if (light.colour.w != frame.ahead.w) { continue; }
        // exact for a small lamp in even haze
        let to = light.place.xyz - frame.eye.xyz;
        let along = dot(to, way);
        let off = max(sqrt(max(dot(to, to) - along * along, 0)), .09);
        let glow = (atan((far - along) / off) + atan(along / off)) / off;
        sum += light.colour.rgb * min(glow, 14) * select(.013 * (.25 + frame.sunlight.w), .012, light.colour.w > 0);
    }
    return sum;
}
/** That light from the small picture: from the corners that are about as far away as this. */
fn air(p: vec3f, pixel: vec2f) -> vec3f {
    let at = pixel / frame.lens.zw;
    let far = length(p - frame.eye.xyz);
    let corners = textureGather(3, airMap, smooth3, at);
    let off = abs(corners - far);
    let best = min(min(off.x, off.y), min(off.z, off.w));
    var sum = textureSampleLevel(airMap, smooth3, at, 0);
    if (max(max(off.x, off.y), max(off.z, off.w)) > best + .12 * far + .3)
    {
        // at an edge: only from the corner that's about as far away
        let size = vec2f(textureDimensions(airMap));
        let step = select(select(select(vec2f(0, 0), vec2f(1, 0), off.z == best), vec2f(1, 1), off.y == best), vec2f(0, 1), off.x == best);
        sum = textureLoad(airMap, vec2i(clamp(floor(at * size - .5) + step, vec2f(0), size - 1)), 0);
    }
    // things that aren't in the small picture have less air in front of them
    return sum.rgb * min(1.0, far / max(min(sum.a, 48.0), .01));
}
/** Everything between a surface and the eye. */
fn through(colour: vec3f, p: vec3f, pixel: vec2f, here: f32) -> vec3f {
    let lit = inMist(colour, p, here);
    return lit + air(p, pixel) * (1 - lit * .8);
}

fn skyColour(ray: vec3f) -> vec3f {
    // it leans with the sea
    let up = max(ray.y - ray.x * frame.sea.x - ray.z * frame.sea.y, 0);
    let flow = ray.xz / (up + .16);
    let drift = vec3f(frame.eye.w * .008, 0, frame.eye.w * .005);
    let high = vec3f(flow.x * .55, 0, flow.y * .9) + drift;
    let body = (noise(high) * .55 + noise(high * 2.03 + 7.1) * .29 + noise(high * 4.1 + 3.7) * .16) * .72 + fbm(high * 5.3 + 3) * .2 + noise(high * 24) * .08;
    let cloud = smoothstep(.36, .7, body);
    let blue = mix(mix(frame.mist.rgb, frame.zenith.rgb, .45), frame.zenith.rgb, smoothstep(.05, .8, up));
    let lit = mix(mix(frame.zenith.rgb, frame.cloud.rgb, .5), frame.cloud.rgb, smoothstep(.42, .8, body + noise(high * 2.1 + 9) * .12));
    let sun = max(dot(ray, frame.sun.xyz), 0);
    var colour = mix(blue, lit, cloud * .85) + frame.sunlight.rgb * (.11 * pow(sun, 18) + .17 * pow(sun, 240) + .5 * smoothstep(.9994, .9997, sun) * (1 - cloud * .7));
    // a dark band where sea and sky meet, a pale bank of mist over it
    let band = mix(HORIZON, vec3f(1), smoothstep(.0, .3, up));
    return mix(frame.mist.rgb * band + frame.sunlight.rgb * .05 * five(sun), colour, smoothstep(.02, .5, up));
}

fn linear(c: vec3f) -> vec3f { return pow(c, vec3f(2.2)); }
/** Light to screen: bright things roll off instead of clipping. */
fn develop(c: vec3f) -> vec3f {
    let x = c * .82;
    return pow(clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), vec3f(0), vec3f(1)), vec3f(1 / 2.2));
}
/** How dark the mist is at the horizon. */
const HORIZON = vec3f(.58, .655, .72);
const STACKS = ${f(BRIDGE - 2.6)};
`;
