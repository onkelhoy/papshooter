import { BRIDGE, MATERIALS, STERN, WIDTH } from "@web-shooter/ship";

import { WAVES_WGSL } from "../sea";
import { BRIGHTEST } from "../lamplight";
import { SKY_FROM, SKY_SIZE } from "../occlusion";
import { COMMON } from "./common";

/** Joints a skinned model can have. */
export const JOINTS = 48;

const f = (value: number) => value.toFixed(3);
const v3 = (v: readonly number[]) => `vec3f(${v.map(f).join(", ")})`;

const LIGHTING = /* wgsl */ `
fn sunlit(p: vec3f, flatNormal: vec3f, pixel: vec2f) -> f32 {
    let at = shadowAt(p + flatNormal * .07);
    if (any(at.xy < vec2f(0)) || any(at.xy > vec2f(1))) { return 1; }
    let turn = fract(52.9829189 * fract(dot(pixel, vec2f(.06711056, .00583715)))) * 6.283;
    var sum = 0.0;
    for (var i = 0; i < 5; i++)
    {
        let a = f32(i) * 2.4 + turn;
        sum += textureSampleCompareLevel(shadowMap, shadowSampler, at.xy + vec2f(cos(a), sin(a)) * sqrt(f32(i) / 5) * 2.4 / 4096, at.z - .0007);
    }
    return sum / 5;
}

/** What a lamp in direction \`l\` does: diffuse in rgb of the first, a highlight in the second. */
fn shine(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f, albedo: vec3f) -> vec3f {
    let h = normalize(l + v);
    let a = max(rough * rough, .03);
    let nh = max(dot(n, h), 0);
    let lh = max(dot(l, h), .1);
    let d = nh * nh * (a * a - 1) + 1;
    return (albedo + f0 * min(a * a / (d * d * lh * lh * (a * 4 + 2)), 12.0)) * max(dot(n, l), 0);
}

/** A whole surface in all the light there is. \`face\` is its real side, \`n\` the one with bumps. Linear in, screen out, without the air in front. */
fn light(p: vec3f, face: vec3f, n: vec3f, colour: vec3f, rough: f32, metal: f32, cavity: f32, pixel: vec2f, here: f32) -> vec3f {
    let v = normalize(frame.eye.xyz - p);
    let open = skyAt(p + face * .85);
    let albedo = colour * (1 - metal);
    let f0 = mix(vec3f(.04), colour, metal);

    let dome = frame.dome.rgb * mix(.42, 1.0, n.y * .5 + .5);
    var sum = albedo * dome * cavity * sqrt(open) * (.4 + .6 * open) * 1.35;
    // light that bounced around indoors
    sum += albedo * select(frame.dome.rgb * .13 + .006, vec3f(.13, .128, .12), here > 0) * cavity * (n.y * .25 + .75);
    // the sun lies on it in two flat tones with a brushed edge, like it was painted
    let slant = dot(n, frame.sun.xyz);
    if (slant > 0 && dot(face, frame.sun.xyz) > 0)
    {
        let bright = sunlit(p, face, pixel);
        if (bright > 0)
        {
            let brush = (noise(p * vec3f(2.3, 5.1, 2.3)) - .5) * .16;
            let toned = (smoothstep(.0, .1, slant + brush * .5) * .5 + smoothstep(.38, .52, slant + brush) * .5) / max(slant, .16);
            sum += shine(n, v, frame.sun.xyz, rough, f0, albedo) * mix(1.0, toned, .62) * frame.sunlight.rgb * bright;
        }
    }

    // the sky in the paint, clearer at a flat angle
    let r = reflect(-v, n);
    let fresnel = f0 + (max(vec3f(1 - rough), f0) - f0) * five(1 - max(dot(n, v), 0));
    let mirror = mix(frame.mist.rgb * .25, mix(frame.mist.rgb, frame.zenith.rgb, max(r.y, 0)), smoothstep(-.15, .1, r.y));
    sum += fresnel * mirror * mirror * open * (1 - rough * .55) * cavity * 1.4;

    // the lamps, from their cube of light
    let within = select(frame.sunlight.w, 1.0, here > 0);
    if (within > 0)
    {
        let cell = (p + face * .5 - ${v3(SKY_FROM)}) / ${v3(SKY_SIZE)};
        // light of a lamp on a cord comes along when it swings
        let ways = textureSampleLevel(lampWays, smooth3, cell, 0);
        let root = textureSampleLevel(lampLight, smooth3, cell - vec3f(frame.swing.x, 0, frame.swing.y) * ways.a / ${v3(SKY_SIZE)}, 0).rgb;
        let sent = root * root * ${f(BRIGHTEST)} * within;
        if (sent.r > .0005)
        {
            let way = ways.rgb * 2 - 1;
            let focus = length(way);
            sum += shine(n, v, way / max(focus, .01), max(rough, .25), f0, albedo) * sent * focus;
            sum += albedo * sent * cavity * (.06 + .4 * (1 - focus));
        }
    }
    if (frame.flash.w > 0)
    {
        let to = frame.flash.xyz - p;
        let far = length(to);
        sum += shine(n, v, to / max(far, .001), max(rough, .3), f0, albedo) * vec3f(1, .6, .25) * frame.flash.w * 7 / (far * far + .7);
    }

    // under the waterline
    if (p.y < 1.5 && here < .5 && p.y < wave(p.xz).x && (p.y < 0 || abs(p.x) > 14))
    {
        let surface = wave(p.xz).x;
        let depth = surface - p.y;
        let dance = smoothstep(.55, .78, noise(vec3f(p.xz * 1.1 + n.xz * p.y, frame.eye.w * .6)));
        sum = sum * vec3f(.42, .72, .78) * exp(-depth * .13) + vec3f(.05, .09, .1) * dance * exp(-depth * .35);
    }
    return develop(sum);
}
`;

