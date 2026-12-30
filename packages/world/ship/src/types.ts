import type { Mesh } from "@papit/game-mesh";
import type { Ladder, Point3, Solid } from "@web-shooter/mover";

import type { Size } from "./hull";

export type Pipe = {
    from: Point3;
    to: Point3;
    radius: number;
    /** what comes out when it's shot */
    holds: "steam" | "gas" | "water";
};

export type Lamp = {
    at: Point3;
    /** 0..1 rgb */
    colour: Point3;
    /** metres it reaches */
    radius: number;
    /** only lit when it gets dark */
    night?: boolean;
    /** it dangles on a cord this long, `at` is where the cord is tied */
    cord?: number;
};

export type Spawn = { at: Point3; yaw: number };

export type Container = {
    /** middle of its floor */
    at: Point3;
    /** 40 or 20 feet, or a 40 with both ends open */
    kind: "forty" | "twenty" | "tunnel";
    /** doors toward the bow */
    turned: boolean;
    colour: string;
    /** which line it belongs to, `LINES` */
    line: number;
};

/** A modelled thing standing around: the game loads `model`. */
export type Prop = { model: PropModel; at: Point3; yaw: number };
export type PropModel = "barrel-red" | "barrel-blue" | "barrel-rust" | "crate" | "ammo-crate" | "propane" | "gas-bottle" | "extinguisher" | "life-jacket" | "tool-chest" | "desk";

/** The map as data. Nothing in here draws, moves or makes noise. */
export type Ship = {
    size: Size;
    /** z of the ends */
    bow: number;
    stern: number;
    /** mouths of the ventilators, warm air comes out */
    vents: Point3[];
    mesh: Mesh;
    containers: Container[];
    props: Prop[];
    solids: Solid[];
    ladders: Ladder[];
    pipes: Pipe[];
    lamps: Lamp[];
    spawns: Spawn[];
    /** where guns lie, by gun id */
    guns: { gun: string; at: Point3 }[];
    /** top of the funnel, for smoke */
    funnel: Point3;
    /** the button for it on the bridge */
    horn: Point3;
    /** places on the bridge where the captain stands, and which way he looks */
    captain: Spawn[];
};
