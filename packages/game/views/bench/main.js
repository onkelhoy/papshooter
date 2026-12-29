// Measures what a frame costs at a few places, without the browser's frame limit.
// `?send=http://localhost:4300` posts the result, `?size=2560x1440` sets the canvas in real pixels.
import { start } from "@web-shooter/game";

const query = new URLSearchParams(location.search), wait = ms => new Promise(done => setTimeout(done, ms));
const PLACES = {
    bridge: [[-7, 27.2, 5], .15, -.25], passage: [[14, 9, -38], Math.PI + .1, .05], hold: [[-1.5, 1.2, -34], Math.PI * .95, .12],
    engine: [[7.4, 1.2, 9], Math.PI + .35, .05], bow: [[.7, 15, -74.5], Math.PI, 0],
};
const report = { agent: navigator.userAgent.replace(/.*(Version|Chrome)/, "$1"), ratio: devicePixelRatio, window: [innerWidth, innerHeight] };

try
{
    const canvas = document.querySelector("canvas"), size = query.get("size")?.split("x").map(Number);
    const game = await start("canvas"), { player, parts: { stage, controls } } = game, { engine } = game, layer = engine.layers.main;
    if (game.sharpness && !query.has("adapt")) game.sharpness.update = () => { };
    // after the game picked its own size
    if (size) { canvas.style.transform = "none"; canvas.style.width = `${size[0] / devicePixelRatio}px`; canvas.style.height = `${size[1] / devicePixelRatio}px`; }
    window.game = game;
    // on board, no menu
    game.aboard = game.menu.hidden = true;
    player.spawn(0);
    await wait(1500);

    // on animation frames, as the player gets it
    let frames = 0, from = performance.now();
    while (performance.now() - from < 2000) { await new Promise(requestAnimationFrame); frames++; }
    report.shown = +(frames / (performance.now() - from) * 1000).toFixed(1);
    report.canvas = [canvas.width, canvas.height];

    engine.stop();
    const run = async count => {
        let cpu = 0;
        const from = performance.now();
        for (let i = 0; i < count; i++)
        {
            const begin = performance.now();
            game.update(1 / 60); stage.update(1 / 60);
            const middle = performance.now();
            stage.render(layer); layer.submit();
            const end = performance.now();
            cpu += end - begin; run.update += middle - begin;
            await layer.device.queue.onSubmittedWorkDone();
        }
        return { ms: +((performance.now() - from) / count).toFixed(2), cpu: +(cpu / count).toFixed(2) };
    };
    run.update = 0;
    for (const [name, [at, yaw, pitch]] of Object.entries(PLACES))
    {
        player.mover.place(at); controls.yaw = yaw; controls.pitch = pitch;
        await run(6);
        report[name] = await run(40);
    }
    if (query.has("extra")) report.extra = await new Function("game", "run", "layer", "PLACES", `return (async()=>{${await (await fetch(query.get("send") + "/extra")).text()}})()`)(game, run, layer, PLACES);
}
catch (error) { report.error = String(error?.stack ?? error); }

const text = JSON.stringify(report, null, 1);
console.log(text);
document.title = "bench done";
if (query.has("send")) await fetch(query.get("send"), { method: "POST", body: text }).catch(() => { });
