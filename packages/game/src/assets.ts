import { MeshBuilder, rig, sample, type GLTFAnimation, type Rig } from "@papit/game-mesh";
import { loadSkinned, loadStill, Model, type Maps } from "@web-shooter/renderer";
import { ball, of, tube, type PropModel } from "@web-shooter/ship";
import { GUNS } from "@web-shooter/weapons";

import { loadCaptain } from "./captain";
import { loadSoldier, type SoldierAsset } from "./soldier";

type Point = [number, number, number];

/** Where things are on a gun, in its own space (muzzle toward -z). From polywar's weapon.json. */
export type GunPoints = { muzzle: Point; sight: Point; grip: Point; fore: Point; eject: Point };

const POINTS: Record<string, GunPoints> = {
    "stg-44": { muzzle: [0, .0904, -.4703], sight: [0, .163, -.019], grip: [0, .0421, .2003], fore: [0, .0757, -.1297], eject: [.0123, .127, .0703] },
    "ithaca-m37": { muzzle: [0, .0701, -.5], sight: [0, .096, -.035], grip: [0, .0169, .23], fore: [0, .0263, -.16], eject: [.012, .06, .06] },
    "m1911": { muzzle: [0, .0569, -.1015], sight: [0, .079, .07], grip: [0, -.0132, .0428], fore: [.0, -.03, .03], eject: [0, .0572, .0505] },
};

export type GunAsset = { id: string; models: Model[]; hands: Model; points: GunPoints; size: Point; middle: Point };
export type SharkAsset = { models: Model[]; rig: Rig; swim: GLTFAnimation };
export type Assets = { guns: Record<string, GunAsset>; shark: SharkAsset; gull: { body: Model; wing: Model }; props: Record<PropModel, Model[]>; captain: Awaited<ReturnType<typeof loadCaptain>>; soldier: SoldierAsset };

/** Everything that comes from a file, or is built once. */
export async function loadAssets(): Promise<Assets> {
    const guns: Record<string, GunAsset> = {};
    const [shark, props, captain, soldier] = await Promise.all([
        loadSkinned("/models/shark.glb"),
        loadProps(),
        loadCaptain(),
        loadSoldier(),
        ...Object.keys(GUNS).map(async id => {
            const models = await loadStill(`/models/${id}.glb`, name => name === "round"), points = POINTS[id];
            guns[id] = { id, models, points, hands: hands(points, GUNS[id].kind === "pistol"), ...extent(models) };
        }),
    ]);
    return { guns, shark: { models: shark.models, rig: rig(shark.gltf), swim: shark.gltf.animations[0] }, gull: gull(), props, captain, soldier };
}

/** The scanned things, `props.json` says which file and pictures belong to each. */
async function loadProps() {
    const list: Record<string, { url: string; maps: Record<string, Maps> }> = await (await fetch("/models/props/props.json")).json();
    const entries = await Promise.all(Object.entries(list).map(async ([id, { url, maps }]) => {
        const rooted = Object.fromEntries(Object.entries(maps).map(([key, urls]) => [key, urls.map(map => `/${map}`) as Maps]));
        // that file has two crates side by side
        const models = await loadStill(`${location.origin}/${url}`, name => id === "ammo-crate" && name.endsWith("_b"), rooted);
        if (id === "ammo-crate") for (const { mesh } of models) for (let i = 0; i < mesh.positions.length; i += 3) mesh.positions[i] += .5;
        return [id, models] as const;
    }));
    return Object.fromEntries(entries) as Record<PropModel, Model[]>;
}

/** Poses the shared shark rig at `time` and copies its joints out. */
export function poseShark({ rig, swim }: SharkAsset, time: number, out: Float32Array) {
    sample(swim, time, rig, true);
    rig.armature.update();
    out.set(rig.update());
}

function extent(models: Model[]) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const { mesh: { positions } } of models) for (let i = 0; i < positions.length; i++)
    {
        min[i % 3] = Math.min(min[i % 3], positions[i]);
        max[i % 3] = Math.max(max[i % 3], positions[i]);
    }
    return { size: min.map((low, k) => max[k] - low) as Point, middle: min.map((low, k) => (max[k] + low) / 2) as Point };
}

const SLEEVE = of("rubber", "#26364a"), CUFF = of("rubber", "#1a2533"), GLOVE = of("rubber", "#4a3a2c");

