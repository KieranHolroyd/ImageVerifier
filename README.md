# Image Verifier

[![CI](https://github.com/KieranHolroyd/openwebui-classifier/actions/workflows/ci.yml/badge.svg)](https://github.com/KieranHolroyd/openwebui-classifier/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/KieranHolroyd/openwebui-classifier)](https://github.com/KieranHolroyd/openwebui-classifier/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Verify images on your own machine with AI detectors for content safety (NSFW, violence) and authenticity (AI-generated images, deepfakes). Drop in images or folders, and each image comes back **Passed**, **Needs review**, or **Failed** against a configurable policy. Detectors run in the browser (ONNX Runtime Web on WASM or WebGPU), in a local Python runtime in the desktop app (PyTorch on CUDA, ROCm, Apple MPS, or CPU for any Hugging Face image classifier), or via external APIs when you want to compare hosted services with local models.

![Verification results showing per-image verdicts and detector scores](docs/screenshots/verification.png)

| Hugging Face catalogue | Policy & settings |
| --- | --- |
| ![Add from Hugging Face catalogue with Browser and Python badges](docs/screenshots/catalogue.png) | ![Policy & settings page with the Python runtime card](docs/screenshots/settings.png) |

## Download and install

### Desktop app

Download the installer for your OS from [GitHub Releases](https://github.com/KieranHolroyd/openwebui-classifier/releases):

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon) | `image-verifier-<version>-mac-arm64.dmg` | Drag to Applications |
| macOS (Intel) | `image-verifier-<version>-mac-x64.dmg` | Drag to Applications |
| Windows (x64) | `image-verifier-<version>-win-x64.exe` | NSIS installer; lets you choose the install directory |
| Linux (x86_64) | `image-verifier-<version>-linux-x86_64.AppImage` | Single executable image |

Builds are currently unsigned, so your OS will warn on first launch:

- **macOS**: right-click `Image Verifier.app` and select **Open**, or remove the quarantine attribute in Terminal:
  ```bash
  xattr -d com.apple.quarantine "/Applications/Image Verifier.app"
  ```
- **Windows**: in the SmartScreen prompt, select **More info → Run anyway**.
- **Linux**: make the AppImage executable before running:
  ```bash
  chmod +x image-verifier-*-linux-x86_64.AppImage
  ```

### Browser build

Image Verifier also builds as a static web app for modern browsers (it is tested in Chromium). It works best when served with cross-origin isolation headers (`COOP`/`COEP`) so ONNX Runtime Web can use multi-threaded WASM; without them, it falls back to single-threaded WASM.

PyTorch-only Hugging Face models require the desktop app's Python runtime. External API detectors in the browser build also require the target endpoint to allow CORS.

## Features

- **Verify images.** Drop images or whole folders anywhere in the window, paste with `Ctrl+V`, or browse. Dropping onto an open verification adds to it; dropping anywhere else starts a new one. Each verification shows summary tiles (failed, review, passed), a verdict filter, and a card per image with each detector's result. Open an image for the full breakdown—every label score with policy thresholds marked, latency, and dtype/device—and step through images with `←`/`→`. History is stored in IndexedDB and can be exported as CSV.
- **Per-verification and default detectors.** Toggle default detectors on the home page or the **Models** page, or override them for a single verification from its detector menu. Enabling a detector after images are already verified offers to backfill it onto them. Use **Re-run all** to re-check every image or **Re-run** in the detail panel for one image.
- **Configurable policy.** Each detector has **failing labels** (such as `nsfw`, `artificial`, `Deepfake`). Risk is the highest score among its failing labels: at or above the fail threshold marks the image **Failed**, between the review and fail thresholds marks it **Needs review**, and below review marks it **Passed**. An image takes the worst verdict across its detectors. Failed images are blurred until revealed (configurable), and verdicts recompute live when you change thresholds or failing labels.
- **Built-in and Hugging Face detectors**, grouped under Content safety, Authenticity, or Custom:
  - Seeded with four `int8` ONNX models: Falconsai NSFW, AdamCodd ViT NSFW, SMOGY AI-image detector, and Deepfake detector v2 (the first and third are enabled by default).
  - **Add from Hugging Face**: browse NSFW, violence, AI-generated, and deepfake classifiers (merged from curated searches, most downloaded first) or search any `image-classification` model on the Hub. Each entry is badged with where it runs—**Browser** (ONNX weights), **Python** (Transformers or `timm` PyTorch weights), **Custom code** (repo ships Python that only runs after you opt in)—or why it cannot run (for example, an unsupported framework or missing `config.json`). Failing labels, category, and available ONNX variants (`int8`, `q8`, `uint8`, `fp16`, `fp32`, `q4`, `q4f16`, `bnb4`) are detected automatically.
  - **Connect an API**: OpenAI Moderation (`omni-moderation-latest`), Hugging Face Inference (serverless or dedicated endpoint), Sightengine, Azure AI Content Safety, Hive Moderation, or any **Custom HTTP API** (multipart, raw binary, JSON base64, or JSON data URL; scores extracted automatically or at a JSON path you specify). **Test** checks the endpoint with a sample or chosen image, and returned labels are saved for the failing-labels picker.
  - **Import local folder**: load an Optimum/Transformers.js export (`config.json`, `preprocessor_config.json`, `onnx/model*.onnx`) into IndexedDB so it runs completely offline.
  - Per-model controls for failing labels, category, weights/dtype, device (WASM/WebGPU for ONNX; GPU/CPU and `fp16`/`fp32` for Python), and manual load/unload.
- **Evaluate a model.** Point the evaluation page at a labelled folder (`dataset/<label>/*.jpg`) to measure accuracy, per-label precision/recall/F1, a confusion matrix, mean/p95 latency, a sortable results table, and CSV export.

## Privacy

- **Images stay on your device**, except for external API detectors you connect—each image you verify with an API detector is sent to that provider.
- **Model downloads** come from Hugging Face when you add or run Hub models.
- **No telemetry.** The app sends no usage analytics, and the Python sidecar sets `HF_HUB_DISABLE_TELEMETRY=1`.
- **Where data lives:**
  - Verification history, model configuration, imported local ONNX folders, and cached ONNX weights live in the browser profile or Electron app data folder (IndexedDB and Cache Storage).
  - The desktop app's Python virtual environment (`python-env/`) and optional app-private `uv` (`uv/`) live in the Electron app data folder.
  - PyTorch model weights are cached in `~/.cache/huggingface`.
- **API keys:**
  - In the desktop app, keys are encrypted with the OS keychain (`safeStorage`) before storage and decrypted only in the main process when a request is sent. If no keychain is available (for example, Linux without a Secret Service keyring), the app warns you and stores the key unencrypted.
  - In the browser build, keys are stored unencrypted in the browser profile.

## Limitations and responsible use

- **Scores are probabilities, not ground truth.** Detector models are imperfect and reflect biases in their training data. Do not use Image Verifier's verdicts as the sole basis for consequential decisions about people.
- **False positives and false negatives are common.** Content-safety models can flag benign images (art, medical photos, swimwear, varying skin tones) and miss harmful ones. AI-generated image and deepfake detectors are easily fooled by cropping, resizing, recompression, or newer generators, and degrade quickly as generation tools change.
- **Check model licenses.** Image Verifier does not redistribute model weights. Each model on Hugging Face carries its own license and terms—verify them before production or commercial use.
- **Untrusted model code.** Custom-code Hugging Face repositories (`trust_remote_code`) execute their own Python on your machine and require explicit opt-in in the app. Pickle-based PyTorch weight files (`.bin`, `.pt`) can also execute code when loaded. Only run models from authors you trust.

## GPU (WebGPU)

- **Desktop app**: on Linux under Wayland, Electron launches with `--enable-unsafe-webgpu` and `--enable-features=Vulkan`, because Chromium blocklists WebGPU on Linux by default. On X11 those flags stay off (Vulkan disables GPU compositing there and still finds no adapter). Override with `IMAGE_VERIFIER_VULKAN=1` (force on) or `IMAGE_VERIFIER_VULKAN=0` (force off). Windows (D3D12) and macOS (Metal) need no flags. When Vulkan is enabled, Electron also passes `--disable-accelerated-2d-canvas` so canvas image decoding does not read back as all zeros; the inference worker rejects blank decodes rather than classifying a black image.
- **Chrome on Linux**: enable `chrome://flags/#enable-unsafe-webgpu` and `#enable-vulkan`.
- **Use `fp16` (or `fp32`) weights on WebGPU.** ONNX Runtime's WebGPU backend lacks kernels for the dynamic-quantization ops in `int8`/`q8`/`uint8` graphs, causing CPU fallbacks that run slower than WASM. Switching a model to WebGPU selects `fp16` automatically when available. On an RX 7800 XT, a ViT check drops from ~160 ms (WASM `int8`) to ~22 ms (WebGPU `fp16`).
- Check **Policy & settings → Browser runtime** to see which adapter the app detected.

## Python runtime (desktop app)

Most image classifiers on Hugging Face ship PyTorch weights only. **Policy & settings → Python runtime → Install** creates a private Python 3.12 virtual environment in the app data folder using [uv](https://docs.astral.sh/uv/):

- **Requires `uv`.** If `uv` is not already installed, the Settings card can fetch Astral's installer directly into the app's data folder without modifying your shell profile.
- **Accelerator selection.** Auto-detects ROCm on Linux with an AMD GPU (using the newest ROCm wheel index on `download.pytorch.org`), CUDA on Linux/Windows with an NVIDIA GPU, MPS on Apple Silicon, or CPU otherwise. You can pick an accelerator manually if auto-detection is wrong.
- **Packages and disk space.** Installs `torch`, `torchvision`, `transformers`, `timm`, `accelerate`, `pillow`, `safetensors`, and `huggingface_hub`. Expect ~1 GB on disk for the CPU build and several GB for GPU builds—the ROCm build takes ~18 GB on disk, mostly per-GPU-architecture libraries. Install logs stream into the Settings card.
- **Execution.** The app runs `python/verifier_server.py` as a JSON-lines stdio sidecar. It downloads only the files a model needs into `~/.cache/huggingface` and supports Transformers models (including `TimmWrapper`), `timm` Hub models, and custom-code models. If a custom-code model imports a package missing from the environment, the model row offers to install it while keeping `torch` and `torchvision` pinned.
- On an RX 7800 XT with ROCm, ViT, SigLIP, and `timm` checks take 8–20 ms, and an EVA02 check takes ~47 ms.

## API detectors

Supported providers:

- **Hugging Face Inference** (serverless Inference Providers or a dedicated Inference Endpoint)
- **OpenAI Moderation** (`omni-moderation-latest`)
- **Sightengine** (nudity, gore, weapons, AI-generated, deepfake)
- **Azure AI Content Safety** (Hate, SelfHarm, Sexual, Violence)
- **Hive Moderation** (synchronous v2 task API)
- **Custom HTTP API** (multipart form, raw binary, JSON base64, or JSON data URL; automatic score discovery or dot-path extraction)

In the desktop app, API requests go through Electron's main process, so endpoints do not need CORS and keys stay protected by the OS keychain. In the browser build, requests use `fetch` directly (the endpoint must allow CORS) and keys are stored unencrypted in the browser profile.

## Upgrading from earlier builds

Desktop app data (verification history, models, and the Python runtime) from earlier `Classifier UI` or `openwebui-classifier` folders is moved automatically to the new Image Verifier data folder on first launch. Existing IndexedDB databases and settings are preserved.

## Development

Requires **Node.js 22+**. For the Python runtime, install [uv](https://docs.astral.sh/uv/) (or let the desktop app install its own copy).

```bash
npm install
npm run dev            # web app at http://localhost:5173 (COOP/COEP enabled)
npm run dev:electron   # Vite + Electron with HMR
```

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server with COOP/COEP headers (multi-threaded WASM) |
| `npm run dev:electron` | Run Vite and Electron together with HMR |
| `npm run build` | Type-check and build the static web app into `dist/` |
| `npm run preview` | Serve `dist/` with COOP/COEP headers |
| `npm run start:electron` | Run Electron against the built renderer (run `build` first) |
| `npm run dist:electron` | Package installers into `release/` (dmg / nsis / AppImage) |
| `npm test` | Run Vitest unit tests |
| `npm run test:e2e` | Playwright browser tests (downloads default `int8` weights) |
| `npm run test:e2e:electron` | Electron Playwright tests (runs one app instance at a time; set `PYTHON_E2E=1` to also install the Python runtime and test PyTorch models) |
| `npm run lint` | Run ESLint |
| `npm run format:check` | Check Prettier formatting on `.ts`/`.tsx` (`npm run format` to fix) |
| `npm run typecheck` | Run `tsc -b` |

Add shadcn/ui components with `npx shadcn@latest add <name>`.

### Stack

| Area | Choice |
| --- | --- |
| UI | React 19, [shadcn/ui](https://ui.shadcn.com) (Radix, Nova preset), Tailwind CSS v4 |
| Routing | TanStack Router (file-based, hash history for static hosts and Electron) |
| Data | TanStack Query, TanStack Form, TanStack Table v9, Dexie (IndexedDB) |
| Inference | `@huggingface/transformers` v4 in a Web Worker (self-hosted ONNX Runtime Web WASM), `uv`-managed Python sidecar (desktop), main-process HTTP client (APIs) |
| Desktop | Electron serving `dist/` over a cross-origin-isolated `app://` scheme; packaged with `electron-builder` |
| Tests | Vitest (unit), Playwright (browser and Electron e2e) |

### Using your own model

Export any compatible image classifier to ONNX in Transformers.js layout (optionally quantized):

```bash
pip install "optimum[onnxruntime]"
optimum-cli export onnx --model Falconsai/nsfw_image_detection --task image-classification out/
# Place weights under out/onnx/model.onnx (or model_int8.onnx, etc.)
```

Then open **Models → Import local folder** and select `out/`. ONNX files at the folder root are placed under `onnx/` automatically on import.

### Project layout

```text
build/               app icons (icon.svg, icon.png)
docs/                documentation assets and screenshots
electron/            main process, preload bridge, python-runtime.ts (built via scripts/electron.mjs)
python/              verifier_server.py: Python runtime sidecar (shipped as an extraResource)
src/inference/       worker protocol, classifier.worker.ts, client, API client, runner
src/lib/             types, Dexie DB, verdict policy, Hub API, API providers, dtypes, local import, metrics, CSV report
src/routes/          TanStack Router routes: /, /c/$chatId, /models, /batch, /settings
src/components/      application UI on top of src/components/ui (shadcn)
e2e/, e2e-electron/  Playwright browser and Electron tests
```

### CI/CD

- **`ci.yml`** (push to `main` and PRs): runs lint, Prettier check, typecheck, unit tests, web build, Chromium Playwright e2e (with real `int8` inference), and an Electron matrix on Ubuntu, macOS, and Windows that runs the Electron smoke test and uploads unsigned installers as artifacts.
- **`pages.yml`**: deploys `dist/` to GitHub Pages when opted in (**Settings → Pages → Source: GitHub Actions** and repository variable `DEPLOY_PAGES=true`). GitHub Pages cannot send COOP/COEP headers, so the hosted build runs single-threaded WASM.
- **`release.yml`**: pushing a `v*` tag builds installers for macOS, Windows, and Linux and publishes them to a GitHub Release. Builds remain unsigned unless signing secrets (`CSC_LINK`, `CSC_KEY_PASSWORD`, and Apple notarization secrets) are configured.
- **Dependabot**: weekly grouped updates for npm and GitHub Actions.

CI runs `npm ci` with `NPM_CONFIG_IGNORE_SCRIPTS=true`. Locally, npm 11's `allowScripts` in `package.json` restricts install scripts similarly; Electron downloads its binary on first launch and Playwright installs browsers explicitly.

## Contributing, security, and changelog

- **Contributing**: see [CONTRIBUTING.md](CONTRIBUTING.md)
- **Security**: report vulnerabilities privately—see [SECURITY.md](SECURITY.md)
- **Changelog**: see [CHANGELOG.md](CHANGELOG.md)

## License

MIT — see [LICENSE](LICENSE).

## Acknowledgements

- [Transformers.js](https://huggingface.co/docs/transformers.js) (`@huggingface/transformers`) and [ONNX Runtime](https://onnxruntime.ai/)
- Seeded model authors and ONNX converters on Hugging Face: [Falconsai](https://huggingface.co/Falconsai/nsfw_image_detection), [AdamCodd](https://huggingface.co/AdamCodd/vit-base-nsfw-detector), the SMOGY AI-image detector ([ONNX export](https://huggingface.co/onnx-community/SMOGY-Ai-images-detector-ONNX)), prithivMLmods ([Deepfake detector v2 ONNX export](https://huggingface.co/onnx-community/Deep-Fake-Detector-v2-Model-ONNX)), and [onnx-community](https://huggingface.co/onnx-community)
- [shadcn/ui](https://ui.shadcn.com)
- [Lucide](https://lucide.dev) (shield-check app icon glyph, ISC License)
