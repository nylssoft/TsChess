import { chess } from "./Game.js";
import { utils } from "./Platform";

async function start(): Promise<void> {
    try {
        await utils.set_locale();
        await chess.loadFigureImages();
        chess.renderInit();
        void chess.pollState();
        window.setInterval(chess.onTimer, 1000);
        window.addEventListener("resize", chess.onResize);
    } catch (error) {
        console.error("Chess initialization failed:", error);
        const message = document.createElement("p");
        message.className = "alert alert-danger m-3";
        message.setAttribute("role", "alert");
        message.textContent = `Chess could not start: ${String(error)}`;
        document.body.appendChild(message);
    }
}

void start();
