import { start } from "@web-shooter/game";

try
{
    // in the console: game.player.mover.place([0, 6, -46])
    window.game = await start("canvas");
}
catch (error)
{
    console.error(error);
    document.body.insertAdjacentHTML("beforeend", `<p class="failed"></p>`);
    document.querySelector(".failed").textContent = error.message;
}
