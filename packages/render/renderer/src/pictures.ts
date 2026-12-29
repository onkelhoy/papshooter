type Context = OffscreenCanvasRenderingContext2D;
type Draw = (c: Context, random: () => number) => void;

const SANS = "'Avenir Next', 'Helvetica Neue', Arial, sans-serif", MONO = "Menlo, 'Courier New', monospace";
const text = (c: Context, value: string, x: number, y: number, size: number, colour: string, font = MONO, weight = 600, align: CanvasTextAlign = "left") => {
    c.fillStyle = colour; c.font = `${weight} ${size}px ${font}`; c.textAlign = align; c.fillText(value, x, y);
};
const line = (c: Context, points: number[][], colour: string, width = 3) => {
    c.strokeStyle = colour; c.lineWidth = width; c.beginPath();
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.stroke();
};
const fill = (c: Context, colour: string) => { c.fillStyle = colour; c.fillRect(0, 0, 512, 512); };
const sign = (c: Context, colour: string, title: string, below: string) => {
    fill(c, "#f1f1ea"); c.fillStyle = colour; c.fillRect(14, 14, 484, 484);
    text(c, title, 256, 270, title.length > 8 ? 78 : 104, "#f6f6f0", SANS, 800, "center"); text(c, below, 256, 400, 80, "#f6f6f0", SANS, 700, "center");
};

