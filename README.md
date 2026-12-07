# Classifier UI

An OpenWebUI-style playground for **testing local classifier models**, such as the
[Falconsai NSFW image classifier](https://huggingface.co/Falconsai/nsfw_image_detection)
in int8 ONNX. Everything runs on-device with ONNX Runtime Web (WASM or WebGPU). It works
in a browser or as an Electron desktop app, and no inputs are uploaded anywhere.

## Features

- **Chat-style testing.** Drop, paste or attach images, or type text. Each input gets a
  result card per model with the top labels, score bars, latency and the dtype/device it
  ran on. Chats are kept in IndexedDB and listed in the sidebar.
- **Side-by-side comparison.** Select several models in the header picker to run every
  input through all of them, for example Falconsai vs AdamCodd NSFW, or int8 vs fp32 of
  the same model.
- **Models**
  - Seeded with Falconsai NSFW (int8), AdamCodd ViT NSFW (int8), Toxic BERT (int8) and
    DistilBERT SST-2 (int8).
  - **Add from Hugging Face**: search transformers.js-compatible image/text classifiers.
    Available ONNX variants (`int8`, `q8`, `uint8`, `fp16`, `fp32`, `q4`…) are detected
    from the repo.
  - **Import local folder**: pick an Optimum/transformers.js export (`config.json`,
    `preprocessor_config.json` or `tokenizer.json`, `onnx/model*.onnx`). The files are
    stored in IndexedDB and served to the inference worker without touching the network.
  - Switch dtype and backend (WASM/WebGPU) per model. Load or unload sessions manually.
- **Batch evaluation.** Point it at a folder laid out as `dataset/<label>/*.jpg` (or a
  `.jsonl` file with `{"text","label"}` rows) to get accuracy, per-label
  precision/recall/F1, a confusion matrix, mean/p95 latency, a sortable results table and
  a CSV export.
- **Flagging.** Configurable "unsafe" labels and threshold highlight hits in red.

## Stack

| Concern  | Choice                                                                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI       | React 19, [shadcn/ui](https://ui.shadcn.com) registry components (Radix, Nova preset), Tailwind CSS v4                                                    |
| Routing  | TanStack Router (file-based, hash history so the same build works on any static host and in Electron)                                                     |
| Data     | TanStack Query (Hub search/metadata), TanStack Form (add-model form), TanStack Table v9 (batch results), Dexie/IndexedDB (chats, models, local model files) |
| Inference | `@huggingface/transformers` v4 in a module Web Worker → ONNX Runtime Web. The WASM binaries are self-hosted, so the app works offline once weights are cached |
| Desktop  | Electron with a privileged `app://` protocol (secure context and cross-origin isolated, so ORT gets multi-threaded WASM), packaged with electron-builder |
| Tests    | Vitest (unit), Playwright (browser e2e + Electron smoke test that runs real inference)                                                                    |

## Getting started

```bash
npm install
npm run dev            # http://localhost:5173 (cross-origin isolated → multi-threaded WASM)
npm run dev:electron   # Vite + Electron with HMR
```

| Script                       | What it does                                                    |
| ---------------------------- | --------------------------------------------------------------- |
| `npm run build`              | Type-check and build the static web app into `dist/`            |
| `npm run preview`            | Serve `dist/` with the COOP/COEP headers                         |
| `npm run start:electron`     | Run Electron against the production build (run `build` first)   |
| `npm run dist:electron`      | Build installers into `release/` (dmg / nsis / AppImage)        |
| `npm test`                   | Unit tests                                                      |
| `npm run test:e2e`           | Playwright browser tests (downloads the Falconsai int8 weights) |
| `npm run test:e2e:electron`  | Electron smoke test against the packaged renderer               |
| `npm run lint` / `typecheck` | ESLint / `tsc -b`                                               |

Add more shadcn components with `npx shadcn@latest add <name>`.

### Using your own model

Export it to ONNX in transformers.js layout and quantize it if you like:

```bash
pip install "optimum[onnxruntime]"
optimum-cli export onnx --model Falconsai/nsfw_image_detection --task image-classification out/
# move out/model.onnx to out/onnx/model.onnx; quantized variants go next to it as onnx/model_int8.onnx, etc.
```

Then use **Models → Import local folder** and pick `out/`. ONNX files at the folder root
are moved into `onnx/` automatically.

## CI/CD

- **`ci.yml`** (push to `main`, PRs): lint, Prettier, typecheck, unit tests, web build;
  Playwright e2e in Chromium (runs real int8 inference); an Electron matrix on
  Ubuntu/macOS/Windows that runs the Electron smoke test and uploads unsigned installers
  as artifacts.
- **`pages.yml`**: deploys `dist/` to GitHub Pages. To opt in, set **Settings → Pages →
  Source: GitHub Actions** and add the repository variable `DEPLOY_PAGES=true`. Pages
  can't send COOP/COEP headers, so the hosted build falls back to single-threaded WASM.
- **`release.yml`**: pushing a `v*` tag builds installers on all three OSes and attaches
  them to a GitHub Release. Builds are unsigned until you add `CSC_LINK` /
  `CSC_KEY_PASSWORD` (and Apple notarization) secrets.
- **Dependabot**: weekly npm and Actions updates, grouped.

CI installs with `NPM_CONFIG_IGNORE_SCRIPTS=true`. No dependency needs an install script:
Electron downloads its binary on first launch and Playwright installs browsers
explicitly. Locally, npm 11's `allowScripts` in `package.json` serves the same purpose.

## Project layout

```
electron/            main process + preload (compiled by scripts/electron.mjs with esbuild)
src/inference/       worker protocol, classifier.worker.ts, client + runner
src/lib/             types, Dexie DB, Hub API, dtype detection, local-model import, metrics
src/routes/          TanStack Router file routes: /, /c/$chatId, /models, /batch, /settings
src/components/      app UI (chat, models, batch) on top of src/components/ui (shadcn)
e2e/, e2e-electron/  Playwright tests
```
