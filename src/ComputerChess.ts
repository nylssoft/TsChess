import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

interface Figure {
    type: string;
    color: string;
    row: number;
    column: number;
    moves: { row: number; column: number }[];
}

const values: Record<PieceSymbol, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const opposite = (color: Color): Color => color === "w" ? "b" : "w";
const coordinates = (square: Square) => ({
    row: Number(square[1]) - 1,
    column: square.charCodeAt(0) - 97,
});

function square(row: number, column: number): Square {
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || row > 7 || column < 0 || column > 7) {
        throw new Error("Invalid chess square");
    }
    return `${String.fromCharCode(97 + column)}${row + 1}` as Square;
}

function evaluate(position: Chess): number {
    if (position.isCheckmate()) return -100000;
    if (position.isDraw()) return 0;
    let score = 0;
    for (const rank of position.board()) {
        for (const piece of rank) {
            if (!piece) continue;
            const { row, column } = coordinates(piece.square);
            const progress = piece.color === "w" ? row : 7 - row;
            const center = 7 - Math.abs(3.5 - row) - Math.abs(3.5 - column);
            const bonus = piece.type === "p" ? progress * 4 :
                piece.type === "n" || piece.type === "b" ? center * 8 : 0;
            score += (piece.color === position.turn() ? 1 : -1) * (values[piece.type] + bonus);
        }
    }
    return score;
}

function orderedMoves(position: Chess): Move[] {
    return position.moves({ verbose: true }).sort((a, b) =>
        (values[b.captured ?? "k"] + values[b.promotion ?? "k"]) -
        (values[a.captured ?? "k"] + values[a.promotion ?? "k"]));
}

function search(position: Chess, depth: number, alpha: number, beta: number): number {
    if (depth === 0 || position.isGameOver()) return evaluate(position);
    let best = -Infinity;
    for (const move of orderedMoves(position)) {
        position.move(move);
        const score = -search(position, depth - 1, -beta, -alpha);
        position.undo();
        best = Math.max(best, score);
        alpha = Math.max(alpha, score);
        if (alpha >= beta) break;
    }
    return best;
}

export function chooseComputerMove(position: Chess): Move | undefined {
    if (position.isGameOver()) return undefined;
    let bestMove: Move | undefined;
    let bestScore = -Infinity;
    for (const move of orderedMoves(position)) {
        position.move(move);
        const score = -search(position, 1, -Infinity, -bestScore);
        position.undo();
        if (score > bestScore) {
            bestScore = score;
            bestMove = move;
        }
    }
    return bestMove;
}

export class ComputerChess {
    private humanColor: Color = "w";
    private started = false;
    private gameOption = "chess60";
    private whiteClock = 0;
    private blackClock = 0;
    private referenceTime = 0;
    private state = 1;
    private resigned = false;
    private timeOut = false;
    private winner?: Color;
    private lastMoves: { figure: Figure; row: number; column: number }[] = [];
    private lastStroke?: Figure;
    private captured: Record<string, number> = {};

    constructor(
        private readonly humanName: string,
        private readonly computerName: string,
        private readonly position = new Chess(),
    ) {}

    start(color: string, gameOption: string): void {
        if (this.started || (color !== "W" && color !== "B") || !["chess15", "chess30", "chess60"].includes(gameOption)) {
            throw new Error("Invalid computer-game settings");
        }
        this.humanColor = color === "W" ? "w" : "b";
        this.gameOption = gameOption;
        this.whiteClock = Number(gameOption.slice(5)) * 60000;
        this.blackClock = this.whiteClock;
        this.referenceTime = Date.now();
        this.started = true;
        this.state++;
    }

    private isOver(): boolean {
        return this.resigned || this.timeOut || this.position.isGameOver();
    }

    tick(now = Date.now()): void {
        if (!this.started || this.isOver()) return;
        const elapsed = Math.max(0, now - this.referenceTime);
        this.referenceTime = now;
        if (this.position.turn() === "w") this.whiteClock = Math.max(0, this.whiteClock - elapsed);
        else this.blackClock = Math.max(0, this.blackClock - elapsed);
        if (this.whiteClock === 0 || this.blackClock === 0) {
            this.timeOut = true;
            const opponent = opposite(this.position.turn());
            const canMate = this.position.board().some(rank => rank.some(piece =>
                piece && piece.color === opponent && piece.type !== "k"));
            this.winner = canMate ? opponent : undefined;
            this.state++;
        }
    }