/** Sixteen drawings on one sheet, four by four. The first eight are screens, they shine. */
const PICTURES: Draw[] = [
    // radar, the sweep is the shader's
    c => {
        fill(c, "#04160f");
        for (const r of [60, 120, 180, 240]) { c.strokeStyle = "#1f7a4c"; c.lineWidth = 2; c.beginPath(); c.arc(256, 256, r, 0, 7); c.stroke(); }
        line(c, [[256, 16], [256, 496]], "#1f7a4c", 2); line(c, [[16, 256], [496, 256]], "#1f7a4c", 2);
        c.fillStyle = "#5fe59a"; for (const [x, y, r] of [[330, 150, 9], [170, 330, 7], [390, 300, 6], [210, 120, 5]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
        c.fillStyle = "#2f9c62"; c.beginPath(); c.moveTo(30, 30); c.bezierCurveTo(140, 60, 90, 150, 40, 210); c.lineTo(16, 210); c.lineTo(16, 30); c.fill();
        text(c, "RNG 6 NM", 20, 494, 24, "#7ff0b0"); text(c, "HDG 342", 390, 494, 24, "#7ff0b0"); 
    },
    // sea chart
    (c, random) => {
        fill(c, "#12324a");
        for (let i = 0; i < 7; i++) { c.strokeStyle = `rgba(120,180,210,${.2 + i * .06})`; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 120 + i * 52); c.bezierCurveTo(150, 60 + i * 60, 300, 230 + i * 34, 512, 90 + i * 58); c.stroke(); }
        c.fillStyle = "#c9b27a"; c.beginPath(); c.moveTo(512, 0); c.lineTo(330, 0); c.bezierCurveTo(360, 90, 440, 110, 512, 190); c.fill();
        line(c, [[70, 470], [190, 330], [260, 210], [300, 60]], "#ff6f91", 5);
        for (let i = 0; i < 26; i++) text(c, String(20 + Math.floor(random() * 90)), 30 + random() * 420, 40 + random() * 440, 17, "#8fb9cf");
        c.fillStyle = "#fff"; c.beginPath(); c.moveTo(232, 262); c.lineTo(250, 220); c.lineTo(262, 266); c.fill();
    },
    // engine
    (c, random) => {
        fill(c, "#0e1d26"); text(c, "MAIN ENGINE", 24, 48, 32, "#d9e6ea", SANS, 700);
        for (let i = 0; i < 8; i++) { const h = 170 + random() * 110; c.fillStyle = "#1c3644"; c.fillRect(30 + i * 58, 90, 40, 310); c.fillStyle = i === 5 ? "#e8a33a" : "#3fbf8a"; c.fillRect(30 + i * 58, 400 - h, 40, h); text(c, String(i + 1), 42 + i * 58, 430, 24, "#8fb0bd"); }
        text(c, "74 RPM", 24, 488, 38, "#7ff0b0"); text(c, "82 C", 380, 488, 38, "#e8a33a");
    },
    // log
    c => {
        fill(c, "#0a1210"); ["07:12 BILGE PUMP 2 START", "07:14 BILGE PUMP 2 STOP", "07:31 FOG SIGNAL AUTO", "07:40 WIND NW 6 M/S", "07:52 REEFER 0417 -18 C", "08:00 WATCH RELIEVED", "08:06 GAS LINE P 4.1 BAR", "08:07 GAS LINE S 4.0 BAR", "08:15 CPA 1.2 NM", "08:21 SHARKS PORT SIDE", ">"].forEach((row, i) => text(c, row, 20, 52 + i * 43, 29, i === 9 ? "#ffb454" : "#6fe3a0", MONO, 500));
    },
    // cameras
    c => {
        fill(c, "#0c0f10");
        [["CAM 1 HOLD", "#4d5b5a"], ["CAM 2 ENGINE", "#5a6257"], ["CAM 3 PASSAGE", "#4c555c"], ["CAM 4 BOW", "#6b767c"]].forEach(([name, colour], i) => {
            const x = i % 2 * 256 + 6, y = Math.floor(i / 2) * 256 + 6, g = c.createLinearGradient(0, y, 0, y + 244); g.addColorStop(0, "#1a2022"); g.addColorStop(1, colour);
            c.fillStyle = g; c.fillRect(x, y, 244, 244);
            line(c, [[x, y + 244], [x + 100, y + 110], [x + 144, y + 110], [x + 244, y + 244]], "#1d2426", 4); line(c, [[x, y], [x + 100, y + 80], [x + 144, y + 80], [x + 244, y]], "#1d2426", 4); c.strokeRect(x + 100, y + 80, 44, 30);
            text(c, name, x + 10, y + 26, 20, "#e8eeee");
        });
    },
    // cargo plan
    (c, random) => {
        fill(c, "#dfe6e6"); text(c, "BAY PLAN 14-26", 20, 44, 32, "#22333c", SANS, 700);
        for (let x = 0; x < 12; x++) for (let y = 0; y < 9; y++) { if (y < 2 + Math.abs(x - 5.5) * .5) continue; c.fillStyle = ["#a3172f", "#7d1f2b", "#17406e", "#1f86b3", "#b9c1c4", "#c2264f"][Math.floor(random() * 6)]; c.fillRect(22 + x * 39, 70 + y * 46, 36, 43); }
    },
    // alarms
    c => {
        fill(c, "#101820"); text(c, "ALARMS", 20, 48, 34, "#e9eff2", SANS, 700);
        ["FIRE ZONE 1", "FIRE ZONE 2", "BILGE LEVEL", "STEERING", "GAS DETECT", "LUBE OIL", "GENERATOR 3", "HATCH OPEN"].forEach((name, i) => { c.fillStyle = i === 7 ? "#e8a33a" : i === 6 ? "#c33b2e" : "#1f5a41"; c.fillRect(20, 70 + i * 53, 472, 44); text(c, name, 36, 102 + i * 53, 27, "#f0f5f3", SANS, 600); });
    },
    // curves
    (c, random) => {
        fill(c, "#0f1a22"); for (let i = 1; i < 8; i++) { line(c, [[0, i * 64], [512, i * 64]], "#1d303c", 2); line(c, [[i * 64, 0], [i * 64, 512]], "#1d303c", 2); }
        for (const [colour, base] of [["#5fd3a0", 160], ["#e8a33a", 290], ["#6fb4e8", 400]] as const) { let y = base; line(c, Array.from({ length: 52 }, (_, i) => [i * 10, y += (random() - .5) * 34 + (base - y) * .16]), colour, 4); }
        text(c, "FUEL / SPEED / LOAD", 18, 494, 25, "#cfdde3");
    },
    // muster list
    (c, random) => {
        fill(c, "#f3f1e8"); c.fillStyle = "#b9402f"; c.fillRect(0, 0, 512, 92); text(c, "SAFETY FIRST", 256, 64, 56, "#fff", SANS, 800, "center");
        for (let i = 0; i < 11; i++) { c.fillStyle = "#39454a"; c.fillRect(34, 124 + i * 34, 60 + random() * 40, 11); c.fillRect(150, 124 + i * 34, 180 + random() * 140, 11); }
    },
    // dial
    c => {
        fill(c, "#93a19b"); c.fillStyle = "#23292c"; c.beginPath(); c.arc(256, 256, 236, 0, 7); c.fill(); c.fillStyle = "#f4f4ee"; c.beginPath(); c.arc(256, 256, 206, 0, 7); c.fill();
        for (let i = 0; i <= 20; i++) { const a = Math.PI * (.8 + i / 20 * 1.4), r = i % 5 ? 172 : 150; line(c, [[256 + Math.cos(a) * r, 256 + Math.sin(a) * r], [256 + Math.cos(a) * 192, 256 + Math.sin(a) * 192]], i > 15 ? "#c7281c" : "#22282b", i % 5 ? 5 : 10); }
        line(c, [[256, 256], [330, 128]], "#c7281c", 14); c.fillStyle = "#22282b"; c.beginPath(); c.arc(256, 256, 24, 0, 7); c.fill(); text(c, "BAR", 256, 380, 54, "#22282b", SANS, 700, "center");
    },
    // gas
    c => { fill(c, "#e9b31f"); c.strokeStyle = "#1c1f20"; c.lineWidth = 26; c.beginPath(); c.moveTo(256, 60); c.lineTo(466, 400); c.lineTo(46, 400); c.closePath(); c.stroke(); text(c, "!", 256, 356, 230, "#1c1f20", SANS, 800, "center"); text(c, "GAS UNDER PRESSURE", 256, 474, 42, "#1c1f20", SANS, 800, "center"); },
    c => sign(c, "#23507a", "ENGINE", "ROOM"),
    c => sign(c, "#2c7a4f", "BRIDGE", "UP"),
    c => sign(c, "#8a2f45", "CARGO", "HOLD"),
    // plan of the ship
    c => {
        fill(c, "#eef0ea"); text(c, "M/S PAPIT NORDSJÖN", 256, 74, 40, "#22333c", SANS, 700, "center");
        for (const y of [190, 370]) { c.strokeStyle = "#22333c"; c.lineWidth = 5; c.beginPath(); c.moveTo(480, y - 60); c.lineTo(120, y - 60); c.quadraticCurveTo(40, y - 50, 24, y); c.quadraticCurveTo(40, y + 50, 120, y + 60); c.lineTo(480, y + 60); c.closePath(); c.stroke(); for (let i = 0; i < 6; i++) { c.fillStyle = i === 4 ? "#d0a640" : "#a9c2cc"; c.fillRect(110 + i * 58, y - 42, 48, 84); } }
        c.fillStyle = "#c7281c"; c.beginPath(); c.arc(366, 190, 13, 0, 7); c.fill(); text(c, "YOU ARE HERE", 256, 482, 32, "#c7281c", SANS, 700, "center");
    },
    // the north sea
    c => {
        fill(c, "#a9cbd8"); c.fillStyle = "#e3d3a1"; c.strokeStyle = "#6f7d6a"; c.lineWidth = 4;
        for (const shape of [[[0, 60], [90, 40], [120, 140], [70, 220], [130, 300], [170, 420], [110, 512], [0, 512]], [[330, 0], [512, 0], [512, 200], [440, 220], [380, 150], [320, 90]], [[512, 512], [240, 512], [300, 450], [360, 430], [380, 330], [420, 300], [440, 380], [512, 360]]]) { c.beginPath(); shape.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); c.stroke(); }
        line(c, [[330, 430], [280, 330], [260, 200], [230, 0]], "#c7281c", 5); text(c, "NORTH SEA", 240, 290, 36, "#2b5468", SANS, 600, "center");
    },
];

export function drawPictures(size: number) {
    const canvas = new OffscreenCanvas(size, size), c = canvas.getContext("2d")!, cell = size / 4;
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    PICTURES.forEach((draw, i) => {
        c.save(); c.translate(i % 4 * cell, Math.floor(i / 4) * cell); c.beginPath(); c.rect(0, 0, cell, cell); c.clip(); c.scale(cell / 512, cell / 512);
        draw(c, random);
        c.restore();
    });
    return canvas;
}
