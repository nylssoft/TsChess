# TsChess

TsChess is a browser-based Chess project scaffold built with TypeScript and Vite. The gameplay implementation will be added later.

## Development

Use Node.js 24. Run `npm ci` to install dependencies and `npm start` to start the Vite development server on port 8080. The `/api` path is proxied to `http://localhost:5000` for future API integration.

Run `npm run typecheck` to type-check the source and `npm run build` to generate the static site in `dist`.

The **Build TsChess** GitHub Actions workflow can be run manually to build the application and download the `dist` artifact.

## License and third-party notices

Copyright (c) 2026 Niels Stockfleth. Licensed under GPL-3.0-only; see [`LICENSE`](LICENSE) and [third-party notices](docs/third-party-notices.md) for the principal software libraries and build tools used by the project.
