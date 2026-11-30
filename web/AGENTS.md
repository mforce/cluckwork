# AGENTS.md: `web/`

Rules for the React SPA. The root [`AGENTS.md`](../AGENTS.md) applies too.

## Text and styling

- When you remove a presentational transform (`text-transform`, casing), check every string it transformed in every locale.
- Help or glossary prose that names a control uses that control's label word in each locale. Look the label up per locale. Nothing checks this. → [`688-i18n-help-label-pairing.md`](../docs/decisions/688-i18n-help-label-pairing.md)
- Before you style a selector, count its call sites: `grep -rn "<class>" web/src --include='*.tsx'`. Record the count in the design. Zero means your change does nothing on screen; zero is legitimate only for deliberate groundwork, and that decision is recorded before merge. Before you delete one, grep the whole repo: `git grep -n "<class>" -- ':!web/src/styles.css' ':!web/src/styles/'`. The Playwright harness selects by class too.
- Retire a style-guard assertion only together with the CSS it reads, and name its successor guard or record the coverage loss. A postcss assertion left behind after MUI replaced its selector stays green with nothing to test. → [`824-style-guard-conversion.md`](../docs/decisions/824-style-guard-conversion.md)

## Glossary

- Every `specs/product/GLOSSARY.md` term needs an in-app glossary entry (`glossary<Key>Term` and `Def` in en, es and tl, in `helpGlossary.ts`) or a `SPEC_ONLY` row in `glossaryCoverage.ts` whose reason says why users never meet it. To clear a `NOT_YET` row, add the entry, delete the row and lower the pinned count.

## Data loading

- A screen reads data through `useLatestLoad` or `usePagedList`, and a dialog writes through `useDialogAction`. Never `await` or `.then(` inside a `useEffect`. The lint rule cannot see an async helper defined outside the effect, or a write followed by a refresh in an event handler; use the hooks there too.

## API layer

- `src/api/client.ts` is the facade over the transport (`session`, `refresh`, `request`, `errors`, `types` and the rest of `src/api/`). Outside `src/api/`, code imports only `api/client` and the endpoint modules built on it: `api/cluckwork`, `api/oauth` and `api/errorReport`. A module under `src/api/cluckwork/` imports only `../client`, its siblings and helpers under `../../lib/`; `oauth.ts`, `errorReport.ts` and the `cluckwork.ts` barrel import only `./client`, `./cluckwork/<module>` and helpers under `../lib/`. When a caller needs a transport export, re-export it from `client.ts`. Test code may import the internals. Outside `src/api/`, product code imports nothing from a `test/` or `tests/` folder, which the rules do not read. Lint holds this (#1482).

## Lint

- `npm run lint` runs ESLint from its own install in `web/lint/`. Run `npm ci --prefix lint` once.
- Never silence a structure rule (the API facade, `cluckwork/*`, `max-lines`) with an `eslint-disable` comment; fix the code. A row in `lint/structure-rules.test.mjs` lints `src/` with inline configuration off and fails on any violation of the facade rule or the `cluckwork/` rules that a comment hid. Each structure rule has rows in `lint/structure-rules.test.mjs`, which CI runs with every `lint/*.test.mjs`.
- `max-lines` holds `FileSizeLimitTests`' limits: 500 lines, 1,500 for test code. Split a file that goes over it; its message cannot say so. The legacy test files are suppressed for it, and `FileSizeLimitTests` holds each to its cap.
- `web/lint/eslint-suppressions.json` may only shrink. The one exception is a rule the base config did not apply to a file: its entry may record at most the sites that rule finds in the file's base source. Never run `--suppress-all` or `--suppress-rule` to admit a new violation. After you fix a suppressed violation, run `npm run lint -- --prune-suppressions`, and delete entries for deleted files by hand.
- Never fix an `exhaustive-deps` finding with auto-fix. A wrong dependency array can loop renders.
