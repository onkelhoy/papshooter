export type Graphics = "low" | "medium" | "high";
export type Settings = {
    name: string;
    /** times the normal speed of the mouse, or of a thumb that looks */
    mouse: number;
    /** 0..1 */
    volume: number;
    graphics: Graphics;
    /** where the touch buttons are, in percent of the screen */
    layout: Record<string, { x: number; y: number }>;
};

const KEY = "papshooter:settings";
const NAMES = ["Bosun", "Stoker", "Deckhand", "Helmsman", "Greaser", "Lookout", "Rigger", "Cook"];

/** Kept on this device. */
export function loadSettings(): Settings {
    const fresh: Settings = { name: NAMES[Math.floor(Math.random() * NAMES.length)], mouse: 1, volume: .8, graphics: "high", layout: {} };
    try { return { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; }
    catch { return fresh; }
}

export function saveSettings(settings: Settings) {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); }
    catch { /* private mode: it's only for now then */ }
}
