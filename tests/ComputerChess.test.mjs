import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { Chess } from "chess.js";
import { createServer } from "vite";

let server, ComputerChess, chooseComputerMove;
before(async () => {
    server = await createServer({ server: { middlewareMode: true, hmr: { server: createHttpServer() } }, appType: "custom", optimizeDeps: { noDiscovery: true } });
    ({ ComputerChess, chooseComputerMove } = await server.ssrLoadModule("/ComputerChess.ts"));
});
after(async () => { await server.close(); });

test("the simple opponent takes an undefended queen and finds mate without mutating its search position", () => {
    const position = new Chess("4k3/8/8/8/8/8/4q3/4R1K1 w - - 0 1");
    const before = position.fen();
    const capture = chooseComputerMove(position);
    assert.equal(capture.from, "e1");
    assert.equal(capture.to, "e2");
    assert.equal(position.fen(), before);
    assert.deepEqual(position.history(), []);
    const mate = new Chess("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1");
    const move = chooseComputerMove(mate);
    mate.move(move);
    assert.equal(mate.isCheckmate(), true);
    assert.equal(chooseComputerMove(mate), undefined);
});

test("the local adapter enforces pinned-piece legality and supports castling, en passant, and promotion", () => {
    const pinned = new Chess("4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1");
    const game = new ComputerChess("You", "Computer", pinned);
    game.start("W", "chess15");
    const before = pinned.fen();
    assert.throws(() => game.moveHuman(1, 4, 1, 3), /Illegal chess move/);
    assert.equal(pinned.fen(), before);
    const cases = [
        ["r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", [0, 4, 0, 6], model => {
            assert.ok(model.board.figures.some(f => f.type === "K" && f.row === 0 && f.column === 6));
            assert.ok(model.board.figures.some(f => f.type === "R" && f.row === 0 && f.column === 5));
            assert.equal(model.board.lastMoves.length, 2);
        }],
        ["4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2", [4, 4, 5, 3], model => {
            assert.ok(!model.board.figures.some(f => f.color === "B" && f.type === "P"));
            assert.equal(model.board.lastStroke.row, 4);
            assert.equal(model.board.lastStroke.column, 3);
        }],
        ["4k3/P7/8/8/8/8/8/4K3 w - - 0 1", [6, 0, 7, 0], model => {
            assert.ok(model.board.figures.some(f => f.type === "Q" && f.row === 7 && f.column === 0));
        }],
    ];
    for (const [fen, move, check] of cases) {
        const game = new ComputerChess("You", "Computer", new Chess(fen));
        game.start("W", "chess30");
        game.moveHuman(...move);
        check(game.getModel());
    }
});

test("the computer opens when the player chooses black and returns a legal human turn", () => {
    const position = new Chess();
    const game = new ComputerChess("You", "Computer", position);
    game.start("B", "chess60");
    game.moveComputer();
    const model = game.getModel();
    assert.equal(model.board.blackPlayer, "You");
    assert.equal(model.board.currentColor, "B");
    assert.equal(position.history().length, 1);
    assert.ok(model.board.figures.some(f => f.color === "B" && f.moves.length > 0));
});

test("local game endings distinguish mate, stalemate, other draws, resignation, and time loss", t => {
    for (const [fen, reason, winner] of [
        ["7k/6Q1/6K1/8/8/8/8/8 b - - 0 1", "checkMate", "You"],
        ["7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", "staleMate", undefined],
        ["4k3/8/8/8/8/8/8/4K3 w - - 0 1", "draw", undefined],
    ]) {
        const game = new ComputerChess("You", "Computer", new Chess(fen));
        game.start("W", "chess15");
        const model = game.getModel();
        assert.equal(model.board.gameOver, true);
        assert.equal(model.board[reason], true);
        assert.equal(model.board.winner, winner);
    }
    let now = 1000;
    t.mock.method(Date, "now", () => now);
    const timed = new ComputerChess("You", "Computer");
    timed.start("W", "chess15");
    now += 900001;
    assert.equal(timed.getModel().board.timeOut, true);
    assert.equal(timed.getModel().board.winner, "Computer");
    assert.throws(() => timed.moveHuman(1, 4, 3, 4), /not your turn/);
    const bareKing = new ComputerChess("You", "Computer", new Chess("4k3/8/8/8/8/8/8/3QK3 w - - 0 1"));
    bareKing.start("W", "chess15");
    now += 900001;
    assert.equal(bareKing.getModel().board.draw, true);
    assert.equal(bareKing.getModel().board.winner, undefined);
    const resigned = new ComputerChess("You", "Computer");
    resigned.start("W", "chess30");
    resigned.resign();
    assert.equal(resigned.getModel().board.giveUp, true);
    assert.equal(resigned.getModel().board.winner, "Computer");
});
