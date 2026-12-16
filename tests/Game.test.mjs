import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let server;
let chess;
let utils;
let translate;

class Element {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.listeners = {};
        this.style = {};
        this.classList = { toggle() {} };
        this.value = "";
    }
    appendChild(child) {
        this.children.push(child);
        if (this.tagName === "select" && this.children.length === 1) this.value = child.value;
        return child;
    }
    replaceChildren() { this.children = []; }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    focus() {}
    getContext() { return new Proxy({}, { get: () => () => {} }); }
    fire(name, event = {}) { this.listeners[name]?.(event); }
}

function find(node, predicate) {
    if (predicate(node)) return node;
    for (const child of node.children) {
        const found = find(child, predicate);
        if (found) return found;
    }
}

function storage() {
    const values = new Map();
    return {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: key => values.delete(key),
    };
}

before(async () => {
    server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
    ({ chess } = await server.ssrLoadModule("/Game.js"));
    ({ utils, _T: translate } = await server.ssrLoadModule("/Platform.ts"));
});

after(async () => {
    await server.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.Image;
});

beforeEach(() => {
    const body = new Element("body");
    globalThis.document = {
        body,
        documentElement: {},
        createElement: tag => new Element(tag),
        getElementById: id => find(body, element => element.id === id),
    };
    let url = new URL("http://localhost:8080/chess/");
    const location = {
        get href() { return url.href; },
        set href(value) { url = new URL(value, url); },
        get search() { return url.search; },
        set search(value) { url.search = value; },
        get pathname() { return url.pathname; },
        get origin() { return url.origin; },
    };
    globalThis.window = {
        localStorage: storage(),
        sessionStorage: storage(),
        location,
        history: { replaceState: (_state, _title, value) => { location.href = value; } },
        matchMedia: () => ({ matches: false }),
        innerWidth: 1000,
        innerHeight: 800,
        requestAnimationFrame() {},
    };
});

test("login, computer setup and a move use the chess API and ticket", t => {
    const requests = [];
    const user = { name: "Alice", startGameConfirmed: false };
    let stage = "login";
    const board = {
        gameStarted: true, gameOver: false, whitePlayer: "Alice", blackPlayer: "Computer",
        currentColor: "W", lastMoves: [], figures: [
            { type: "P", color: "W", row: 1, column: 0, moves: [{ row: 2, column: 0 }] },
        ],
    };
    t.mock.method(utils, "fetch_photo", () => {});
    t.mock.method(utils, "fetch_api_call", (url, init, resolve) => {
        requests.push({ url, init });
        if (url === "/api/chess/model") {
            resolve({
                state: { state: 1, whiteClock: 60000, blackClock: 60000 },
                allUsers: stage === "login" ? [] : [user],
                currentUser: stage === "login" ? null : user,
                board: stage === "playing" ? board : null,
                canPlayAgainstComputer: true,
                isComputerGame: stage === "setup" || stage === "playing",
                chessEngineNames: ["engine"],
            });
        } else if (url === "/api/chess/login") {
            stage = "waiting";
            resolve({ state: 2, ticket: "ticket-123" });
        } else if (url === "/api/chess/computergame") {
            stage = "setup";
            resolve(3);
        } else if (url === "/api/chess/newgame") {
            stage = "playing";
            resolve(4);
        } else if (url === "/api/chess/place") {
            resolve(5);
        } else {
            assert.fail(`Unexpected request: ${url}`);
        }
    });

    chess.renderInit();
    document.getElementById("username-id").value = "Alice";
    find(document.body, element => element.textContent === "BUTTON_LOGIN").fire("click");
    assert.equal(window.localStorage.getItem("chessticket"), "ticket-123");
    find(document.body, element => element.textContent === "BUTTON_START_COMPUTER_GAME").fire("click");
    find(document.body, element => element.textContent === "BUTTON_START_COMPUTER_GAME").fire("click");
    const start = requests.find(request => request.url === "/api/chess/newgame");
    assert.equal(start.init.headers.ticket, "ticket-123");
    assert.deepEqual(JSON.parse(start.init.body), { MyColor: "W", GameOption: "chess60", Level: 1, ChessEngineName: "engine" });

    const canvas = find(document.body, element => element.tagName === "canvas");
    canvas.fire("mousedown", { offsetX: 10, offsetY: 455 });
    canvas.fire("mouseup", { offsetX: 10, offsetY: 385 });
    const move = requests.find(request => request.url === "/api/chess/place");
    assert.equal(move.init.headers.ticket, "ticket-123");
    assert.deepEqual(JSON.parse(move.init.body), { FromRow: 1, FromColumn: 0, ToRow: 2, ToColumn: 0 });
});

test("authentication-required login opens the portal in the same tab", t => {
    const requestedName = "Alice &+?#";
    t.mock.method(utils, "fetch_api_call", (url, _init, resolve) => {
        if (url === "/api/chess/model") resolve({ state: { state: 1 }, allUsers: [], currentUser: null });
        else if (url === "/api/chess/login") resolve({ state: 2, isAuthenticationRequired: true });
        else assert.fail(`Unexpected request: ${url}`);
    });
    chess.renderInit();
    document.getElementById("username-id").value = ` ${requestedName} `;
    find(document.body, element => element.textContent === "BUTTON_LOGIN").fire("click");
    assert.equal(window.location.pathname, "/desktop/");
    const params = new URLSearchParams(window.location.search);
    assert.equal(params.get("return"), "chess");
    assert.equal(params.get("username"), requestedName);
    assert.equal(window.sessionStorage.getItem("chess-portal-login-name"), requestedName);
    assert.equal(window.localStorage.getItem("chessticket"), null);
});