/** Leather gloves on the gun and the sleeves of a wool coat, going back to the shoulders. */
function hands({ grip, fore }: GunPoints, pistol: boolean) {
    const b = new MeshBuilder();
    const arm = (at: Point, shoulder: Point) => {
        const along = (t: number, side = 0): Point => [at[0] + (shoulder[0] - at[0]) * t + side, at[1] + (shoulder[1] - at[1]) * t, at[2] + (shoulder[2] - at[2]) * t];
        b.add(tube(GLOVE, along(-.04), along(.2), .03, .036, 20)).add(tube(CUFF, along(.16), along(.2), .036, .05, 24)).add(tube(CUFF, along(.2), along(.27), .05, .05, 24)).add(tube(SLEEVE, along(.27), along(1), .047, .07, 24));
    };
    const finger = (points: Point[], radius = .0105) => { for (let i = 1; i < points.length; i++) b.add(tube(GLOVE, points[i - 1], points[i], radius, radius, 10)).add(ball(GLOVE, points[i], [radius, radius, radius], 10)); };
    const [gx, gy, gz] = grip, [fx, fy, fz] = fore;
    // the right one round the grip, a finger at the trigger
    b.add(ball(GLOVE, [gx + .012, gy - .03, gz + .022], [.034, .048, .036], 20));
    for (let i = 0; i < 3; i++) finger([[gx + .03, gy - .012 - i * .021, gz + .01], [gx + .026, gy - .012 - i * .021, gz - .03], [gx - .012, gy - .014 - i * .021, gz - .04], [gx - .027, gy - .016 - i * .021, gz - .018]]);
    finger([[gx + .028, gy + .012, gz + .008], [gx + .024, gy + .02, gz - .045], [gx + .004, gy + .02, gz - .062]], .0095);
    finger([[gx, gy + .01, gz + .04], [gx - .026, gy + .012, gz + .016], [gx - .025, gy + .014, gz - .022]], .012);
    arm([gx + .012, gy - .045, gz + .055], [gx + .17, gy - .27, gz + .6]);
    // the left one under the barrel, or wrapped round the other
    if (pistol)
    {
        b.add(ball(GLOVE, [gx - .024, gy - .045, gz + .008], [.026, .042, .036], 18));
        for (let i = 0; i < 3; i++) finger([[gx - .032, gy - .024 - i * .021, gz - .01], [gx - .012, gy - .026 - i * .021, gz - .052], [gx + .03, gy - .026 - i * .021, gz - .044]], .011);
        arm([gx - .03, gy - .06, gz + .045], [gx - .34, gy - .3, gz + .5]);
    }
    else
    {
        b.add(ball(GLOVE, [fx - .008, fy - .032, fz], [.034, .02, .048], 20));
        for (let i = 0; i < 4; i++) finger([[fx + .012, fy - .038, fz - .036 + i * .023], [fx + .034, fy - .016, fz - .038 + i * .023], [fx + .032, fy + .012, fz - .036 + i * .023]], .0105);
        finger([[fx - .024, fy - .03, fz + .03], [fx - .035, fy - .004, fz + .012], [fx - .032, fy + .014, fz - .012]], .012);
        arm([fx - .016, fy - .05, fz + .04], [fx - .32, fy - .32, fz + .56]);
    }
    return new Model(b.build());
}

/** A herring gull, looking along +z, one wing (the other is mirrored by turning it round). */
function gull() {
    const white = "#e4e8e8", grey = "#8b979d", black = "#23282b";
    const body = new MeshBuilder()
        .sphere(white, { at: [0, 0, 0], scale: [.11, .1, .27] }, 1)
        .sphere(white, { at: [0, .05, .27], scale: [.07, .07, .085] }, 1)
        .cone("#d8a032", { at: [0, .045, .33], pitch: Math.PI / 2, scale: [.022, .1, .022] }, 5)
        .box(grey, { at: [0, .06, -.05], scale: [.14, .06, .34] })
        .box(white, { at: [0, 0, -.32], scale: [.12, .02, .16] })
        .build();
    const wing = new MeshBuilder();
    const both = (a: Point, c: Point, d: Point, e: Point, colour: string) => { wing.quad(a, c, d, e, colour).quad(e, d, c, a, white); };
    both([.05, .03, .12], [.42, .09, .15], [.42, .09, -.06], [.05, .03, -.1], grey);
    both([.42, .09, .15], [.78, .04, .03], [.74, .04, -.08], [.42, .09, -.06], grey);
    both([.78, .04, .03], [.92, .02, -.07], [.88, .02, -.11], [.74, .04, -.08], black);
    return { body: new Model(body), wing: new Model(wing.build()) };
}
