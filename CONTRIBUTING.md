# Contributing

Thanks for helping. Bug reports, model compatibility reports and pull requests are all
welcome.

## Reporting issues

- **Bugs**: say whether it's the desktop app or the browser build, your OS and GPU,
  and the steps to reproduce. For desktop crashes, start the app from a terminal and
  include its output.
- **A model doesn't work**: give the Hugging Face repo id, which runtime you used
  (Browser, Python or API) and the error shown on the Models page. For the Python
  runtime, include the log from **Policy & settings → Python runtime**.
- **Security problems**: please don't open a public issue. See [SECURITY.md](SECURITY.md).

## Development setup

You need Node.js 22 or later. For the Python runtime you also need
[uv](https://docs.astral.sh/uv/) (or let the app install it).

```bash
npm install
npm run dev            # web app at http://localhost:5173
npm run dev:electron   # desktop app with hot reload
```

## Before opening a pull request

Run the same checks as CI:

```bash
npm run lint
npm run format:check   # or `npm run format` to fix
npm run typecheck
npm test
npm run test:e2e             # browser end-to-end tests (downloads small models)
npm run test:e2e:electron    # desktop end-to-end tests
```

If you touch the Python runtime (`electron/python-runtime.ts`,
`python/verifier_server.py`), also run
`PYTHON_E2E=1 npm run test:e2e:electron`. It installs PyTorch, which is a large
download the first time.

Guidelines:

- Keep pull requests focused. Add or update tests for behaviour you change: unit
  tests live in `src/lib/__tests__`, browser tests in `e2e/` and desktop tests in
  `e2e-electron/`.
- UI components come from [shadcn/ui](https://ui.shadcn.com)
  (`npx shadcn@latest add <name>`). Prefer them over custom widgets.
- The renderer never gets Node.js access. Anything that needs the OS goes through
  the narrow, typed bridge in `electron/preload.ts` / `src/lib/desktop-api.ts`, and
  every IPC handler checks that the call comes from the app's own pages.
- Don't commit model weights, API keys or test images you don't have the rights to.

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
