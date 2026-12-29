export type Point3 = [number, number, number];

/** What something is made of, for marks, sparks and sounds. */
export type Surface = "metal" | "container" | "wood" | "pipe" | "rail" | "glass";

/** An upright box you can't walk through. `yaw` turns it round its centre, `min` / `max` are the unturned extent. */
export type Solid = {
    min: Point3;
    max: Point3;
    yaw?: number;
    surface: Surface;
    /** bullets fly through it (a railing) */
    open?: boolean;
    /** index into the pipes of the map, for leaks */
    pipe?: number;
};

export type SolidHit = { t: number; point: Point3; normal: Point3; solid: Solid };

export type Ladder = {
    /** where the climber's feet go up, x / z */
    x: number;
    z: number;
    bottom: number;
    top: number;
    /** the way you look while climbing */
    yaw: number;
    /** where you step off at the top */
    exit: Point3;
};

export type MoveInput = {
    /** -1..1 */
    forward: number;
    right: number;
    yaw: number;
    pitch: number;
    jump: boolean;
    crouch: boolean;
    /** quiet steps */
    walk: boolean;
};

export type MoverSetting = {
    ladders?: readonly Ladder[];
    /** height of the water at x / z */
    water?: (x: number, z: number) => number;
    /** m/s the water carries a swimmer along x / z */
    current?: readonly [number, number];
    radius: number;
    height: number;
    crouched: number;
    /** m/s */
    run: number;
    walk: number;
    crouch: number;
    swim: number;
    climb: number;
    gravity: number;
    jump: number;
    /** highest ledge stepped up without a jump, m */
    step: number;
    friction: number;
    accelerate: number;
    airAccelerate: number;
    /** most speed air control adds along the wanted direction, what makes strafe jumps work */
    airSpeed: number;
};