const id = (name: typeof MATERIALS[number]) => `${MATERIALS.indexOf(name)}.0`;

/** Steel, wood, glass: made of photographed layers laid on from the side a face looks to. */
const FRAGMENT = /* wgsl */ `
struct Lit {
    @builtin(position) @invariant position: vec4f,
    @location(0) world: vec3f,
    @location(1) normal: vec3f,
    @location(2) colour: vec4f,
    @location(3) local: vec3f,
    /** a container's line and number, below 0 for everything else */
    @location(4) @interpolate(flat) mark: vec2f,
}

fn letter(sheet: i32, at: vec2f, corner: vec2f, size: vec2f, dx: vec2f, dy: vec2f) -> f32 {
    if (any(at < vec2f(0)) || any(at > vec2f(1))) { return 0; }
    return textureSampleGrad(letters, smooth3, corner + at * size, sheet, dx * size, dy * size).r;
}

@fragment fn fragment(in: Lit, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    var face = normalize(in.normal);
    var side = normalize(cross(dpdx(in.local), dpdy(in.local)));
    if (!front) { face = -face; }
    let p = in.world;
    let q = in.local;
    let kind = round((1 - in.colour.a) * 255 / 16);
    let dirt = draw.tint.a;
    let here = room(p + face * .1);
    let tint = linear(in.colour.rgb * draw.tint.rgb);

    // lay the picture on along the axis it looks to most, in metres
    let a = abs(side);
    var uv = vec2f(q.x, -q.y);
    var across = vec3f(1, 0, 0);
    var upward = vec3f(0, 1, 0);
    if (a.x > a.y && a.x > a.z) { uv = vec2f(q.z, -q.y); across = vec3f(0, 0, 1); }
    else if (a.y > a.z) { uv = vec2f(q.x, q.z); upward = vec3f(0, 0, -1); }
    let seed = max(in.mark.y, 0);
    let shifted = uv + vec2f(seed * 3.17, seed * 1.71);

    var layer = 0;
    var scale = 1 / 2.4;
    if (kind == ${id("chequer")}) { layer = 1; scale = 1 / .75; }
    else if (kind == ${id("wood")}) { layer = 2; scale = 1 / 1.5; }
    else if (kind == ${id("plates")}) { layer = 3; scale = 1 / 4.6; }
    let st = shifted * scale;
    let picture = textureSample(steelColour, repeat, st, layer).rgb;
    let average = textureSampleLevel(steelColour, repeat, st, layer, 10).rgb;
    let bumps = textureSample(steelNormal, repeat, st, layer).xyz * 2 - 1;
    let arm = textureSample(steelRough, repeat, st, layer).rgb;
    let sx = dpdx(uv);
    let sy = dpdy(uv);
    var spots = vec3f(.5);
    if (kind == ${id("container")} || kind == ${id("hull")}) { spots = textureSampleGrad(steelColour, repeat, shifted / 2.7, 5, sx / 2.7, sy / 2.7).rgb; }

    let dx = dpdx(q);
    let dy = dpdy(q);
    let cx = dpdx(in.colour.rg);
    let cy = dpdy(in.colour.rg);

    // what shines by itself, and what's printed
    var shown = vec3f(0);
    var shines = false;
    var paper = vec3f(0);
    if (kind == ${id("screen")})
    {
        // a drawing from the sheet, colour says which corner of it
        let index = round(in.colour.b * 16);
        let cell = vec2f(index % 4, floor(index / 4)) * .25;
        let ink = textureSampleGrad(letters, smooth3, cell + clamp(in.colour.rg, vec2f(.004), vec2f(.996)) * .25, 2, cx * .25, cy * .25).rgb;
        if (index < 8)
        {
            shown = ink * (.93 + .07 * sin(in.colour.g * 700));
            if (index < 1)
            {
                let d = in.colour.rg - .5;
                let behind = fract((atan2(d.y, d.x) - frame.eye.w * 1.7) / 6.2832);
                shown += vec3f(.1, .55, .3) * pow(behind, 7) * f32(length(d) < .47);
            }
            shown *= 1.06;
            shines = true;
        }
        paper = linear(ink) * .9;
    }
    if (kind == ${id("glow")}) { shown = min(in.colour.rgb * 1.12, vec3f(1)); shines = true; }

    var colour = select(tint, paper, kind == ${id("screen")});
    var rough = .62;
    var metal = 0.0;
    var cavity = 1.0;
    var bump = vec3f(0, 0, 1);
    if (dirt > 0 && !shines && kind != ${id("screen")})
    {
        // the picture's own marks on our paint
        colour = tint * mix(vec3f(1), clamp(picture / max(average, vec3f(.02)), vec3f(.25), vec3f(2.2)), select(select(.42, .8, layer > 0), .55, layer == 3));
        rough = mix(.5, arm.g, .6);
        cavity = arm.r;
        bump = vec3f(bumps.xy * select(.5, .9, layer > 0), max(bumps.z, .2));
        // sun and salt bleach it unevenly
        let worn = fbm(vec3f(q.xz * .21, q.y * .33) + seed);
        colour = mix(colour, vec3f(dot(colour, vec3f(.33))) * 1.15 + .015, (worn - .3) * .3);
        colour *= .84 + worn * .34;
        // strokes of a wide brush, across and down
        let stroke = noise(vec3f(shifted * vec2f(.9, 9), 1)) * .6 + noise(vec3f(shifted * vec2f(7, .7), 5)) * .4;
        colour *= 1 + (stroke - .5) * .2;
        // living quarters are painted in two colours
        if (here > 2 && kind == 0 && dot(tint, vec3f(.33)) > .5) { colour *= select(vec3f(.72, .7, .62), vec3f(.62, .68, .7), here > 3); }
        if (here > 2 && a.y < .5 && kind == 0 && dot(tint, vec3f(.33)) > .5)
        {
            let up = q.y - select(9.0, ${BRIDGE.toFixed(1)}, here > 3);
            colour *= mix(select(vec3f(.42, .6, .58), vec3f(.34, .45, .56), here > 3), vec3f(1), smoothstep(1.12, 1.125, up));
            colour = mix(colour, vec3f(.09, .16, .17), smoothstep(.028, .022, abs(up - 1.125)) + smoothstep(.1, .095, up));
        }
    }

    if (kind == ${id("container")} && in.mark.y >= 0)
    {
        // names on the sides, numbers in the corners and on the doors
        let s = sign(q.x);
        let long = in.mark.x > 99;
        let flank = f32(abs(q.x) > ${(WIDTH / 2 - .12).toFixed(3)} && a.y < .8 && abs(q.z) < 6.05);
        let line = in.mark.x % 100;
        let at = vec2f(.5 - q.z * s / 5.4, .5 - (q.y - 1.36) / 1.35);
        let gx = vec2f(-dx.z * s / 5.4, -dx.y / 1.35);
        let gy = vec2f(-dy.z * s / 5.4, -dy.y / 1.35);
        var ink = letter(0, at, vec2f(f32(i32(line) % 2) * .5, floor(line / 2) * .125), vec2f(.5, .125), gx, gy) * f32(line < 50) * flank;
        let halfway = select(3.03, 6.09, long);
        let code = vec2f(f32(i32(seed) % 4) * .25, .875 + f32((i32(seed) / 4) % 2) * .0625);
        let corner = vec2f((-q.z * s - halfway + 2.35) / 1.9, .5 - (q.y - 2.2) / .47);
        ink = max(ink, letter(0, corner, code, vec2f(.25, .0625), vec2f(-dx.z * s / 1.9, -dx.y / .47), vec2f(-dy.z * s / 1.9, -dy.y / .47)) * flank);
        let door = vec2f((q.x - .1) / .95, .5 - (q.y - 2.08) / .235);
        ink = max(ink, letter(0, door, code, vec2f(.25, .0625), vec2f(dx.x / .95, -dx.y / .235), vec2f(dy.x / .95, -dy.y / .235)) * f32(q.z > halfway - .1));
        // white on dark, dark on light
        let light = dot(tint, vec3f(.3, .6, .1)) > .3;
        colour = mix(colour, select(vec3f(.74), vec3f(.05, .08, .13), light), ink * (.86 - spots.b * .1));
    }
    if (kind == ${id("hull")} && abs(q.x) > 2)
    {
        let s = sign(q.x);
        // both names stay on the straight part and on the bow
        let middle = 14 - max(frame.swing.z - 14.4, 0) * 1.2;
        let front = 60 - frame.swing.z;
        var ink = letter(1, vec2f(.5 - (q.z + middle) * s / 31, .5 - (q.y - 5) / 7.2 * .87), vec2f(0), vec2f(1, .5), vec2f(-dx.z * s / 31, -dx.y / 8.3), vec2f(-dy.z * s / 31, -dy.y / 8.3));
        ink = max(ink, letter(1, vec2f(.5 - (q.z + front) * s / 13, .5 - (q.y - 7.7) / 1.62), vec2f(0, .5), vec2f(1, .125), vec2f(-dx.z * s / 13, -dx.y / 1.62), vec2f(-dy.z * s / 13, -dy.y / 1.62)));
        colour = mix(colour, vec3f(.72) * (.85 + spots.g * .2), ink * .92);
        // plates welded together
        let seam = min(abs(fract(q.z / 7.5) - .5) * 7.5, abs(fract(q.y / 2.3) - .5) * 2.3);
        bump += vec3f(0, smoothstep(.05, 0, seam) * .35, 0);
        colour *= 1 - smoothstep(.04, 0, seam) * .16;
        // weed and scum where the water comes and goes
        colour = mix(colour, vec3f(.05, .065, .04), smoothstep(1.3, -.2, q.y + (spots.r - .5) * 1.6) * .55);
    }
    if (kind == ${id("hull")} && q.z > ${(STERN - .02).toFixed(2)} - frame.swing.w)
    {
        colour = mix(colour, vec3f(.72), letter(1, vec2f(.5 + q.x / 16, .5 - (q.y - 6.2) / 2), vec2f(0, .625), vec2f(1, .125), vec2f(dx.x / 16, -dx.y / 2), vec2f(dy.x / 16, -dy.y / 2)));
    }

    if (kind == ${id("bare")}) { metal = .75; rough = mix(.38, arm.g, .4); }
    if (kind == ${id("chequer")}) { metal = .35; }
    if (kind == ${id("glass")}) { colour = vec3f(.012, .018, .022); rough = .08; cavity = 1; bump = vec3f(0, 0, 1); }
    if (kind == ${id("rubber")}) { rough = .85; }
    if (kind == ${id("container")} && in.mark.y >= 0)
    {
        // an ink line along every edge of the box, as thin as a pen near and far
        let rest = vec3f(${(WIDTH / 2).toFixed(3)} - abs(q.x), min(q.y, 2.59 - q.y), select(3.03, 6.095, in.mark.x > 99) - abs(q.z));
        let second = max(min(rest.x, rest.y), min(max(rest.x, rest.y), rest.z));
        let pen = clamp(length(abs(dx) + abs(dy)) * 1.1, .012, .07);
        colour *= 1 - smoothstep(pen, pen * .45, second) * .8;
    }

    // rust: spots in patches, and runs down from edges. Paint keeps most of it off
    if (dirt > 0 && !shines && kind != ${id("screen")} && kind != ${id("glass")} && kind != ${id("rubber")} && kind != ${id("wood")})
    {
        var prone = .2;
        if (kind == ${id("container")}) { prone = .14 + pow(fract(seed * .37), 3) * .2; }
        else if (kind == ${id("hull")}) { prone = .27; }
        else if (kind == ${id("plates")}) { prone = .17; }
        else if (kind == ${id("bare")}) { prone = .1; }
        else if (dot(tint, vec3f(.33)) > .5) { prone = .16; }
        if (here > 2) { prone = 0; } else if (here > 0) { prone *= .7; }
        let patches = select(0.0, fbm(vec3f(q.xz * .43, q.y * .5) + 13 + seed), prone > 0);
        let often = smoothstep(.98 - prone, 1.2 - prone, patches + .24);
        let below = (1 - a.y) * smoothstep(1.02 - prone, 1.24 - prone, patches + .22) * .7;
        if (often + below > .004)
        {
            let marks = textureSampleGrad(steelColour, repeat, shifted / 2.7, 5, sx / 2.7, sy / 2.7).rgb;
            let drops = vec2f(.5, .085);
            let drips = textureSampleGrad(steelColour, repeat, shifted * drops, 5, sx * drops, sy * drops).rgb;
            let rust = clamp(max(smoothstep(.12, .42, marks.r - marks.b) * often, smoothstep(.16, .46, drips.r - drips.b) * below) * dirt, 0, 1);
            colour = mix(colour, textureSampleGrad(steelColour, repeat, uv / 1.9, 4, sx / 1.9, sy / 1.9).rgb * vec3f(.95, .8, .72) * .8, rust * .88);
            rough = mix(rough, .92, rust);
            metal *= 1 - rust;
            bump = mix(bump, textureSampleGrad(steelNormal, repeat, uv / 1.9, 4, sx / 1.9, sy / 1.9).xyz * 2 - 1, rust * .8);
        }
    }

    // lit windows after dark
    if (kind == ${id("glass")} && dirt > 0 && frame.sunlight.w > .05 && q.y > 10)
    {
        let someone = hash(floor(q / vec3f(2, 2.6, 2) + .5) + 3);
        if (someone > .45) { shown = mix(vec3f(.05, .07, .08), vec3f(1, .8, .5) * (.7 + someone * .3), frame.sunlight.w); shines = true; }
    }

    // decks stay wet in patches
    let upright = face.y;
    if (dirt > 0 && upright > .8 && here == 0 && kind != ${id("container")})
    {
        let wet = smoothstep(.5, .6, fbm(vec3f(q.xz * .24, 5)) + (arm.r - .9) * -.4) * skyAt(p + face);
        rough = mix(rough, .1, wet * .85);
        colour *= 1 - wet * .38;
        bump = mix(bump, vec3f(0, 0, 1), wet * .8);
    }

    // turn the bumps with the model
    let t = turned(across, in.mark);
    let b = turned(upward, in.mark);
    let n = normalize(t * bump.x + b * bump.y + face * bump.z);
    if (!shines) { shown = light(p, face, n, colour, rough, metal, cavity, in.position.xy, here); }
    return vec4f(through(shown, p, in.position.xy, here), 1);
}`;

