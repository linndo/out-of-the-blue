# Psst

A web app for groups who collect gift ideas for each other all year round,
without the recipients ever finding out. Made for families, friends and Secret
Santa rounds.

The app's interface is in German.

|                                                       Group                                                        |                                                              Person                                                              |                                                  Add an idea                                                  |                                       Secret Santa                                       |
| :----------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------: |
| <img src="docs/bilder/gruppe.png" width="200" alt="Group page: every person is a gift box, your own stays closed"> | <img src="docs/bilder/person.png" width="200" alt="A person's page with preferences and ideas, one already claimed, one vetoed"> | <img src="docs/bilder/festhalten.png" width="200" alt="Adding a new idea, with similar entries listed below"> | <img src="docs/bilder/los.png" width="200" alt="A drawn Secret Santa name in dark mode"> |

## Features

- **Save ideas and preferences** with a photo, link preview and price. This also
  works offline: entries are sent once you are back online.
- **Coordinate:** comment, veto an idea ("Ben already has one") or mark it as "I'm
  buying this", so nobody gives the same present twice.
- **Keep track of occasions** and the ideas that go with them.
- **Run a Secret Santa** with a budget, exclusions and a draw.
- **Start without signing up.** An account is optional. It protects your profile
  and connects multiple devices.

## Secrecy

A profile never learns what others have saved for it, or even that anything
exists. The backend alone enforces this:

- Only one module, [`apps/api/src/visibility`](apps/api/src/visibility), reads
  and writes the secret tables. A lint rule forbids access from anywhere else.
- Requesting a hidden idea returns exactly the same response as requesting one
  that does not exist.
- The ["Spicktest"](apps/api/test/spicktest.test.ts) (German for "peeking test")
  calls every read endpoint as every device and compares the responses with and
  without entries about that profile. They must be identical. New endpoints are
  covered automatically.

## Getting started

You need [Node.js](https://nodejs.org) 26 or later, [pnpm](https://pnpm.io) and
[Docker](https://www.docker.com) for the database.

```sh
pnpm install
pnpm dev
```

The app then runs at <http://localhost:5173>. In a second terminal, `pnpm seed`
creates two sample groups and prints their invite links. Sign-in codes appear in
the `pnpm dev` terminal.

## Hosting it on your own computer

`pnpm server` runs the production build with its own database, separate from any
development data, and makes it available to every device on the same network. It
creates a backup every night. `pnpm server restore` brings one back. The
[operations guide](docs/betrieb.md) (in German) has the details.

## Running the checks

```sh
pnpm --filter @psst/web exec playwright install chromium webkit   # once
pnpm check
```

`pnpm check` runs the type checker, the linter and all tests. The database has to
be running (`pnpm db:up`). The backup test starts a second, temporary database in
Docker.

## Project structure

```
apps/api            Backend: Hono, Drizzle, PostgreSQL, Better Auth
apps/web            Frontend: React, Vite, TanStack Router and Query, Tailwind CSS
packages/contract   Zod schemas for all inputs and outputs, all app texts
infra               Docker Compose for development and self-hosting
scripts             Start scripts, backup and restore
docs                Specification, decisions and designs
```

The documentation is in German:

- [Specification](docs/spezifikation.md): what the app has to do and why
- [Decisions](docs/entscheidungen.md): what was settled along the way
- [Designs](docs/entwuerfe): colours, gift boxes and screens
- [Operations](docs/betrieb.md): self-hosting, backup and restore

## Status

The app is in development. It can be hosted on a home network. Before it can go
live on the internet, it still needs email delivery and a public HTTPS address.
