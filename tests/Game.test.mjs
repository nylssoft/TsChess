import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "vite";

let server;
let chess;
let utils;
let translate;
let timers;
let timerDelays;

class Element {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.listeners = {};
        this.style = {};
        this.className = "";
        this.clientWidth = 600;
        this.classList = { toggle: (name, force) => {
            const names = new Set(this.className.split(" ").filter(Boolean));
            if (force) names.add(name);
            else names.delete(name);
            this.className = [...names].join(" ");
        } };
        this.value = "";
    }
    appendChild(child) {
        this.children.push(child);
        child.parentElement = this;
        if (this.tagName === "select" && this.children.length === 1) this.value = child.value;
        return child;
    }
    replaceChildren() { this.children = []; }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    focus() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
    remove() { this.parentElement.children = this.parentElement.children.filter(child => child !== this); }
    setPointerCapture() {}
    getBoundingClientRect() { return { left: 20, top: 30, width: this.width / 2, height: this.height / 2 }; }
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
    server = await createServer({ server: { middlewareMode: true, hmr: { server: createHttpServer() } }, appType: "custom", optimizeDeps: { noDiscovery: true } });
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
    timers = new Map();
    timerDelays = new Map();
    let timerId = 0;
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
        setTimeout(handler, delay) {
            const id = ++timerId;
            timers.set(id, handler);
            timerDelays.set(id, delay);
            return id;
        },
        clearTimeout(id) { timers.delete(id); },
    };
});

function pointer(canvas, name, row, column, black = false, extra = {}) {
    const rect = canvas.getBoundingClientRect();
    const field = canvas.width / 8;
    canvas.fire(name, {
        currentTarget: canvas, isPrimary: true, button: 0, pointerId: 1,
        clientX: rect.left + (column + 0.5) * field / 2,
        clientY: rect.top + (black ? row + 0.5 : 7.5 - row) * field / 2,
        ...extra,
    });
}

test("registered user's header omits account name and photo while player photos remain", t => {
    const user = { name: "Alice", photo: "alice-photo.png" };
    window.sessionStorage.setItem("pwdman-state", JSON.stringify({ token: "token", requiresPass2: false }));
    t.mock.method(utils, "fetch_api_call", (url, _init, resolve) => {
        if (url === "/api/pwdman/user") resolve(user);
        else if (url === "/api/chess/model") resolve({
            state: { state: 1 }, allUsers: [{ name: "Bob" }], currentUser: null, isBoardFull: false,
        });
        else assert.fail(`Unexpected request: ${url}`);
    });
    const fetchPhoto = t.mock.method(utils, "fetch_photo", (name, resolve) => {
        assert.equal(name, "Bob");
        resolve("bob-photo.png");
    });

    chess.renderInit();
    assert.equal(find(document.body, e => e.tagName === "h1").textContent, translate("HEADER_CHESS"));
    assert.ok(find(document.body, e => e["aria-label"] === translate("BUTTON_HELP")));
    assert.equal(find(document.body, e => e.src === user.photo), undefined);
    document.getElementById("chess-mode-multiplayer").fire("click");
    assert.equal(fetchPhoto.mock.callCount(), 1);
    assert.ok(find(document.body, e => e.src === "bob-photo.png"));
    assert.equal(find(document.body, e => e.src === user.photo), undefined);
    find(document.body, e => e.textContent === translate("BUTTON_BACK")).fire("click");
    document.getElementById("chess-mode-computer").fire("click");
    assert.equal(find(document.body, e => e.tagName === "h1").textContent, translate("HEADER_CHESS"));
    assert.equal(find(document.body, e => e.src === user.photo), undefined);
    assert.ok(find(document.body, e => e["aria-label"] === translate("BUTTON_HELP")));
});