test("guest view does not reuse or clear a player's saved ticket", t => {
    window.location.search = "?guest";
    window.localStorage.setItem("chessticket", "player-ticket");
    t.mock.method(utils, "fetch_api_call", (url, init, resolve) => {
        assert.equal(url, "/api/chess/model");
        assert.equal(init.headers.ticket, undefined);
        resolve({ state: { state: 1 }, allUsers: [], board: null });
    });
    chess.renderInit();
    assert.equal(window.localStorage.getItem("chessticket"), "player-ticket");
    assert.ok(find(document.body, element => element.textContent === "INFO_NO_RUNNING_GAME"));
});

test("piece image loading reports failures", async () => {
    globalThis.Image = class {
        set src(_value) { queueMicrotask(() => this.onerror()); }
    };
    await assert.rejects(chess.loadFigureImages(), /Could not load chess piece image/);
});

test("loads the saved language and formats translations", async t => {
    window.localStorage.setItem("locale", "de-DE");
    const urls = [];
    t.mock.method(globalThis, "fetch", async url => {
        urls.push(url);
        return Response.json(urls.length === 1 ? "/locale/de.json" : { TURN: "Am Zug: {0}" });
    });
    await utils.set_locale();
    assert.deepEqual(urls, ["/api/pwdman/locale/url/de-DE", "http://localhost:8080/locale/de.json"]);
    assert.equal(translate("TURN", "Computer"), "Am Zug: Computer");
    assert.equal(document.documentElement.lang, "de-DE");
});

test("reports API errors to the caller", async t => {
    t.mock.method(globalThis, "fetch", async () => new Response("Unavailable", { status: 503, statusText: "Unavailable" }));
    t.mock.method(console, "error", () => {});
    const message = await new Promise(resolve => utils.fetch_api_call("api/chess/model", undefined, () => resolve("unexpected success"), resolve));
    assert.equal(message, "503 Unavailable");
});

test("portal return verifies the account before joining and surfaces failed joins", t => {
    t.mock.method(utils, "get_locale", () => "en");
    window.sessionStorage.setItem("pwdman-state", JSON.stringify({ token: "portal-token", requiresPass2: false }));
    let user = { name: "alice" };
    let loginResult = { state: 2, ticket: "game-ticket" };
    let loginError;
    let boardFull = false;
    const requests = [];
    t.mock.method(utils, "fetch_photo", () => {});
    t.mock.method(utils, "fetch_api_call", (url, init, resolve, reject) => {
        requests.push({ url, init });
        if (url === "/api/pwdman/user") resolve(user);
        else if (url === "/api/chess/login") {
            if (loginError) reject(loginError);
            else resolve(loginResult);
        } else if (url === "/api/chess/model") {
            const joined = init.headers.ticket;
            resolve({
                state: { state: 1 }, isBoardFull: boardFull,
                allUsers: boardFull ? [{ name: "Bob" }, { name: "Other" }] : joined ? [user] : [],
                currentUser: joined ? user : null,
            });
        } else assert.fail(`Unexpected request: ${url}`);
    });
    const returnFromPortal = () => {
        window.sessionStorage.setItem("chess-portal-login-name", "Alice");
        window.location.href = "/chess/?portal-login=1";
        chess.renderInit();
        assert.equal(window.location.search, "");
        assert.equal(window.sessionStorage.getItem("chess-portal-login-name"), null);
    };

    returnFromPortal();
    const login = requests.find(request => request.url === "/api/chess/login");
    assert.equal(JSON.parse(login.init.body), "Alice");
    assert.equal(login.init.headers.token, "portal-token");
    assert.equal(window.sessionStorage.getItem("chessticket"), "game-ticket");

    window.sessionStorage.removeItem("chessticket");
    window.localStorage.setItem("chessticket", "other-ticket");
    user = { name: "Bob" };
    boardFull = true;
    const count = requests.filter(request => request.url === "/api/chess/login").length;
    returnFromPortal();
    assert.equal(requests.filter(request => request.url === "/api/chess/login").length, count);
    assert.equal(requests.at(-1).init.headers.ticket, undefined);
    assert.match(document.getElementById("login-error-id").textContent, /different account/);

    boardFull = false;
    user = { name: "Alice" };
    loginError = "Board unavailable";
    returnFromPortal();
    assert.equal(document.getElementById("login-error-id").textContent, "Board unavailable");

    loginError = undefined;
    loginResult = { state: 3, isAuthenticationRequired: true };
    returnFromPortal();
    assert.match(document.getElementById("login-error-id").textContent, /Could not join/);
    assert.equal(window.location.pathname, "/chess/");

    window.sessionStorage.removeItem("pwdman-state");
    returnFromPortal();
    assert.match(document.getElementById("login-error-id").textContent, /not completed/);
});
