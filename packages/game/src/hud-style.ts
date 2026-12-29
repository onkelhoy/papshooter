export const CSS = /* css */ `
:host { position: fixed; inset: 0; pointer-events: none; font: 500 1rem/1.3 "Avenir Next", system-ui, sans-serif; color: #eef3f4; user-select: none; }
[hidden] { display: none !important; }
p, h1, dl, dd { margin: 0; }
.under, .hurt, .dead { position: absolute; inset: 0; }
.under { background: radial-gradient(circle at 50% 45%, transparent 30%, #04181d88 100%); }
.hurt { opacity: 0; background: radial-gradient(circle, #7a0c0c33 10%, #5c0505e6 95%); }
.dead { background: #14080a; opacity: 0; transition: opacity .25s; }
.dead.on { opacity: .94; transition: opacity 1.3s .3s; }
.cross { --gap: 6px; position: absolute; left: 50%; top: 50%; }
.cross i { position: absolute; background: #f3f7f7; box-shadow: 0 0 0 1px #0a141880; }
.cross i:nth-child(-n + 2) { width: 9px; height: 2px; top: -1px; }
.cross i:nth-child(n + 3) { width: 2px; height: 9px; left: -1px; }
.cross i:nth-child(1) { right: var(--gap); } .cross i:nth-child(2) { left: var(--gap); }
.cross i:nth-child(3) { bottom: var(--gap); } .cross i:nth-child(4) { top: var(--gap); }
.prompt { position: absolute; left: 0; right: 0; top: 58%; text-align: center; text-shadow: 0 1px 3px #000a; }
.clock { position: absolute; right: 32px; top: 24px; font-variant-numeric: tabular-nums; opacity: .8; text-shadow: 0 1px 4px #0009; }
.said { position: absolute; left: 10%; right: 10%; bottom: 17%; text-align: center; font-size: 1.15rem; text-shadow: 0 1px 4px #000c; opacity: 0; transition: opacity .4s; }
.said.on { opacity: 1; }
.health, .ammo, .slots { position: absolute; bottom: 28px; text-shadow: 0 1px 4px #0009; }
.health { left: 32px; display: flex; align-items: center; gap: 12px; }
.health b, .ammo b { font-size: 2.1rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.health span { width: 140px; height: 4px; background: #0a141866; }
.health i { display: block; height: 100%; background: currentColor; transition: width .2s; }
.low { color: #ff9d86; }
.ammo { right: 32px; text-align: right; }
.ammo small { font-size: 1.05rem; opacity: .75; margin-left: 4px; }
.ammo em { display: block; font-style: normal; font-size: .9rem; opacity: .85; }
.slots { right: 32px; bottom: 112px; display: grid; justify-items: end; gap: 3px; font-size: .85rem; }
.slots span { opacity: .6; } .slots .active { opacity: 1; font-weight: 700; } .slots .empty { opacity: .3; }
.who { position: absolute; left: 0; right: 0; top: 53%; text-align: center; font-size: .9rem; text-shadow: 0 1px 3px #000a; }
.cross.hit::after { content: ""; position: absolute; left: -11px; top: -11px; width: 22px; height: 22px; opacity: 0; animation: hit .28s; background: linear-gradient(45deg, transparent 47%, #fff 47% 53%, transparent 53%), linear-gradient(-45deg, transparent 47%, #fff 47% 53%, transparent 53%); }
@keyframes hit { from { opacity: 1; } to { opacity: 0; } }
.feed { position: absolute; left: 32px; top: 24px; display: grid; gap: 4px; font-size: .9rem; text-shadow: 0 1px 3px #000a; white-space: pre; }
.feed .mine { font-weight: 700; color: #ffd98a; }
.tally { position: absolute; left: 50%; top: 20px; transform: translateX(-50%); display: grid; grid-template-columns: 1fr auto 1fr; gap: 14px; align-items: baseline; text-shadow: 0 1px 4px #0009; font-variant-numeric: tabular-nums; }
.tally b { font-size: 1.6rem; } .tally b:first-child { text-align: right; }
.tally.teams b:first-child, .board .red td:first-child { color: #ff9c8d; } .tally.teams b:last-child, .board .blue td:first-child { color: #9cc5ff; }
.board { position: absolute; left: 50%; top: 16%; transform: translateX(-50%); width: min(30rem, 86vw); padding: 18px 24px; border-spacing: 0 6px; background: #14212ae6; border-radius: 6px; font-variant-numeric: tabular-nums; }
.board caption { font-size: 1.6rem; font-weight: 700; padding: 0 0 10px; text-align: left; text-shadow: 0 1px 4px #0009; }
.board th { font-weight: 500; opacity: .8; } .board th, .board td { text-align: right; } .board td:first-child { text-align: left; } .board .me { font-weight: 700; }
@media (pointer: coarse) { .slots { display: none; } .health, .ammo { bottom: max(14px, env(safe-area-inset-bottom)); } .health { left: max(24px, env(safe-area-inset-left)); } .ammo { right: 42%; } .clock { top: auto; bottom: 14px; right: 24px; font-size: .85rem; } .feed { font-size: .8rem; left: max(24px, env(safe-area-inset-left)); } }
`;
