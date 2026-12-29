import { Menu } from "./component";

export * from "./component";
export * from "./settings";

if (!customElements.get("ws-menu")) customElements.define("ws-menu", Menu);
