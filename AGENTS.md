# Working in this repository

Rules for people and coding agents. `CLAUDE.md` only points here.

Two products, one code base: the engine and self-host studio (`src/`, `app/`), and the hosted service around it (`saas/`). Map: `docs/ARCHITECTURE.md`.

## Engine
- Node 22+, TypeScript run directly by Node (no build, no enums). Pipeline stages live in `src/pipeline/`, swappable providers in `src/providers/`, per-format prompts and themes in `formats/`.
- Dry run: `npm run new -- howto "topic"` then `npm run run -- <slug>`.
- Compositions follow HyperFrames rules: timed elements need `data-start`/`data-duration`, one paused GSAP timeline on `window.__timelines["main"]`, no `Math.random`/`Date.now`.
- Never publish a `[mock]` script; QA fails it on purpose.
- `script.json` changes ONLY through `commitScript` (`engine/history.ts`). Pipeline state = content hashes in `manifest.json` (`engine/graph.ts`); a step is fresh iff its recorded input hashes equal the current ones.
- `writeJson` must stay an in-place write: the Docker image links `config/studio.local.json` to the /data volume.

## Hosted service
- PHP 8.1+, no framework. Limits are decided only in `saas/src/Plan.php`. Payment providers implement `saas/src/Pay/Provider.php`.
- A new `/api` request must be allowed in `Gateway.php`; anything not listed is refused.
- Database changes are new files in `saas/migrations`. Never edit one that has been released.
- `saas/profiles/cpanel.env` keeps rendering inside shared hosting's limits (about 100 threads, no programs in `/tmp`). Do not raise its values, and do not start more processes per video, without the `cpanel` job in CI passing.
- The renderer (`src/saas/worker.ts`) gets no secrets and no internet. Keep it so.
- Secrets live in `saas/.env` or encrypted in the database. Never in git, logs, error messages or a release.

## App
- Flutter, one code base. `isSaas` separates hosted from self-host. The Android app shows no prices and no links to pay.
- Version: change it only with `npm run set-version -- x.y.z`; it writes four files that must agree (tests check).

## Words
- Text people read follows `docs/WORDING.md`. No names or styles of other channels, no invented reviews or numbers.

## Before you finish
- `npm test`, `npm run test:saas`, `(cd app && flutter analyze && flutter test)`.
- Update the docs that describe what you changed. A new setting goes in its example file (`docs/SETTINGS.md` says which), a new page in `docs/README.md`; `tests/docs.test.ts` checks both, and links and commands too.

## Releases
- `npm run release:cpanel`, `release:vps` and `release:selfhost`; guides in `docs/RELEASE-*.md`. They refuse uncommitted changes and failing tests. Do not work around that.
- Pushing, tagging and publishing are the owner's decision. Never do them without being asked.
