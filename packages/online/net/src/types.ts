export type Point = [number, number, number];
/** How long the ship is. */
export type Size = "s" | "m" | "l";
/** The `gun` of a death by falling. */
export const FALL = "fall";
/** Everyone for themselves, or red against blue. */
export type Mode = "free" | "teams";

export type Score = { id: string; name: string; team: 0 | 1; kills: number; deaths: number };

/** The round as the host keeps it, everyone has a copy so the next in line can go on with it. */
export type Round = { number: number; mode: Mode; /** seconds */ left: number; /** the score is shown, a new one starts after `left` */ over: boolean; hour: number; size: Size; scores: Score[] };

/** Where someone is, many times a second. */
export type Pose = { at: Point; yaw: number; pitch: number; crouching: boolean; dead: boolean; swimming: boolean; grounded: boolean; aiming: boolean; gun: string | null; /** seconds on the sender's clock */ time: number };

export type Shot = { gun: string; ends: Point[] };
export type Hit = { damage: number; head: boolean; gun: string };
export type Death = { by: string | null; gun: string | null; head: boolean };
export type Mutiny = { gun: string; head: boolean };
export type Thrown = { id: string; gun: string; rounds: number; at: Point; velocity: Point; yaw: number; spin: Point };
