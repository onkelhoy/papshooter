import { roomAt } from "@web-shooter/ship";

import type { Sound } from "./sound";

/** Every so often the ship works in the swell: a long groan, a dull knock. Far off and low, more below than on deck. */
export class HullSounds {
    private wait = 12;

    constructor(private readonly sound: Sound) { }

    update(dt: number, eye: ArrayLike<number>) {
        if ((this.wait -= dt) > 0) return;
        this.wait = 18 + Math.random() * 32;
        const room = roomAt(eye[0], eye[1], eye[2]), below = room === 1 || room === 2, pick = Math.random();
        const id = pick < .7 ? `groan-${1 + Math.floor(Math.random() * 3)}` : "knock", angle = Math.random() * Math.PI * 2;
        this.sound.at(id, [eye[0] + Math.cos(angle) * 9, eye[1] - 3, eye[2] + Math.sin(angle) * 16], { volume: (below ? .5 : room ? .26 : .18) * (id === "knock" ? .7 : 1), near: 9, rate: .9 + Math.random() * .15 });
    }
}