const DRAW = /* wgsl */ `struct Draw { model: mat4x4f, tint: vec4f }
@group(1) @binding(0) var<uniform> draw: Draw;`;
const TURNED = /* wgsl */ `fn turned(v: vec3f, mark: vec2f) -> vec3f { return (draw.model * vec4f(v, 0)).xyz; }`;

const HEAD = COMMON + WAVES_WGSL + LIGHTING;

export const LIT = /* wgsl */ `${HEAD}${DRAW}${TURNED}${FRAGMENT}
@vertex fn vertex(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) colour: vec4f) -> Lit {
    let world = draw.model * vec4f(position, 1);
    return Lit(frame.view * world, world.xyz, (draw.model * vec4f(normal, 0)).xyz, colour, position, vec2f(-1));
}`;

export const SKINNED = /* wgsl */ `${HEAD}
struct Draw { model: mat4x4f, tint: vec4f, joints: array<mat4x4f, ${JOINTS}> }
@group(1) @binding(0) var<uniform> draw: Draw;
${TURNED}${FRAGMENT}
@vertex fn vertex(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) colour: vec4f, @location(4) joints: vec4u, @location(5) weights: vec4f) -> Lit {
    let skin = draw.joints[joints.x] * weights.x + draw.joints[joints.y] * weights.y + draw.joints[joints.z] * weights.z + draw.joints[joints.w] * weights.w;
    let model = draw.model * skin;
    let world = model * vec4f(position, 1);
    return Lit(frame.view * world, world.xyz, (model * vec4f(normal, 0)).xyz, colour, position, vec2f(-1));
}`;

