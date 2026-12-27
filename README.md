# Gakufu

A sheet music editor for one person who plays piano, recorder, and guitar. Gakufu (楽譜) is Japanese for sheet music.

## Working on it

Node comes from `.node-version` and pnpm from `packageManager` in `package.json`.

- `pnpm install` installs everything.
- `pnpm test` runs the unit tests with Node's test runner.
- `pnpm typecheck` type-checks every package.
- `pnpm lint` runs oxlint and checks formatting; `pnpm format` formats.

## Layout

- `packages/core` is the score: its model, tick arithmetic, every edit as a function from a score to a new score, and sample scores. It is pure TypeScript with no DOM and imports nothing from the other packages, so everything in it runs under Node's test runner.

Packages export their TypeScript source directly; nothing is built before it is used.
