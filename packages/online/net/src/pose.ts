import type { Pose } from "./types";

const FLAGS = ["crouching", "dead", "swimming", "grounded", "aiming"] as const;

/** Eight numbers, it goes out twenty times a second to everyone. `guns` is the same list on both sides. */
export function packPose(pose: Pose, guns: readonly string[]): ArrayBuffer {
    const flags = FLAGS.reduce((sum, flag, i) => sum | Number(pose[flag]) << i, 0);
    return new Float32Array([...pose.at, pose.yaw, pose.pitch, flags, pose.gun ? guns.indexOf(pose.gun) : -1, pose.time]).buffer as ArrayBuffer;
}

/** Null when it isn't one: it comes from someone else's machine. */
export function readPose(data: unknown, guns: readonly string[]): Pose | null {
    if (!(data instanceof ArrayBuffer) || data.byteLength !== 32) return null;
    const [x, y, z, yaw, pitch, flags, gun, time] = new Float32Array(data);
    if (![x, y, z, yaw, pitch, flags, gun, time].every(Number.isFinite) || Math.abs(x) > 1e4 || Math.abs(y) > 1e4 || Math.abs(z) > 1e4) return null;
    const on = (i: number) => (flags >> i & 1) === 1;
    return { at: [x, y, z], yaw, pitch, crouching: on(0), dead: on(1), swimming: on(2), grounded: on(3), aiming: on(4), gun: guns[gun] ?? null, time };
}
