# TsChess

TsChess is a browser-based chess game migrated from MynaAPIServer. The original JavaScript gameplay runs alongside TypeScript integration code.

## Playing

Enter a name to join the shared game, then choose a computer game or wait for another player. Choose your color, time limit and, for computer games, engine and level. Select or drag a piece to make a move; the server validates moves and controls the computer opponent. You can view the last move, resign, start another game, or watch as a guest when the board is full.

The game requires MynaAPIServer with its chess service and configured chess engines. Names requiring authentication need an existing portal session; this standalone client does not redirect to the portal to sign in. The help button uses the server's localized instructions.

## Development

Use Node.js 24. Run `npm ci` to install dependencies and `npm start` to start the Vite development server on port 8080. Run MynaAPIServer at `http://localhost:5000`; Vite proxies `/api` and `/locale` to it.

Run `npm test` for regression tests, `npm run typecheck` to type-check the TypeScript integration code, and `npm run build` to generate the static site in `dist`. The migrated JavaScript gameplay is not type-checked.

Deploy `dist` with the MynaAPIServer `/api/chess` and `/api/pwdman` endpoints and its `/locale` resources available at the same origin.

The **Build TsChess** GitHub Actions workflow can be run manually to build the application and download the `dist` artifact.

## License and third-party notices

Copyright (c) 2026 Niels Stockfleth. Licensed under GPL-3.0-only; see [`LICENSE`](LICENSE) and [third-party notices](docs/third-party-notices.md) for the principal software libraries and build tools used by the project.