    private apply(move: Move): void {
        const result = this.position.move(move);
        const from = coordinates(result.from);
        const to = coordinates(result.to);
        const figure: Figure = {
            type: (result.promotion ?? result.piece).toUpperCase(),
            color: result.color.toUpperCase(), ...to, moves: [],
        };
        this.lastMoves = [{ figure, ...from }];
        if (result.flags.includes("k") || result.flags.includes("q")) {
            const kingSide = result.flags.includes("k");
            this.lastMoves.push({
                figure: { type: "R", color: figure.color, row: to.row, column: kingSide ? 5 : 3, moves: [] },
                row: to.row, column: kingSide ? 7 : 0,
            });
        }
        this.lastStroke = result.captured ? {
            type: result.captured.toUpperCase(), color: opposite(result.color).toUpperCase(),
            row: result.flags.includes("e") ? from.row : to.row, column: to.column, moves: [],
        } : undefined;
        if (this.lastStroke) {
            const key = this.lastStroke.type + this.lastStroke.color;
            this.captured[key] = (this.captured[key] ?? 0) + 1;
        }
        this.referenceTime = Date.now();
        this.state++;
    }

    moveHuman(fromRow: number, fromColumn: number, toRow: number, toColumn: number): void {
        this.tick();
        if (!this.started || this.isOver() || this.position.turn() !== this.humanColor) {
            throw new Error("It is not your turn");
        }
        const from = square(fromRow, fromColumn);
        const to = square(toRow, toColumn);
        const move = this.position.moves({ verbose: true }).find(move =>
            move.from === from && move.to === to && (!move.promotion || move.promotion === "q"));
        if (!move) throw new Error("Illegal chess move");
        this.apply(move);
    }

    moveComputer(): void {
        this.tick();
        if (!this.started || this.isOver() || this.position.turn() === this.humanColor) {
            throw new Error("It is not the computer's turn");
        }
        const move = chooseComputerMove(this.position);
        if (!move) throw new Error("The computer could not find a legal move");
        this.tick();
        if (!this.isOver()) this.apply(move);
    }

    resign(): void {
        this.tick();
        if (!this.started || this.isOver()) throw new Error("The game is not in progress");
        this.resigned = true;
        this.winner = opposite(this.humanColor);
        this.state++;
    }

    getCapturedFigures(): Record<string, number> {
        return this.captured;
    }

    getModel() {
        this.tick();
        const whitePlayer = this.humanColor === "w" ? this.humanName : this.computerName;
        const blackPlayer = this.humanColor === "b" ? this.humanName : this.computerName;
        const winner = this.winner ?? (this.position.isCheckmate() ? opposite(this.position.turn()) : undefined);
        const legalMoves = this.started && !this.isOver() ? this.position.moves({ verbose: true }) : [];
        const figures: Figure[] = this.position.board().flatMap(rank => rank.flatMap(piece => piece ? [{
            type: piece.type.toUpperCase(), color: piece.color.toUpperCase(), ...coordinates(piece.square),
            moves: legalMoves.filter(move => move.from === piece.square).map(move => coordinates(move.to)),
        }] : []));
        return {
            state: { state: this.state, whiteClock: this.whiteClock, blackClock: this.blackClock },
            allUsers: [{ name: this.humanName }],
            currentUser: { name: this.humanName, startGameConfirmed: true },
            isComputerGame: true,
            board: this.started ? {
                gameStarted: true, gameOver: this.isOver(), gameOption: this.gameOption,
                whitePlayer, blackPlayer, currentColor: this.position.turn().toUpperCase(),
                check: this.position.isCheck(), checkMate: this.position.isCheckmate(),
                staleMate: this.position.isStalemate(), draw: this.position.isDraw() || this.timeOut && !this.winner,
                timeOut: this.timeOut, giveUp: this.resigned,
                winner: winner === "w" ? whitePlayer : winner === "b" ? blackPlayer : undefined,
                figures, lastMoves: this.lastMoves, lastStroke: this.lastStroke,
            } : undefined,
        };
    }
}
