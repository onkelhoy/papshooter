import { COMMON } from "./common";

/** Round things that face you, marks that lie on a surface, and streaks along their way. */
export const PARTICLES = /* wgsl */ `${COMMON}
struct Grain {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
    @location(1) colour: vec4f,
    @location(2) world: vec3f,
    @location(3) @interpolate(flat) kind: vec2f,
}
@vertex fn vertex(
    @builtin(vertex_index) index: u32,
    @location(0) place: vec4f, @location(1) colour: vec4f, @location(2) axis: vec4f, @location(3) extra: vec4f,
) -> Grain {
    let corners = array(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
    let uv = corners[index];
    let turn = extra.x;
    let spun = vec2f(uv.x * cos(turn) - uv.y * sin(turn), uv.x * sin(turn) + uv.y * cos(turn)) * place.w;
    var world = place.xyz;
    let kind = axis.w;
    if (kind < .5 || kind > 2.5) { world += frame.right.xyz * spun.x + frame.up.xyz * spun.y; }
    else if (kind < 1.5)
    {
        let side = normalize(cross(axis.xyz, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(axis.y) > .9)));
        world += side * spun.x + cross(axis.xyz, side) * spun.y + axis.xyz * .012;
    }
    else
    {
        let side = normalize(cross(axis.xyz, frame.eye.xyz - place.xyz) + vec3f(0, 1e-5, 0));
        world += axis.xyz * uv.y * .5 + side * uv.x * place.w;
    }
    return Grain(frame.view * vec4f(world, 1), uv, colour, world, vec2f(kind, extra.y));
}
@fragment fn fragment(in: Grain) -> @location(0) vec4f {
    let far = length(in.uv);
    var alpha = in.colour.a;
    var colour = in.colour.rgb;
    let kind = in.kind.x;
    if (kind < .5)
    {
        // a puff with a torn edge, lighter on top
        let torn = fbm(vec3f(in.uv * 1.7 + in.kind.y * 9, in.kind.y * 5 + frame.eye.w * .35));
        alpha *= smoothstep(.98, .5, far + (torn - .5) * .95);
        colour *= mix(.8, 1.08, smoothstep(-.1, .1, in.uv.y + torn - .5));
        colour *= mix(.45, frame.zenith.w, skyAt(in.world));
    }
    else if (kind < 1.5)
    {
        let ragged = far + (noise(vec3f(in.uv * 4, in.kind.y * 40)) - .5) * .5;
        alpha *= smoothstep(1, .82, ragged);
        colour *= mix(.35, 1.0, smoothstep(.3, .5, ragged));
    }
    else if (kind < 2.5) { alpha *= (1 - abs(in.uv.x)) * smoothstep(-1, .4, in.uv.y); }
    else { alpha *= smoothstep(1, .55, far); }
    if (alpha < .004) { discard; }
    if (kind > 2.5 && in.kind.y >= 0) { colour *= mix(.6, frame.zenith.w, skyAt(in.world)); }
    // sparks and flashes shine through the mist (kind.y below 0)
    let seen = select(inMist(colour, in.world, room(in.world)), colour, in.kind.y < 0);
    return vec4f(seen * alpha, select(alpha, alpha * .25, in.kind.y < 0));
}`;
