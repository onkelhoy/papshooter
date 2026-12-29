/** What a surface is made of. It travels in the alpha of a vertex colour, `#rrggbb` alone is paint. */
export const MATERIALS = ["paint", "chequer", "wood", "bare", "plates", "glow", "glass", "hull", "container", "rubber", "screen"] as const;
export type Material = typeof MATERIALS[number];

/** `colour` made of `material`. */
export const of = (material: Material, colour: string) => colour + (255 - MATERIALS.indexOf(material) * 16).toString(16).padStart(2, "0");
