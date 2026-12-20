# TsChess

TsChess is a browser-based chess game migrated from MynaAPIServer. The original JavaScript gameplay runs alongside TypeScript integration code.

## Playing

First choose **Computer game** or **Multiplayer**. Computer play needs no name,
account login, or free server board. Multiplayer opens the existing player-name
flow; **Back** returns to mode selection. Saved multiplayer sessions resume
directly. Choose your color and time limit, then select or drag a piece with
a mouse or touch input. You can view the last move, resign, start another game,
or watch multiplayer as a guest when its board is full.

Computer games run entirely in the browser. The bundled `chess.js` library
enforces standard chess rules, including castling, en passant, checkmate and
draws. The simple opponent uses a two-ply alpha-beta search with material and
basic pawn-development/centralization scoring. It is not intended to be a
strong chess engine. Pawns automatically promote to queens. Computer games
have no configurable engine or level and are not saved across page reloads.
Multiplayer rules, clocks, and moves remain server-controlled.

The UI uses bundled Bootstrap 5 controls and responsive layouts. The square
board fits the available width and resizes with the screen; player names,
clocks and captured pieces sit outside the canvas and wrap on small screens.
Custom CSS only disables browser pan/zoom gestures on the interactive board.
The compact footer displays `Chess v<version>` from `package.json`, alongside
the existing exit action. Copyright information appears in the native Help
dialog styled with Bootstrap.

Multiplayer requires MynaAPIServer with its chess service. Local computer play
does not call the server's chess endpoints or require a server chess engine.
Translations and account features still come from MynaAPIServer. The help dialog
contains bundled German and English instructions selected using the current language.
If a name requires authentication, the game opens TsMynaPortal at
`/desktop/?return=chess` in the same tab. After sign-in it returns to `/chess/`
and joins automatically only if the signed-in account matches the requested
name. A different account produces an error without joining.

## Development

Use Node.js 24. Run `npm ci` to install dependencies and `npm start` to start the Vite development server on port 8080. Run MynaAPIServer at `http://localhost:5000`; Vite proxies `/api` and `/locale` to it.

Run `npm test` for regression tests, `npm run typecheck` to type-check the TypeScript integration code, and `npm run build` to generate the static site in `dist`. The migrated JavaScript gameplay is not type-checked.

Deploy `dist` with the MynaAPIServer `/api/chess` and `/api/pwdman` endpoints and its `/locale` resources available at the same origin.
For portal sign-in, deploy the game at `/chess/` and a compatible TsMynaPortal
at `/desktop/` on the same origin (including the port). Local testing also
requires a single origin that proxies both Vite applications; opening them on
separate ports directly does not share the login session.
On startup, Chess uses the portal's current language from the same tab and
origin; without it, the existing saved-language and browser-language fallbacks apply.

The **Build TsChess** GitHub Actions workflow can be run manually to build the application and download the `dist` artifact.

## License and third-party notices

Copyright (c) 2026 Niels Stockfleth. Licensed under GPL-3.0-only; see [`LICENSE`](LICENSE) and [third-party notices](docs/third-party-notices.md) for the principal software libraries and build tools used by the project.