/** Many containers at once: place + turn, then colour + line and number. */
export const CONTAINERS = /* wgsl */ `${HEAD}${DRAW}
fn turned(v: vec3f, mark: vec2f) -> vec3f { return v; }
${FRAGMENT}
@vertex fn vertex(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) colour: vec4f, @location(6) place: vec4f, @location(7) paint: vec4f, @location(8) mark: vec2f) -> Lit {
    let turn = vec3f(place.w, 1, place.w);
    let world = vec4f(position * turn + place.xyz, 1);
    // only the painted parts take the colour
    let painted = abs((1 - colour.a) * 255 / 16 - ${id("container")}) < .5;
    return Lit(frame.view * world, world.xyz, normal * turn, vec4f(select(colour.rgb, colour.rgb * paint.rgb, painted), colour.a), position, mark);
}`;

/** Only how far away the ship and its cargo are, before anything gets its colours: what's hidden is never painted. */
const depth = (vertex: string) => /* wgsl */ `${COMMON}${DRAW}
struct Place { @builtin(position) @invariant position: vec4f }
${vertex}
@fragment fn fragment() -> @location(0) vec4f { return vec4f(0); }`;
export const HULL_DEPTH = depth(/* wgsl */ `@vertex fn vertex(@location(0) position: vec3f) -> Place { return Place(frame.view * (draw.model * vec4f(position, 1))); }`);
export const CARGO_DEPTH = depth(/* wgsl */ `@vertex fn vertex(@location(0) position: vec3f, @location(6) place: vec4f) -> Place {
    let turn = vec3f(place.w, 1, place.w);
    let world = vec4f(position * turn + place.xyz, 1);
    return Place(frame.view * world);
}`);

