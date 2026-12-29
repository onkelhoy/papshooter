import type { Caliber, GunSpec } from "./types";

/** From polywar, only what our guns fire. */
export const CALIBERS: Record<string, Caliber> = {
    "792x33": { speed: 690, grams: 8, drag: .0016, life: 3, model: "792x33-kurz" },
    "45-acp": { speed: 260, grams: 15, drag: .0028, life: 3, model: "45-acp" },
    "12-gauge": { speed: 400, grams: 35, drag: .0060, life: 1.5, model: "12-gauge", pellets: 9, pelletSpread: .035 },
};

/**
 * The guns of this game: polywar's models, tuned for a fast arena. Straight from the hip when you stand still,
 * worse on the run, quick reloads.
 */
export const GUNS: Record<string, GunSpec> = {
    "stg-44": {
        name: "StG 44", model: "stg-44", caliber: "792x33", kind: "rifle", action: "auto", auto: true, magazine: 30, interval: .1, zero: 100,
        hip: .006, aimed: .002, moving: .03, bloom: .0055, settle: .05, kick: .014, climb: .007, side: .006, raise: .14, reload: 1.9, reloadEmpty: 2.3,
    },
    "ithaca-m37": {
        name: "Ithaca 37", model: "ithaca-m37", caliber: "12-gauge", kind: "rifle", action: "pump", auto: false, magazine: 6, interval: .72, zero: 25,
        hip: .008, aimed: .004, moving: .012, bloom: .01, settle: .05, kick: .07, climb: .02, side: .012, raise: .16, reload: 2.4, reloadEmpty: 2.8,
    },
    "m1911": {
        name: "M1911", model: "m1911", caliber: "45-acp", kind: "pistol", action: "pistol", auto: false, magazine: 8, interval: .13, zero: 25,
        hip: .005, aimed: .002, moving: .016, bloom: .012, settle: .07, kick: .03, climb: .01, side: .006, raise: .1, reload: 1.3, reloadEmpty: 1.5,
    },
};

/** Health one bullet (or one shotgun ball) takes up close. */
export const DAMAGE: Record<string, number> = { "stg-44": 30, "ithaca-m37": 14, "m1911": 34 };
