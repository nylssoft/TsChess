import { controls } from "./Controls";
import { utils, _T } from "./Platform";
import { portalLoginMessage } from "./PortalLogin";
import { ComputerChess } from "./ComputerChess";
import { gameModeMessage } from "./GameMode";
import "bootstrap/dist/css/bootstrap.min.css";
import "./Game.css";
import helpImage from "./assets/help.png";
import default1 from "./assets/default1.png";
import default2 from "./assets/default2.png";

const figureImages = import.meta.glob("./assets/*.svg", { eager: true, query: "?url", import: "default" });

export const chess = (() => {

    "use strict";

    // UI elements

    let inputUsername;
    let canvas;

    // state

    let embedded;
    let multiplayerSelected = false;
    let computerGame;
    let computerMoveTimer;

    const computerMoveDelay = 750;

    let ticket;
    let model;
    let pollStateEnabled = false;
    let referenceTime;

    let dirty;
    let dirtyClock;

    let currentUser;
    let loginError;
    let suppressSavedTicket = false;
    let photos = {};
    let guestMode = false;

    let helpDiv;

    let endGameClicked = false;
    let giveUpClicked = false;

    let figureImageMap = new Map();
    let pixelPerField;

    let lastPos;
    let selectedFigure;
    let previewMoves = false;

    let lastMoveHighlightTimeRemaining = 0;
    let lastFrameTime;

    let simulate = false;
    let simulateCounter = 0;
    let simulateDelay = 5;

    const colorLight = "#b88b4a";
    const colorDark = "#e3c16f";
    const colorSelection = "#3388ff";
    const colorPreview = "black";
    const colorMoves = [colorSelection, "yellow"];

    const delayLastMoved = 500;

    // helper

    const handleError = (err) => {
        console.error(err);
        let error = document.getElementById("game-error");
        if (!error) {
            error = controls.create(document.body, "p", "text-warning mt-3");
            error.id = "game-error";
            error.setAttribute("role", "alert");
        }
        error.textContent = String(err);
        utils.remove_session_storage("chessstate");
        endGameClicked = false;
        giveUpClicked = false;
        enablePollState();
    };

    const clearTicket = () => {
        ticket = undefined;
        utils.remove_session_storage("chessticket");
        utils.remove_local_storage("chessticket");
    };

    const setTicket = (t) => {
        ticket = t;
        utils.set_session_storage("chessticket", t);
        utils.set_local_storage("chessticket", t);
    };

    const getTicket = () => {
        let t = utils.get_session_storage("chessticket");
        if (!t) {
            t = utils.get_local_storage("chessticket");
            if (t) {
                utils.set_session_storage("chessticket", t);
            }
        }
        return t;
    };

    const getState = () => {
        return utils.get_session_storage("chessstate");
    };

    const setState = (state) => {
        utils.set_session_storage("chessstate", state);
    };

    const enablePollState = () => {
        if (!pollStateEnabled && !computerGame && !helpDiv?.open && (ticket || multiplayerSelected || guestMode)) {
            if (utils.is_debug()) utils.debug("POLL STATE ENABLED.");
            pollStateEnabled = true;
        }
    };

    const disablePollState = () => {
        if (pollStateEnabled) {
            if (utils.is_debug()) utils.debug("POLL STATE DISABLED.");
            pollStateEnabled = false;
        }
    };

    const getFigure = (row, col) => {
        if (!model.board || !model.board.figures) return undefined;
        for (let idx = 0; idx < model.board.figures.length; idx++) {
            const f = model.board.figures[idx];
            if (f.row === row && f.column === col) {
                return f;
            }
        }
        return undefined;
    };

    const getPositionFromEvent = (evt) => {
        const rect = evt.currentTarget.getBoundingClientRect();
        const x = (evt.clientX - rect.left) * canvas.width / rect.width;
        const y = (evt.clientY - rect.top) * canvas.height / rect.height;
        const col = Math.floor(x / pixelPerField);
        const row = 7 - Math.floor(y / pixelPerField);
        if (row >= 0 && row <= 7 && col >= 0 && col <= 7) {
            if (!model.currentUser || model.currentUser.name === model.board.whitePlayer) {
                return { row: row, col: col };
            }
            else {
                return { row: 7 - row, col: col };
            }
        }
        return undefined;
    };

    const formatClock = (totalMilliseconds) => {
        let m = "";
        let s = "";
        const totalSeconds = Math.floor(totalMilliseconds / 1000);
        const min = Math.floor(totalSeconds / 60);
        const sec = totalSeconds - min * 60;
        if (min < 10) {
            m = "0";
        }
        m += `${min}`;
        if (sec < 10) {
            s = "0";
        }
        s += `${sec}`;
        return `${m}:${s}`;
    };

    const getCapturedFigures = () => {
        if (computerGame) return computerGame.getCapturedFigures();
        const capturedFigures = {};
        ["W", "B"].forEach((c) => {
            ["P", "N", "B", "R", "Q", "K"].forEach((t) => {
                let cnt;
                switch (t) {
                    case "P":
                        cnt = 8;
                        break;
                    case "K":
                    case "Q":
                        cnt = 1;
                        break;
                    default:
                        cnt = 2;
                        break;
                }
                capturedFigures[`${t}${c}`] = cnt;
            });
        });
        model.board.figures.forEach((figure) => {
            capturedFigures[`${figure.type}${figure.color}`] -= 1;
        });
        return capturedFigures;
    };

    const drawInfoArea = () => {
        if (!model || !model.state || !model.board) return;
        const capturedFigures = getCapturedFigures();
        ["W", "B"].forEach((c) => {
            const timer = document.getElementById(`timer-${c}`);
            if (timer) timer.textContent = formatClock(c === "W" ? model.state.whiteClock : model.state.blackClock);
            const captured = document.getElementById(`captured-${c}`);
            if (!captured || !dirty) return;
            controls.removeAllChildren(captured);
            const opponentColor = c === "W" ? "B" : "W";
            ["P", "B", "N", "R", "Q", "K"].forEach((t) => {
                for (let count = 0; count < (capturedFigures[`${t}${opponentColor}`] ?? 0); count++) {
                    controls.createImg(captured, "bg-warning rounded", 16, 16,
                        figureImages[`./assets/${t}${opponentColor}.svg`], `${t}${opponentColor}`);
                }
            });
        });
    };

    const drawBoard = (ctx) => {
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                drawEmptyField(ctx, r, c);
            }
        }
        drawFigures(ctx);
    };

    const drawEmptyField = (ctx, row, column) => {
        if (isBlackPlayer()) {
            row = 7 - row;
        }
        let color = row % 2 == 0 ? colorLight : colorDark;
        if (column % 2 == 1) {
            color = color == colorLight ? colorDark : colorLight;
        }
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.fillRect(column * pixelPerField, pixelPerField * 7 - row * pixelPerField, pixelPerField, pixelPerField);
    };

    const drawSampleBoard = (ctx) => {
        const px = 32;
        ctx.clearRect(0, 0, 8 * px, 8 * px);
        for (let r = 0; r < 8; r++) {
            let color = r % 2 == 0 ? colorLight : colorDark;
            for (let c = 0; c < 8; c++) {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.fillRect(c * px, px * 7 - r * px, px, px);
                color = color == colorLight ? colorDark : colorLight;
            }
        }
        const ymax = px * 7;
        let figures = [
            { type: "P", color: "W", row: 1, column: 0 },
            { type: "P", color: "W", row: 1, column: 1 },
            { type: "P", color: "W", row: 1, column: 2 },
            { type: "P", color: "W", row: 1, column: 3 },
            { type: "P", color: "W", row: 1, column: 4 },
            { type: "P", color: "W", row: 1, column: 5 },
            { type: "P", color: "W", row: 1, column: 6 },
            { type: "P", color: "W", row: 1, column: 7 },
            { type: "R", color: "W", row: 0, column: 0 },
            { type: "N", color: "W", row: 0, column: 1 },
            { type: "B", color: "W", row: 0, column: 2 },
            { type: "Q", color: "W", row: 0, column: 3 },
            { type: "K", color: "W", row: 0, column: 4 },
            { type: "B", color: "W", row: 0, column: 5 },
            { type: "N", color: "W", row: 0, column: 6 },
            { type: "R", color: "W", row: 0, column: 7 },
            { type: "P", color: "B", row: 6, column: 0 },
            { type: "P", color: "B", row: 6, column: 1 },
            { type: "P", color: "B", row: 6, column: 2 },
            { type: "P", color: "B", row: 6, column: 3 },
            { type: "P", color: "B", row: 6, column: 4 },
            { type: "P", color: "B", row: 6, column: 5 },
            { type: "P", color: "B", row: 6, column: 6 },
            { type: "P", color: "B", row: 6, column: 7 },
            { type: "R", color: "B", row: 7, column: 0 },
            { type: "N", color: "B", row: 7, column: 1 },
            { type: "B", color: "B", row: 7, column: 2 },
            { type: "Q", color: "B", row: 7, column: 3 },
            { type: "K", color: "B", row: 7, column: 4 },
            { type: "B", color: "B", row: 7, column: 5 },
            { type: "N", color: "B", row: 7, column: 6 },
            { type: "R", color: "B", row: 7, column: 7 },
        ];
        figures.forEach(f => {
            const image = figureImageMap.get(`${f.type}${f.color}`);
            if (image) {
                ctx.drawImage(image, f.column * px, ymax - f.row * px, px, px);
            }
        });
    };

    const drawFigure = (ctx, f) => {
        const image = figureImageMap.get(`${f.type}${f.color}`);
        if (!image) return; // not yet loaded
        const row = isBlackPlayer() ? 7 - f.row : f.row;
        ctx.drawImage(image, f.column * pixelPerField, pixelPerField * 7 - row * pixelPerField, pixelPerField, pixelPerField);
    };

    const drawFigures = (ctx) => {
        if (!model.board || !model.board.figures) return;
        model.board.figures.forEach(f => drawFigure(ctx, f));
    };

    const drawSelectionRect = (ctx, figure) => {
        drawRect(ctx, figure.row, figure.column, colorSelection);
        if (previewMoves) {
            figure.moves.forEach(move => {
                drawRect(ctx, move.row, move.column, colorPreview);
            });
        }
    };

    const drawRect = (ctx, row, col, color) => {
        ctx.lineWidth = 3;
        ctx.strokeStyle = color;
        if (isBlackPlayer()) {
            row = 7 - row;
        }
        ctx.strokeRect(col * pixelPerField + 6, pixelPerField * 7 - row * pixelPerField + 6, pixelPerField - 12, pixelPerField - 12);
    };

    const loadFigureImages = () => {
        const names = ["BW", "BB", "KW", "KB", "NW", "NB", "PW", "PB", "QW", "QB", "RW", "RB"];
        return Promise.all(names.map(name => new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => {
                figureImageMap.set(name, image);
                resolve();
            };
            image.onerror = () => reject(new Error(`Could not load chess piece image ${name}`));
            image.src = figureImages[`./assets/${name}.svg`];
        })));
    };

    const draw = (timestamp) => {
        if (lastFrameTime !== undefined && lastMoveHighlightTimeRemaining > 0) {
            lastMoveHighlightTimeRemaining = Math.max(0,
                lastMoveHighlightTimeRemaining - (timestamp - lastFrameTime));
            if (lastMoveHighlightTimeRemaining <= 0.01) {
                lastMoveHighlightTimeRemaining = 0;
                dirty = true;
            }
        }
        lastFrameTime = timestamp;
        if (canvas && (dirty || dirtyClock)) {
            let ctx = canvas.getContext("2d");
            if (dirty) {
                if (utils.is_debug()) utils.debug("DRAW BOARD.");
                drawBoard(ctx);
                drawInfoArea();
                if (selectedFigure) {
                    drawSelectionRect(ctx, selectedFigure);
                }
                if (isPlaying() && (isActivePlayer() || guestMode) && lastMoveHighlightTimeRemaining > 0) {
                    let idx = 0;
                    let color;
                    model.board.lastMoves.forEach(lm => {
                        color = colorMoves[idx];
                        drawFigure(ctx, lm.figure);
                        drawRect(ctx, lm.figure.row, lm.figure.column, color);
                        drawEmptyField(ctx, lm.row, lm.column);
                        if (model.board.lastStroke &&
                            model.board.lastStroke.row == lm.row &&
                            model.board.lastStroke.column == lm.column) {
                            drawFigure(ctx, model.board.lastStroke);
                        }
                        drawRect(ctx, lm.row, lm.column, color);
                        idx = (idx + 1) % colorMoves.length;
                    });
                }
                dirty = false;
                dirtyClock = false;
            }
            if (dirtyClock) {
                drawInfoArea();
                dirtyClock = false;
            }
        }
        window.requestAnimationFrame(draw);
    };

    const isGameStarted = () => {
        return model && model.board && model.board.gameStarted;
    };

    const isPlaying = () => {
        return isGameStarted() && !model.board.gameOver;
    };

    const isActivePlayer = () => {
        return model && model.currentUser && model.board && model.currentUser.name === getActivePlayer();
    };

    const isBlackPlayer = () => {
        return model && model.currentUser && model.board && model.currentUser.name === model.board.blackPlayer;
    };

    const getActivePlayer = () => {
        if (model.board.currentColor === "B") {
            return model.board.blackPlayer;
        }
        return model.board.whitePlayer;
    };

    const setActive = (isActive) => {
        if (embedded) return;
        document.body.className = `bg-success ${isActive ? "bg-opacity-75" : "bg-opacity-25"} text-body p-2 p-md-3`;
    };

    const getStateMessage = () => {
        let msg = "";
        const pConfirmNextGame = document.getElementById("confirmnextgame");
        if (isGameStarted()) {
            if (model.board.gameOver) {
                if (model.board.checkMate) {
                    msg = _T("INFO_CHECK_MATE_WINNER_1", model.board.winner);
                }
                else if (model.board.staleMate) {
                    msg = _T("INFO_STALE_MATE");
                }
                else if (model.board.timeOut && model.board.winner) {
                    msg = _T("INFO_TIME_OUT_WINNER_1", model.board.winner);
                }
                else if (model.board.kingStrike) {
                    msg = _T("INFO_KING_STRIKE_WINNER_1", model.board.winner);
                }
                else if (model.board.giveUp) {
                    msg = _T("INFO_GIVE_UP_WINNER_1", model.board.winner);
                }
                else if (model.board.draw) {
                    msg = gameModeMessage("draw", utils.get_locale());
                }
                if (computerGame) {
                    controls.removeAllChildren(pConfirmNextGame);
                    controls.createButton(pConfirmNextGame, _T("BUTTON_NEXT_GAME"), startComputerGame).id = "newgame";
                    setActive(true);
                }
                else if (ticket) {
                    if (model.board.nextGameRequested) {
                        if (model.currentUser.startGameConfirmed) {
                            controls.create(pConfirmNextGame, "p", undefined, _T("INFO_WAIT_CONFIRMATION"));
                            setActive(false);
                        }
                        else {
                            controls.create(pConfirmNextGame, "span", "me-2", _T("INFO_QUESTION_NEXT_GAME"));
                            controls.createButton(pConfirmNextGame, _T("BUTTON_YES"), () => btnConfirmNextGame_click(true));
                            controls.createButton(pConfirmNextGame, _T("BUTTON_NO"), () => btnConfirmNextGame_click(false));
                            setActive(true);
                        }
                    }
                    else {
                        controls.createButton(pConfirmNextGame, _T("BUTTON_NEXT_GAME"), btnNextGame_click, "newgame").id = "newgame";
                        setActive(true);
                    }
                }
            }
            else {
                controls.removeAllChildren(pConfirmNextGame);
                if (model.board.check) {
                    msg = _T("INFO_CHECK") + " ";
                }
                if (isActivePlayer()) {
                    msg += _T("INFO_YOUR_TURN");
                    setActive(true);
                }
                else {
                    setActive(false);
                }
            }
        }
        return msg;
    };

    const simulateMove = () => {
        let moves = [];
        model.board.figures.forEach(f => {
            f.moves.forEach(m => moves.push({ figure: f, move: m }));
        });
        if (moves.length > 0) {
            const m = moves[Math.floor(Math.random() * moves.length)];
            placeFigure(m.figure.row, m.figure.column, m.move.row, m.move.column);
        }
    };

    const placeFigure = (fromRow, fromColumn, toRow, toColumn) => {
        if (computerGame) {
            try {
                computerGame.moveHuman(fromRow, fromColumn, toRow, toColumn);
                selectedFigure = undefined;
                refreshComputerGame();
            }
            catch (error) {
                handleError(error);
                selectedFigure = undefined;
                dirty = true;
            }
            return;
        }
        document.body.style.cursor = "wait";
        disablePollState();
        utils.fetch_api_call("/api/chess/place",
            {
                method: "POST",
                headers: { "Accept": "application/json", "Content-Type": "application/json", "ticket": ticket },
                body: JSON.stringify(
                    {
                        FromRow: fromRow,
                        FromColumn: fromColumn,
                        ToRow: toRow,
                        ToColumn: toColumn
                    })
            },
            (state) => {
                if (utils.is_debug()) utils.debug(`PLACED FIGURE. New state is ${state}.`);
                setState(state);
                document.body.style.cursor = "default";
                selectedFigure = undefined;
                if (simulate) {
                    simulateCounter = simulateDelay;
                }
                update();
            },
            (errMsg) => {
                handleError(errMsg);
                document.body.style.cursor = "default";
                selectedFigure = undefined;
                dirty = true;
            });
    };

    const updateMessage = () => {
        const messageElem = document.getElementById("message");
        if (messageElem) {
            messageElem.textContent = getStateMessage();
        }
    };

    const updateLastMovedButton = () => {
        const lastmoved = document.getElementById("lastmovedbutton");
        if (lastmoved) {
            lastmoved.classList.toggle("d-none", !isPlaying() || !isActivePlayer() || model.board.lastMoves.length === 0);
        }
    };

    const updateGiveUpButton = () => {
        const giveup = document.getElementById("giveupbutton");
        if (giveup) {
            giveup.classList.toggle("d-none", !isPlaying() || !isActivePlayer());
        }
    };

    const update = () => {
        if (computerGame) {
            refreshComputerGame();
            return;
        }
        disablePollState();
        utils.fetch_api_call("/api/chess/model", { headers: { "ticket": ticket } },
            (m) => {
                if (computerGame) return;
                if (utils.is_debug()) {
                    utils.debug(`MODEL RETRIEVED (update). New state is ${m.state.state}.`);
                    utils.debug(m);
                }
                setState(m.state.state);
                model = m;
                if (isPlaying()) {
                    if (isActivePlayer() || guestMode) {
                        lastMoveHighlightTimeRemaining = delayLastMoved;
                    }
                    updateLastMovedButton();
                    updateGiveUpButton();
                    updateMessage();
                    dirty = true;
                    enablePollState();
                }
                else {
                    renderModel(model);
                }
            },
            handleError);
    };

    const handlePositionChange = (pos) => {
        if (selectedFigure) {
            if (isActivePlayer()) {
                for (let idx = 0; idx < selectedFigure.moves.length; idx++) {
                    const move = selectedFigure.moves[idx];
                    if (pos.row === move.row && pos.col === move.column) {
                        placeFigure(selectedFigure.row, selectedFigure.column, move.row, move.column);
                        break;
                    }
                }
            }
            selectedFigure = undefined;
            dirty = true;
        }
        else {
            const figure = getFigure(pos.row, pos.col);
            if (figure && figure.moves.length > 0) {
                selectedFigure = figure;
                dirty = true;
                return;
            }
        }
    };

    const setCanvasWidthAndHeight = () => {
        if (canvas) {
            const w = Math.min(canvas.parentElement.clientWidth, window.innerWidth - 16,
                Math.max(240, window.innerHeight - 280), 720);
            pixelPerField = Math.max(1, Math.floor(w / 8));
            canvas.width = pixelPerField * 8;
            canvas.height = canvas.width;
        }
    };

    // rendering

    const cancelComputerMove = () => {
        if (computerMoveTimer !== undefined) window.clearTimeout(computerMoveTimer);
        computerMoveTimer = undefined;
    };

    const scheduleComputerMove = () => {
        if (!computerGame || computerMoveTimer !== undefined || helpDiv?.open ||
            !isPlaying() || isActivePlayer()) return;
        const game = computerGame;
        computerMoveTimer = window.setTimeout(() => {
            computerMoveTimer = undefined;
            if (computerGame !== game) return;
            try {
                if (!game.getModel().board.gameOver) {
                    game.moveComputer();
                    lastMoveHighlightTimeRemaining = delayLastMoved;
                }
                refreshComputerGame();
            }
            catch (error) {
                handleError(error);
            }
        }, computerMoveDelay);
    };

    const refreshComputerGame = () => {
        model = computerGame.getModel();
        if (helpDiv?.open) return;
        renderModel(model);
        if (isPlaying() && !isActivePlayer()) scheduleComputerMove();
        else cancelComputerMove();
    };

    const startComputerGame = () => {
        cancelComputerMove();
        disablePollState();
        endGameClicked = false;
        giveUpClicked = false;
        selectedFigure = undefined;
        lastPos = undefined;
        computerGame = new ComputerChess(_T("TEXT_YOU"), _T("TEXT_COMPUTER"));
        refreshComputerGame();
    };

    const leaveComputerGame = () => {
        cancelComputerMove();
        computerGame = undefined;
        endGameClicked = false;
        render();
    };

    const renderGameModes = (parent) => {
        setActive(true);
        controls.create(parent, "h2", "h5 mb-3", gameModeMessage("choose", utils.get_locale()));
        const row = controls.createDiv(parent, "row g-3 mb-3");
        for (const mode of ["computer", "multiplayer"]) {
            const body = controls.createDiv(controls.createDiv(controls.createDiv(row, "col-12 col-md-6"),
                "card h-100"), "card-body d-flex flex-column");
            const title = mode === "computer" ? _T("BUTTON_COMPUTER_GAME") : gameModeMessage("multiplayer", utils.get_locale());
            controls.create(body, "h3", "card-title h5", title);
            controls.create(body, "p", "card-text", gameModeMessage(
                mode === "computer" ? "computerDescription" : "multiplayerDescription", utils.get_locale()));
            const button = controls.createButton(body, title, () => {
                loginError = undefined;
                if (mode === "computer") startComputerGame();
                else {
                    multiplayerSelected = true;
                    render();
                }
            }, undefined, "btn btn-primary mt-auto align-self-start");
            button.id = `chess-mode-${mode}`;
        }
    };

    const renderPlayerInfo = (parent, color) => {
        const info = controls.createDiv(parent, "d-flex flex-wrap align-items-center justify-content-center gap-2 mb-2");
        controls.createImg(info, "bg-warning rounded", 24, 24, figureImages[`./assets/K${color}.svg`], color);
        controls.create(info, "span", "fw-bold text-break",
            color === "W" ? model.board.whitePlayer : model.board.blackPlayer);
        const timer = controls.create(info, "span", "badge text-bg-secondary");
        timer.id = `timer-${color}`;
        timer.textContent = formatClock(color === "W" ? model.state.whiteClock : model.state.blackClock);
        controls.createDiv(info, "d-flex flex-wrap gap-1").id = `captured-${color}`;
    };

    const renderBoardFull = (parent) => {
        controls.create(parent, "p", undefined, _T("INFO_CHESS_BOARD_FULL"));
        controls.createButton(parent, _T("BUTTON_GUEST_VIEW"), () => {
            const url = new URL(window.location.href);
            url.searchParams.set("guest", "");
            window.open(url.href, "_blank", "noopener");
        });
        setActive(false);
    };

    const renderHeader = (parent) => {
        if (embedded) return;
        let title = currentUser ? `${currentUser.name} - ${_T("HEADER_CHESS")}` : _T("HEADER_CHESS");
        const header = controls.createDiv(parent, "d-flex flex-wrap align-items-center gap-2 mb-3");
        controls.create(header, "h1", "h4 mb-0 me-auto text-break", title);
        controls.createImageButton(header, _T("BUTTON_HELP"), () => onUpdateHelp(true), helpImage, 24);
        if (currentUser && currentUser.photo) {
            controls.createImg(header, "rounded-circle", 32, 32, currentUser.photo, _T("BUTTON_PROFILE"));
        }
    };

    const renderUserList = (parent, showPlayers = true) => {
        renderHeader(parent);
        // draw sample chessboard
        let sampleBoard = controls.create(controls.createDiv(parent, "d-flex justify-content-center mb-3"),
            "canvas", "img-fluid d-block");
        sampleBoard.setAttribute("role", "img");
        sampleBoard.setAttribute("aria-label", _T("HEADER_CHESS"));
        sampleBoard.width = 32 * 8;
        sampleBoard.height = 32 * 8;
        let ctx = sampleBoard.getContext("2d");
        drawSampleBoard(ctx, 32);
        // render content area
        const divContent = controls.createDiv(parent);
        if (showPlayers && model.allUsers.length > 0) {
            controls.create(divContent, "p", undefined, _T("LABEL_LOGGED_IN_PLAYERS"));
            const ul = controls.create(divContent, "ul", "list-unstyled");
            let idx = 1;
            model.allUsers.forEach((user) => {
                const li = controls.create(ul, "li", "d-flex align-items-center gap-2 mb-2 text-break");
                const img = controls.createImg(li, "rounded-circle", 45, 45, undefined, user.name);
                let photo = photos[user.name.toLowerCase()];
                if (!photo) {
                    photo = idx === 1 ? default1 : default2;
                    photos[user.name.toLowerCase()] = photo;
                    img.src = photo;
                    utils.fetch_photo(user.name,
                        (p) => {
                            if (utils.is_debug()) utils.debug(`PHOTO RETRIEVED: ${p}.`);
                            if (p) {
                                photos[user.name.toLowerCase()] = p;
                                img.src = p;
                            }
                        },
                        (errMsg) => console.error(errMsg));
                }
                else {
                    img.src = photo;
                }
                controls.create(li, "span", undefined, user.name);
                idx++;
            });
        }
    };

    const renderLogin = (parent) => {
        setActive(true);
        if (!currentUser) {
            controls.create(parent, "p", undefined, _T("INFO_YOU_CAN_PLAY"));
            const login = controls.createDiv(parent, "row g-2 align-items-end mb-3");
            const field = controls.createDiv(login, "col-12 col-sm-6 col-lg-4");
            let label = controls.createLabel(field, "form-label", _T("LABEL_NAME"));
            label.htmlFor = "username-id";
            inputUsername = controls.createInputField(field, _T("TEXT_NAME"), btnLogin_click, "form-control", 20, 32);
            inputUsername.placeholder = _T("TEXT_NAME");
            inputUsername.id = "username-id";
            if (!utils.is_mobile()) {
                inputUsername.focus();
            }
            controls.createButton(controls.createDiv(login, "col-12 col-sm-auto"), _T("BUTTON_LOGIN"), btnLogin_click);
        }
        else {
            let parentdiv = controls.createDiv(parent);
            controls.create(parentdiv, "p", undefined, _T("INFO_YOU_CAN_PLAY_1", currentUser.name));
            inputUsername = controls.createInputField(parentdiv, _T("TEXT_NAME"), btnLogin_click, "d-none", 20, 32);
            inputUsername.value = currentUser.name;
            controls.createButton(parentdiv, _T("BUTTON_PLAY_WITH"), btnLogin_click);
        }
    };

    const renderWaitForUsers = (parent) => {
        controls.create(parent, "p", "text-body-secondary", _T("INFO_WAIT_FOR_OTHER_PLAYER"));
        setActive(false);
    };

    const renderStartGame = (parent) => {
        if (computerGame) controls.create(parent, "p", "small text-body-secondary",
            gameModeMessage("computerEngine", utils.get_locale()));
        const settings = controls.createDiv(parent, "row g-2 mb-3");
        const labelClassname = "form-label";
        const divColor = controls.createDiv(settings, "col-12 col-sm-6 col-lg-3");
        const colorOptions = [{ name: _T("OPTION_WHITE"), value: "W" }, { name: _T("OPTION_BLACK"), value: "B" }];
        const labelColor = controls.createLabel(divColor, labelClassname, _T("LABEL_COLOR") + " ");
        labelColor.htmlFor = "mycolor";
        const selectColor = controls.createSelect(divColor, "mycolor", "form-select", colorOptions);
        if (isBlackPlayer()) {
            selectColor.value = "B";
        }
        else {
            selectColor.value = "W";
        }
        const divGame = controls.createDiv(settings, "col-12 col-sm-6 col-lg-3");
        const gameOptions = [
            { name: _T("OPTION_CHESS_MIN_1", 15), value: "chess15" },
            { name: _T("OPTION_CHESS_MIN_1", 30), value: "chess30" },
            { name: _T("OPTION_CHESS_MIN_1", 60), value: "chess60" }
        ];
        if (!model.isComputerGame) {
            gameOptions.unshift({ name: _T("OPTION_FAST_CHESS"), value: "fastchess" });
        }
        const labelGame = controls.createLabel(divGame, labelClassname, _T("LABEL_GAME") + " ");
        labelGame.htmlFor = "gameoption";
        const selectGame = controls.createSelect(divGame, "gameoption", "form-select", gameOptions);
        if (model.board) {
            selectGame.value = model.board.gameOption;
        }
        else if (model.isComputerGame) {
            selectGame.value = "chess60";
        }
        if (model.isComputerGame && !computerGame) {
            const divLevel = controls.createDiv(settings, "col-12 col-sm-6 col-lg-3");
            const levelOptions = [];
            for (let lvl = 1; lvl < 10; lvl++) {
                levelOptions.push({ name: _T("OPTION_LEVEL_1", lvl), value: `${lvl}` });
            }
            const labelLevel = controls.createLabel(divLevel, labelClassname, _T("LABEL_LEVEL") + " ");
            labelLevel.htmlFor = "level";
            const selectLevel = controls.createSelect(divLevel, "level", "form-select", levelOptions);
            selectLevel.value = "1";
            const divEngine = controls.createDiv(settings, "col-12 col-sm-6 col-lg-3");
            const engineOptions = [];
            model.chessEngineNames.forEach((engineName) => {
                engineOptions.push({ name: engineName, value: engineName });
            });
            const labelEngine = controls.createLabel(divEngine, labelClassname, _T("LABEL_CHESS_ENGINE") + " ");
            labelEngine.htmlFor = "engine";
            const selectEngine = controls.createSelect(divEngine, "engine", "form-select", engineOptions);
            selectEngine.value = model.chessEngineNames[0];
        }
        const divActions = controls.createDiv(parent, "d-flex flex-wrap align-items-center gap-2");
        if (model && model.board && !model.board.gameStarted) {
            selectColor.disabled = true;
            selectGame.disabled = true;
            if (!model.currentUser.startGameConfirmed) {
                controls.create(divActions, "span", "me-2", _T("INFO_QUESTION_START_GAME"));
                controls.createButton(divActions, _T("BUTTON_YES"), () => btnConfirmStartGame_click(true));
                controls.createButton(divActions, _T("BUTTON_NO"), () => btnConfirmStartGame_click(false));
                setActive(true);
            }
            else {
                controls.create(divActions, "p", undefined, _T("INFO_WAIT_CONFIRMATION"));
                setActive(false);
            }
        }
        else {
            const txt = model.isComputerGame ? _T("BUTTON_START_COMPUTER_GAME") : _T("BUTTON_START_GAME");
            controls.createButton(divActions, txt, btnStartGame_click);
            setActive(true);
        }
    };

    const renderActions = (parent) => {
        controls.create(parent, "p", "w-100 mb-1", "").id = "message";
        controls.createDiv(parent, "w-100").id = "confirmnextgame";
        if (endGameClicked) {
            controls.create(parent, "span", "w-100", _T("INFO_REALLY_LOGOUT"));
            controls.createButton(parent, _T("BUTTON_YES"), btnEndGame_click, "EndGameYes");
            controls.createButton(parent, _T("BUTTON_NO"), btnEndGame_click, "EndGameNo");
            setActive(true);
            return true;
        }
        if (giveUpClicked) {
            controls.create(parent, "span", "w-100", _T("INFO_REALLY_GIVE_UP"));
            controls.createButton(parent, _T("BUTTON_YES"), btnGiveUp_click, "GiveUpYes");
            controls.createButton(parent, _T("BUTTON_NO"), btnGiveUp_click, "GiveUpNo");
            setActive(true);
            return true;
        }
        controls.createButton(parent, _T("BUTTON_LAST_MOVE"), btnLastMove_click, "lastmovedbutton").id = "lastmovedbutton";
        updateLastMovedButton();
        controls.createButton(parent, _T("BUTTON_GIVE_UP"), btnGiveUp_click, "giveupbutton").id = "giveupbutton";
        updateGiveUpButton();
        return false;
    };

    const renderFooter = (parent) => {
        if (embedded) return;
        const div = controls.createDiv(parent, "d-flex flex-wrap align-items-center gap-2 mt-3");
        controls.create(div, "small", "text-body-secondary", `${_T("HEADER_CHESS")} v${APP_VERSION}`);
        if (computerGame && !isGameStarted()) {
            controls.createButton(div, _T("BUTTON_LOGOUT"), leaveComputerGame, "Logout", "btn btn-outline-light btn-sm");
        }
        else if (ticket && (!model.board || !model.board.gameStarted)) {
            controls.createButton(div, _T("BUTTON_LOGOUT"), btnLogout_click, "Logout", "btn btn-outline-light btn-sm");
        }
        if ((computerGame || ticket) && isGameStarted()) {
            controls.createButton(div, _T("BUTTON_LOGOUT"), btnEndGame_click, "EndGame", "btn btn-outline-light btn-sm");
        }
    };

    const renderMainPage = (parent) => {
        renderHeader(parent);
        renderPlayerInfo(parent, isBlackPlayer() ? "W" : "B");
        canvas = controls.create(controls.createDiv(parent, "d-flex justify-content-center mb-2"),
            "canvas", "chess-board img-fluid d-block");
        canvas.id = "playground-id";
        canvas.setAttribute("aria-label", _T("HEADER_CHESS"));
        setCanvasWidthAndHeight();
        canvas.addEventListener("pointerup", onCanvasPointerUp);
        canvas.addEventListener("pointerdown", onCanvasPointerDown);
        canvas.addEventListener("pointermove", onCanvasPointerMove);
        canvas.addEventListener("pointercancel", onCanvasPointerCancel);
        renderPlayerInfo(parent, isBlackPlayer() ? "B" : "W");
        const divActions = controls.createDiv(parent, "d-flex flex-wrap align-items-center gap-2");
        divActions.id = "actions";
        if (!renderActions(divActions)) {
            updateMessage();
        }
        renderFooter(parent);
        dirty = true;
    };

    const renderUsername = (parent) => {
        if (!model.currentUser) {
            clearTicket();
            render();
            return;
        }
        document.title = `${_T("HEADER_CHESS")} - ${model.currentUser.name}`;
        if (model.board && model.board.gameStarted) {
            renderMainPage(parent);
        }
        else {
            renderUserList(parent, !computerGame);
            if (!model.isComputerGame && model.allUsers.length < 2) {
                renderWaitForUsers(parent);
            }
            else {
                renderStartGame(parent);
            }
            renderFooter(parent);
        }
    };

    const renderModel = (m) => {
        model = m;
        setState(model.state.state);
        controls.removeAllChildren(document.body);
        canvas = undefined;
        helpDiv = undefined;
        setActive(false);
        const divMain = controls.createDiv(document.body, "container-fluid px-0");
        if (computerGame) {
            if (model.board?.gameOver) giveUpClicked = false;
            renderUsername(divMain);
            return;
        }
        if (!guestMode && model.allUsers.length == 0) {
            clearTicket();
        }
        if (!ticket) {
            if (embedded) {
                startComputerGame();
                return;
            }
            if (guestMode) {
                document.title = `${_T("HEADER_CHESS")} - ${_T("INFO_GUEST_VIEW")}`;
                if (model.board) {
                    renderMainPage(divMain);
                }
                else {
                    controls.create(divMain, "p", undefined, _T("INFO_NO_RUNNING_GAME"));
                    renderFooter(divMain);
                }
            }
            else {
                renderUserList(divMain, multiplayerSelected);
                if (!multiplayerSelected) {
                    renderGameModes(divMain);
                }
                else {
                    controls.createButton(divMain, _T("BUTTON_BACK"), () => {
                        multiplayerSelected = false;
                        loginError = undefined;
                        render();
                    }, undefined, "btn btn-outline-light mb-3");
                    if (model.isBoardFull) renderBoardFull(divMain);
                    else renderLogin(divMain);
                }
                const error = controls.createDiv(divMain, "text-warning mt-3");
                error.id = "login-error-id";
                error.setAttribute("role", "alert");
                if (loginError) error.textContent = loginError;
                renderFooter(divMain);
            }
        }
        else {
            renderUsername(divMain);
        }
        if (ticket || multiplayerSelected || guestMode) enablePollState();
    };

    const render = () => {
        const params = new URLSearchParams(window.location.search);
        embedded = params.has("embedded");
        guestMode = params.has("guest");
        if (computerGame) {
            refreshComputerGame();
            return;
        }
        if (params.has("portal-login")) {
            multiplayerSelected = true;
            window.history.replaceState(null, "", window.location.pathname);
            suppressSavedTicket = true;
            const name = utils.get_session_storage("chess-portal-login-name");
            utils.remove_session_storage("chess-portal-login-name");
            if (!name || !currentUser || !utils.get_authentication_token()) {
                loginError = portalLoginMessage("missingSession", utils.get_locale());
            }
            else if (name.toLowerCase() !== currentUser.name.toLowerCase()) {
                loginError = portalLoginMessage("wrongAccount", utils.get_locale());
            }
            else {
                joinGame(name, true);
                return;
            }
        }
        ticket = guestMode || suppressSavedTicket ? undefined : getTicket();
        if (params.has("preview")) {
            previewMoves = true;
        }
        if (params.has("simulate")) {
            simulate = true;
            const delay = parseInt(params.get("simulate"));
            if (!isNaN(delay)) {
                simulateDelay = delay;
            }
            else {
                simulateDelay = 5;
            }
            simulateCounter = simulateDelay;
        }
        selectedFigure = undefined;
        lastPos = undefined;
        disablePollState();
        if (!ticket && !multiplayerSelected && !guestMode) {
            renderModel({ state: { state: 0 }, allUsers: [] });
            return;
        }
        utils.fetch_api_call("/api/chess/model", { headers: { "ticket": ticket } },
            (m) => {
                if (computerGame) return;
                if (utils.is_debug()) {
                    utils.debug(`MODEL RETRIEVED (render). New state is ${m.state.state}.`);
                    utils.debug(m);
                }
                setState(m.state.state);
                renderModel(m);
            },
            handleError);
    };

    const renderInit = () => {
        currentUser = undefined;
        multiplayerSelected = false;
        loginError = undefined;
        suppressSavedTicket = false;
        cancelComputerMove();
        computerGame = undefined;
        dirty = false;
        dirtyClock = false;
        lastMoveHighlightTimeRemaining = delayLastMoved;
        const token = utils.get_authentication_token();
        if (!token) {
            render();
            window.requestAnimationFrame(draw);
            return;
        }
        disablePollState();
        utils.fetch_api_call("/api/pwdman/user", { headers: { "token": token } },
            (user) => {
                if (utils.is_debug()) {
                    utils.debug("USER RETRIEVED (renderInit).");
                    utils.debug(user);
                }
                currentUser = user;
                render();
                window.requestAnimationFrame(draw);
            },
            (errmsg) => {
                console.error(errmsg);
                render();
                window.requestAnimationFrame(draw);
            });
    };

    // callbacks

    const onCanvasPointerUp = (evt) => {
        if (!evt.isPrimary || evt.button !== 0) return;
        if (isPlaying() && isActivePlayer()) {
            const pos = getPositionFromEvent(evt);
            if (pos) {
                if (selectedFigure && (pos.row != selectedFigure.row || pos.col != selectedFigure.column)) {
                    if (utils.is_debug()) utils.debug(`MOUSE UP. Handle position change for position (${pos.row}, ${pos.col}).`);
                    handlePositionChange(pos);
                }
                else {
                    if (utils.is_debug()) utils.debug("MOUSE UP. Redraw");
                    dirty = true;
                }
            }
        }
    };

    const onCanvasPointerDown = (evt) => {
        if (!evt.isPrimary || evt.button !== 0) return;
        evt.currentTarget.setPointerCapture(evt.pointerId);
        if (isPlaying() && isActivePlayer()) {
            const pos = getPositionFromEvent(evt);
            if (pos) {
                if (utils.is_debug()) utils.debug(`MOUSE DOWN. Handle position change for position (${pos.row}, ${pos.col}).`);
                handlePositionChange(pos);
            }
        }
    };

    const onCanvasPointerMove = (evt) => {
        if (!evt.isPrimary) return;
        if (isPlaying() && isActivePlayer()) {
            const pos = getPositionFromEvent(evt);
            if (pos) {
                if (!lastPos || lastPos.col != pos.col || lastPos.row != pos.row) {
                    lastPos = pos;
                    if (utils.is_debug()) utils.debug(`MOUSE MOVE. Last position changed to (${pos.row}, ${pos.col}).`);
                    dirty = true;
                }
            }
            else if (lastPos) {
                lastPos = undefined;
                if (utils.is_debug()) utils.debug("MOUSE MOVE. Last pos is now undefined.");
                dirty = true;
            }
        }
    };

    const onCanvasPointerCancel = (evt) => {
        if (!evt.isPrimary) return;
        selectedFigure = undefined;
        lastPos = undefined;
        dirty = true;
    };

    const onUpdateHelp = (show) => {
        if (!show) {
            if (helpDiv) {
                helpDiv.close();
                helpDiv.remove();
                helpDiv = undefined;
            }
            if (computerGame) refreshComputerGame();
            else enablePollState();
        }
        else if (!helpDiv) {
            disablePollState();
            cancelComputerMove();
            helpDiv = controls.create(document.body, "dialog", "col-11 col-md-8 col-lg-6 border-0 rounded p-3 bg-body text-body");
            helpDiv.setAttribute("aria-label", _T("BUTTON_HELP"));
            helpDiv.addEventListener("cancel", event => {
                event.preventDefault();
                onUpdateHelp(false);
            });
            helpDiv.addEventListener("keydown", event => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    onUpdateHelp(false);
                }
            });
            const contentDiv = controls.createDiv(helpDiv);
            controls.create(contentDiv, "h2", "h5", _T("BUTTON_HELP"));
            const mdDiv = controls.createDiv(contentDiv, "text-break");
            controls.create(contentDiv, "p", "small text-body-secondary mt-3 mb-2",
                `${_T("TEXT_COPYRIGHT_YEAR")} ${_T("COPYRIGHT")}`);
            utils.fetch_api_call(`/api/pwdman/markdown/help-chess?locale=${encodeURIComponent(utils.get_locale())}`, undefined,
                html => { mdDiv.innerHTML = html; },
                error => {
                    console.error(error);
                    mdDiv.textContent = error;
                    mdDiv.className = "alert alert-danger";
                    mdDiv.setAttribute("role", "alert");
                });
            helpDiv.showModal();
            controls.createButton(contentDiv, _T("BUTTON_OK"), () => onUpdateHelp(false)).focus();
        }
    };

    const btnLogin_click = () => {
        const name = inputUsername.value.trim();
        if (name.length > 0) {
            loginError = undefined;
            joinGame(name);
        }
    };

    const joinGame = (name, fromPortal = false) => {
        disablePollState();
        let token = utils.get_authentication_token();
        if (!token) {
            token = "";
        }
        utils.fetch_api_call("/api/chess/login",
            {
                method: "POST",
                headers: { "Accept": "application/json", "Content-Type": "application/json", "token": token },
                body: JSON.stringify(name)
            },
            (loginModel) => {
                if (utils.is_debug()) {
                    utils.debug(`LOGIN. New state is ${loginModel.state}.`);
                    utils.debug(loginModel);
                }
                setState(loginModel.state);
                if (loginModel.isAuthenticationRequired) {
                    if (!fromPortal) {
                        utils.set_session_storage("chess-portal-login-name", name);
                        window.location.href = `/desktop/?return=chess&username=${encodeURIComponent(name)}`;
                        return;
                    }
                    loginError = portalLoginMessage("noTicket", utils.get_locale());
                }
                else if (loginModel.ticket && loginModel.ticket.length > 0) {
                    setTicket(loginModel.ticket);
                    suppressSavedTicket = false;
                }
                else if (fromPortal) {
                    loginError = portalLoginMessage("noTicket", utils.get_locale());
                }
                render();
            },
            (errMsg) => {
                loginError = errMsg;
                if (fromPortal) {
                    render();
                    return;
                }
                document.getElementById("login-error-id").textContent = loginError;
                enablePollState();
            });
    };

    const btnNextGame_click = () => {
        disablePollState();
        utils.fetch_api_call("/api/chess/nextgame", { method: "POST", headers: { "ticket": ticket } },
            (state) => {
                if (utils.is_debug()) utils.debug(`NEXT GAME. New state is ${state}.`);
                setState(state);
                render();
            },
            handleError);
    };

    const btnConfirmNextGame_click = (ok) => {
        disablePollState();
        utils.fetch_api_call("/api/chess/confirmnextgame",
            {
                method: "POST",
                headers: { "Accept": "application/json", "Content-Type": "application/json", "ticket": ticket },
                body: JSON.stringify(ok)
            },
            (state) => {
                if (utils.is_debug()) utils.debug(`CONFIRM NEXT GAME. New state is ${state}.`);
                setState(state);
                render();
            },
            handleError);
    };

    const btnStartGame_click = () => {
        const myColor = document.getElementById("mycolor").value;
        const gameOption = document.getElementById("gameoption").value;
        if (myColor && gameOption) {
            if (computerGame) {
                try {
                    computerGame.start(myColor, gameOption);
                    refreshComputerGame();
                }
                catch (error) {
                    handleError(error);
                }
                return;
            }
            const settings = {
                MyColor: myColor,
                GameOption: gameOption,
                Level: 1
            };
            if (model.isComputerGame) {
                const level = document.getElementById("level").value;
                if (level) {
                    const lvl = parseInt(level);
                    if (Number.isInteger(lvl)) {
                        settings.Level = lvl;
                    }
                }
                settings.ChessEngineName = document.getElementById("engine").value;
            }
            disablePollState();
            utils.fetch_api_call("/api/chess/newgame",
                {
                    method: "POST",
                    headers: { "Accept": "application/json", "Content-Type": "application/json", "ticket": ticket },
                    body: JSON.stringify(settings)
                },
                (state) => {
                    if (utils.is_debug()) utils.debug(`NEW GAME. New state is ${state}.`);
                    setState(state);
                    render();
                },
                handleError);
        }
    };

    const btnConfirmStartGame_click = (ok) => {
        disablePollState();
        utils.fetch_api_call("/api/chess/confirmstartgame",
            {
                method: "POST",
                headers: { "Accept": "application/json", "Content-Type": "application/json", "ticket": ticket },
                body: JSON.stringify(ok)
            },
            (state) => {
                if (utils.is_debug()) utils.debug(`CONFIRM START GAME. New state is ${state}.`);
                setState(state);
                render();
            },
            handleError);
    };

    const btnLastMove_click = () => {
        lastMoveHighlightTimeRemaining = delayLastMoved;
        dirty = true;
    };

    const btnGiveUp_click = (elem) => {
        if (elem.value == "GiveUpYes") {
            if (computerGame) {
                cancelComputerMove();
                try {
                    computerGame.resign();
                    giveUpClicked = false;
                    refreshComputerGame();
                }
                catch (error) {
                    giveUpClicked = false;
                    refreshComputerGame();
                    handleError(error);
                }
                return;
            }
            disablePollState();
            utils.fetch_api_call("/api/chess/giveup", { method: "POST", headers: { "ticket": ticket } },
                (state) => {
                    if (utils.is_debug()) utils.debug(`GIVE UP. New state is ${state}.`);
                    setState(state);
                    giveUpClicked = false;
                    render();
                },
                handleError);
        }
        else if (elem.value == "GiveUpNo") {
            giveUpClicked = false;
            render();
        }
        else {
            giveUpClicked = true;
            render();
        }
    };

    const btnEndGame_click = (elem) => {
        if (elem.value == "EndGameYes") {
            if (computerGame) {
                leaveComputerGame();
                return;
            }
            disablePollState();
            utils.fetch_api_call("/api/chess/logout", { method: "POST", headers: { "ticket": ticket } },
                (state) => {
                    if (utils.is_debug()) utils.debug(`LOGOUT (EndGame). New state is ${state}.`);
                    setState(state);
                    endGameClicked = false;
                    render();
                },
                handleError);
        }
        else if (elem.value == "EndGameNo") {
            endGameClicked = false;
            render();
        }
        else {
            endGameClicked = true;
            render();
        }
    };

    const btnLogout_click = () => {
        disablePollState();
        utils.fetch_api_call("/api/chess/logout", { method: "POST", headers: { "ticket": ticket } },
            (state) => {
                if (utils.is_debug()) utils.debug(`LOGOUT (Button). New state is ${state}.`);
                setState(state);
                ticket = undefined;
                utils.remove_session_storage("chessticket");
                utils.remove_local_storage("chessticket");
                render();
            },
            handleError);
    };

    const onResize = () => {
        if (canvas && model && model.board && model.board.gameStarted) {
            setCanvasWidthAndHeight();
            dirty = true;
        }
    };

    const sleep = (interval) => new Promise(r => setTimeout(r, interval));

    const pollState = async () => {
        try {
            if (!pollStateEnabled) {
                if (utils.is_debug()) utils.debug("Poll state disabled. Retry in 1 second.");
                await sleep(1000);
                await pollState();
            } else {
                if (utils.is_debug()) utils.debug("Poll state (up to 1 minute).");
                let clientstate = getState();
                if (clientstate == undefined) {
                    clientstate = 0;
                }
                const response = await fetch(`/api/chess/longpollstate/${clientstate}`);
                if (response.status != 200) {
                    const jsonError = await response.json();
                    console.error(`Poll state error: ${jsonError.title} Retry in 5 seconds.`);
                    await sleep(5000);
                    await pollState();
                } else {
                    const sm = await response.json();
                    referenceTime = Date.now();
                    const d = sm.state;
                    if (utils.is_debug()) utils.debug(`Received server state ${d}.`);
                    if (pollStateEnabled && (!model || d > clientstate)) {
                        if (utils.is_debug()) utils.debug("State has changed. Rerender.");
                        setState(d);
                        if (model && model.board && model.board.gameStarted) {
                            update();
                        }
                        else {
                            render();
                        }
                    } else if (!computerGame && model && model.board && model.board.gameStarted) {
                        model.state = sm;
                        dirtyClock = true;
                    }
                    await pollState();
                }
            }
        } catch (err) {
            console.error(`Poll state error: ${err} Retry in 10 seconds.`);
            await sleep(10000);
            await pollState();
        }
    };

    const onTimer = () => {
        if (computerGame) {
            const wasOver = model.board?.gameOver;
            model = computerGame.getModel();
            dirtyClock = true;
            if (!wasOver && model.board?.gameOver && !helpDiv?.open) renderModel(model);
            return;
        }
        if (!pollStateEnabled) return;
        if (model && model.board && model.board.gameStarted && referenceTime) {
            const elapsed = Date.now() - referenceTime;
            if (model.board.currentColor === "B") {
                model.state.blackClock = Math.max(0, model.state.blackClock - elapsed);
            } else {
                model.state.whiteClock = Math.max(0, model.state.whiteClock - elapsed);
            }
            referenceTime = Date.now();
            dirtyClock = true;
            if (simulate && isPlaying() && isActivePlayer() && simulateCounter > 0) {
                simulateCounter--;
                if (simulateCounter == 0) {
                    simulateMove();
                }
            }
        }
    };

    // --- public API

    return {
        renderInit: renderInit,
        pollState: pollState,
        onTimer: onTimer,
        onResize: onResize,
        loadFigureImages: loadFigureImages
    };
})();