/** The outline of a prop: its back, a little larger, in ink. */
export const INK = /* wgsl */ `${COMMON}${DRAW}
@vertex fn vertex(@location(0) position: vec3f, @location(1) normal: vec3f) -> @builtin(position) vec4f {
    let world = (draw.model * vec4f(position, 1)).xyz;
    let far = length(world - frame.eye.xyz);
    return frame.view * vec4f(world + (draw.model * vec4f(normal, 0)).xyz * min(.0016 * far + .001, .02), 1);
}
@fragment fn fragment(@builtin(position) at: vec4f) -> @location(0) vec4f { return vec4f(vec3f(.035, .045, .055) + frame.mist.rgb * .04, 1); }`;

/** Scanned props with their own pictures. */
export const TEXTURED = /* wgsl */ `${HEAD}${DRAW}
@group(2) @binding(0) var ownColour: texture_2d<f32>;
@group(2) @binding(1) var ownNormal: texture_2d<f32>;
@group(2) @binding(2) var ownRough: texture_2d<f32>;
struct Prop { @builtin(position) position: vec4f, @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f }
@vertex fn vertex(@location(0) position: vec3f, @location(1) normal: vec3f, @location(3) uv: vec2f) -> Prop {
    let world = draw.model * vec4f(position, 1);
    return Prop(frame.view * world, world.xyz, (draw.model * vec4f(normal, 0)).xyz, uv);
}
@fragment fn fragment(in: Prop, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    let face = normalize(in.normal) * select(-1.0, 1.0, front);
    let colour = textureSample(ownColour, repeat, in.uv).rgb;
    let arm = textureSample(ownRough, repeat, in.uv).rgb;
    let bump = textureSample(ownNormal, repeat, in.uv).xyz * 2 - 1;
    // which way the picture runs over the surface
    let px = dpdx(in.world); let py = dpdy(in.world);
    let ux = dpdx(in.uv); let uy = dpdy(in.uv);
    let t = cross(py, face) * ux.x + cross(face, px) * uy.x;
    let b = cross(py, face) * ux.y + cross(face, px) * uy.y;
    let size = inverseSqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
    let n = normalize(t * size * bump.x - b * size * bump.y + face * max(bump.z, .2));
    let here = room(in.world + face * .1);
    return vec4f(through(light(in.world, face, n, colour * draw.tint.rgb, arm.g, arm.b, arm.r, in.position.xy, here), in.world, in.position.xy, here), 1);
}`;

export const SHADOW = /* wgsl */ `
@group(0) @binding(0) var<uniform> view: mat4x4f;
@vertex fn vertex(@location(0) position: vec3f) -> @builtin(position) vec4f { return view * vec4f(position, 1); }
@vertex fn many(@location(0) position: vec3f, @location(6) place: vec4f) -> @builtin(position) vec4f { return view * vec4f(position * vec3f(place.w, 1, place.w) + place.xyz, 1); }`;
