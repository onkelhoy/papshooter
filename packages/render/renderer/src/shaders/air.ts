import { COMMON } from "./common";

/** Pixels of the screen, along a side, to one of the picture with the light in the air. */
export const AIR_PIXELS = 4;

/** The light in the air for the whole screen, small. How far it looked goes in alpha. */
export const AIR = /* wgsl */ `${COMMON}
@group(1) @binding(0) var depths: texture_depth_2d;
struct Seen { @builtin(position) position: vec4f, @location(0) ray: vec3f }
@vertex fn vertex(@builtin(vertex_index) index: u32) -> Seen {
    let p = vec2f(f32(index & 1) * 4 - 1, f32(index >> 1) * 4 - 1);
    return Seen(vec4f(p, 0, 1), frame.ahead.xyz + frame.right.xyz * p.x * frame.right.w + frame.up.xyz * p.y * frame.up.w);
}
@fragment fn fragment(in: Seen) -> @location(0) vec4f {
    let depth = textureLoad(depths, vec2i(in.position.xy), 0);
    let size = length(in.ray);
    var far = frame.lens.y / (depth + frame.lens.x) * size;
    if (depth >= 1)
    {
        // nothing of the ship: the sea, or the sky
        far = select(60.0, min(-frame.eye.y / in.ray.y * size, 60.0), in.ray.y < -.001 && frame.eye.y > 0);
    }
    return vec4f(march(frame.eye.xyz + in.ray / size * far, in.position.xy), far);
}`;