test("multiplayer login, setup and a scaled move use the chess API and ticket", t => {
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
                allUsers: stage === "login" ? [] : [user, { name: "Bob" }],
                currentUser: stage === "login" ? null : user,
                board: stage === "playing" ? board : null,
                canPlayAgainstComputer: true,
                isComputerGame: false,
                chessEngineNames: ["engine"],
            });
        } else if (url === "/api/chess/login") {
            stage = "setup";
            resolve({ state: 2, ticket: "ticket-123" });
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
    document.getElementById("chess-mode-multiplayer").fire("click");
    document.getElementById("username-id").value = "Alice";
    find(document.body, element => element.textContent === "BUTTON_LOGIN").fire("click");
    assert.equal(window.localStorage.getItem("chessticket"), "ticket-123");
    document.getElementById("mycolor").value = "W";
    document.getElementById("gameoption").value = "chess30";
    find(document.body, element => element.textContent === "BUTTON_START_GAME").fire("click");
    assert.equal(find(document.body, e => e.tagName === "h1").textContent, translate("HEADER_CHESS"));
    assert.ok(find(document.body, e => e.tagName === "span" && e.textContent === "Alice"));
    assert.ok(find(document.body, e => e.tagName === "span" && e.textContent === "Computer"));
    const start = requests.find(request => request.url === "/api/chess/newgame");
    assert.equal(start.init.headers.ticket, "ticket-123");
    assert.deepEqual(JSON.parse(start.init.body), { MyColor: "W", GameOption: "chess30", Level: 1 });

    const canvas = find(document.body, element => element.tagName === "canvas");
    pointer(canvas, "pointerdown", 1, 0);
    pointer(canvas, "pointerup", 2, 0);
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
    document.getElementById("chess-mode-multiplayer").fire("click");
    document.getElementById("username-id").value = ` ${requestedName} `;
    find(document.body, element => element.textContent === "BUTTON_LOGIN").fire("click");
    assert.equal(window.location.pathname, "/desktop/");
    const params = new URLSearchParams(window.location.search);
    assert.equal(params.get("return"), "chess");
    assert.equal(params.get("username"), requestedName);
    assert.equal(window.sessionStorage.getItem("chess-portal-login-name"), requestedName);
    assert.equal(window.localStorage.getItem("chessticket"), null);
});

test("computer choice needs no chess API or login, supports both colors, and cancels pending turns on exit", t => {
    t.mock.method(utils, "fetch_api_call", url => assert.fail(`Local game called ${url}`));
    chess.renderInit();
    const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
    assert.equal(find(document.body, e => e.tagName === "small" && e.className === "text-body-secondary").textContent,
        `HEADER_CHESS v${version}`);
    assert.equal(document.getElementById("username-id"), undefined);
    document.getElementById("chess-mode-computer").fire("click");
    assert.equal(document.getElementById("engine"), undefined);
    assert.equal(document.getElementById("level"), undefined);
    find(document.body, e => e.textContent === "BUTTON_START_COMPUTER_GAME").fire("click");
    const canvas = document.getElementById("playground-id");
    assert.equal(canvas.width, canvas.height);
    pointer(canvas, "pointerdown", 1, 4);
    canvas.fire("pointercancel", { isPrimary: true });
    pointer(canvas, "pointerup", 3, 4);
    assert.equal(timers.size, 0);
    pointer(canvas, "pointerdown", 1, 4, false, { isPrimary: false });
    pointer(canvas, "pointerup", 3, 4, false, { isPrimary: false });
    assert.equal(timers.size, 0);
    pointer(canvas, "pointerdown", 1, 4);
    pointer(canvas, "pointerup", 1, 4);
    pointer(canvas, "pointerdown", 3, 4);
    assert.equal(timers.size, 1);
    const [id, turn] = [...timers][0];
    assert.equal(timerDelays.get(id), 750);
    timers.delete(id);
    turn();
    assert.equal(timers.size, 0);
    assert.ok(!document.getElementById("giveupbutton").className.includes("d-none"));
    window.innerWidth = 320;
    chess.onResize();
    assert.ok(document.getElementById("playground-id").width <= 304);
    find(document.body, e => e.value === "EndGame").fire("click");
    find(document.body, e => e.value === "EndGameYes").fire("click");
    assert.ok(document.getElementById("chess-mode-computer"));
    document.getElementById("chess-mode-computer").fire("click");
    document.getElementById("mycolor").value = "B";
    find(document.body, e => e.textContent === "BUTTON_START_COMPUTER_GAME").fire("click");
    assert.equal(timers.size, 1);
    find(document.body, e => e["aria-label"] === "BUTTON_HELP").fire("click");
    assert.equal(timers.size, 0);
    find(document.body, e => e.tagName === "dialog").fire("cancel", { preventDefault() {} });
    assert.equal(timers.size, 1);
    find(document.body, e => e.value === "EndGame").fire("click");
    find(document.body, e => e.value === "EndGameYes").fire("click");
    assert.equal(timers.size, 0);
    assert.ok(document.getElementById("chess-mode-computer"));
});

