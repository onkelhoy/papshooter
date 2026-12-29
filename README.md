# papshooter

A fast shooter in the browser on one big cargo ship in the misty North Sea. WebGPU, built on [papit](https://github.com/onkelhoy/papit).

**Play: https://onkelhoy.github.io/papshooter/** (needs a browser with WebGPU: Safari 26+, Chrome, Edge)

## Packages

| package | what |
| --- | --- |
| `packages/game` | the game: player, guns, HUD, sound, the page |
| `packages/world/ship` | the ship: hull, holds, house, containers, lamps |
| `packages/render/renderer` | drawing: light, mist, sea, surfaces |
| `packages/gameplay/*` | mover, weapons, sharks |

## Commands

```bash
npm install
npm run build
npm start --workspace=@web-shooter/game   # dev server
npm run pages                             # the site, into docs/
```

`packages/game/views/bench` measures how long a frame takes. The site goes online on every push to `main`.

Where models, sounds and textures come from: [CREDITS](packages/game/asset/CREDITS.md).