test("mode selection hides shared players and Help displays bundled translations", t => {
    let locale = "de-DE";
    t.mock.method(utils, "get_locale", () => locale);
    t.mock.method(utils, "fetch_api_call", (url, _init, resolve) => {
        if (url === "/api/chess/model") resolve({
            state: { state: 1 }, allUsers: [{ name: "Bob" }, { name: "Other" }], isBoardFull: true,
        });
        else assert.fail(`Unexpected request: ${url}`);
    });
    t.mock.method(utils, "fetch_photo", () => {});
    chess.renderInit();
    assert.equal(find(document.body, e => e.textContent === "LABEL_LOGGED_IN_PLAYERS"), undefined);
    document.getElementById("chess-mode-multiplayer").fire("click");
    assert.ok(find(document.body, e => e.textContent === "INFO_CHESS_BOARD_FULL"));
    find(document.body, e => e.textContent === "BUTTON_BACK").fire("click");
    assert.ok(document.getElementById("chess-mode-computer"));
    find(document.body, e => e["aria-label"] === "BUTTON_HELP").fire("click");
    const dialog = find(document.body, e => e.tagName === "dialog");
    assert.equal(dialog.open, true);
    assert.ok(find(dialog, e => e.textContent === "TEXT_COPYRIGHT_YEAR COPYRIGHT"));
    const helpText = find(dialog, e => e.className === "text-break").innerHTML;
    assert.match(helpText, /Hilfe für Schach/);
    assert.match(helpText, /https:\/\/de\.wikipedia\.org\/wiki\/Schach/);
    assert.match(helpText, /Im Mehrspielermodus.*Blitzschach/);
    assert.match(helpText, /nicht im Computerspiel|im Computerspiel nicht/);
    dialog.fire("keydown", { key: "Escape", preventDefault() {} });
    assert.equal(find(document.body, e => e.tagName === "dialog"), undefined);
    locale = "en-US";
    find(document.body, e => e["aria-label"] === "BUTTON_HELP").fire("click");
    const englishDialog = find(document.body, e => e.tagName === "dialog");
    const englishText = find(englishDialog, e => e.className === "text-break").innerHTML;
    assert.match(englishText, /Chess help/);
    assert.match(englishText, /https:\/\/en\.wikipedia\.org\/wiki\/Chess/);
    assert.match(englishText, /Multiplayer.*fast chess/);
    assert.match(englishText, /not available in computer games/);
    englishDialog.fire("cancel", { preventDefault() {} });
    assert.equal(find(document.body, e => e.tagName === "dialog"), undefined);
});

test("a local timeout replaces an open resignation prompt with the game result", t => {
    let now = 1000;
    t.mock.method(Date, "now", () => now);
    t.mock.method(utils, "fetch_api_call", url => assert.fail(`Local game called ${url}`));
    chess.renderInit();
    document.getElementById("chess-mode-computer").fire("click");
    document.getElementById("gameoption").value = "chess15";
    find(document.body, e => e.textContent === "BUTTON_START_COMPUTER_GAME").fire("click");
    document.getElementById("giveupbutton").fire("click");
    assert.ok(find(document.body, e => e.value === "GiveUpYes"));
    now += 900001;
    chess.onTimer();
    assert.ok(document.getElementById("newgame"));
    assert.equal(find(document.body, e => e.value === "GiveUpYes"), undefined);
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

test("last-move highlight lasts half a second at 120 Hz", t => {
    window.location.search = "?guest";
    const frames = [];
    window.requestAnimationFrame = callback => frames.push(callback);
    t.mock.method(utils, "fetch_api_call", (_url, _init, resolve) => resolve({
        state: { state: 1, whiteClock: 60000, blackClock: 60000 },
        allUsers: [],
        currentUser: null,
        board: {
            gameStarted: true, gameOver: false, whitePlayer: "Alice", blackPlayer: "Bob",
            currentColor: "W",
            figures: [{ type: "P", color: "W", row: 2, column: 0, moves: [] }],
            lastMoves: [{ figure: { type: "P", color: "W", row: 2, column: 0, moves: [] }, row: 1, column: 0 }],
        },
    }));
    chess.renderInit();

    let fillCount = 0;
    let strokeCount = 0;
    const canvas = document.getElementById("playground-id");
    canvas.getContext = () => ({
        beginPath() {},
        fillRect() { fillCount++; },
        drawImage() {},
        strokeRect() { strokeCount++; },
    });
    const drawFrame = timestamp => {
        const callback = frames.shift();
        assert.ok(callback, "expected the next animation frame");
        callback(timestamp);
    };

    drawFrame(0);
    const initialFillCount = fillCount;
    assert.ok(initialFillCount > 0);
    assert.equal(strokeCount, 2);
    for (let frame = 1; frame < 60; frame++) {
        drawFrame(frame * 1000 / 120);
    }
    assert.equal(fillCount, initialFillCount, "the highlighted board should remain visible before 500 ms");

    drawFrame(500);
    assert.ok(fillCount > initialFillCount, "the highlight should clear at 500 ms");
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
