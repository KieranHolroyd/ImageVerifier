# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-07

First public release.

### Added

- Image verification: drop images or folders anywhere in the window, paste or browse.
  Each image is checked by every enabled detector and marked Passed, Needs review or
  Failed against a configurable policy (fail and review thresholds, failing labels per
  model). Failed images are blurred until revealed.
- Verifications saved in the browser profile, with summary tiles, a verdict filter, a
  per-image breakdown, Re-run (one image or all) and CSV export.
- Detectors you can enable per verification or by default; newly enabled detectors can
  be backfilled onto earlier images.
- Three places to run detectors:
  - In the browser with ONNX Runtime Web (WASM or WebGPU), for models with ONNX weights.
  - In a local Python runtime (desktop app) with PyTorch on CUDA, ROCm, Apple MPS or
    CPU, for Transformers, timm and custom-code models. Installed from Settings with uv.
  - On external APIs: OpenAI Moderation, Hugging Face Inference, Sightengine, Azure AI
    Content Safety, Hive, or any custom HTTP endpoint.
- A Hugging Face catalogue of NSFW, violence, AI-generated and deepfake classifiers,
  badged by where each model can run.
- Import of local ONNX model folders.
- Model evaluation against a labelled image folder: accuracy, per-label
  precision/recall/F1, confusion matrix, latency and CSV export.
- Desktop app for macOS, Windows and Linux. On Linux under Wayland it enables Vulkan
  WebGPU. API keys are encrypted with the OS keychain.

### Changed

- Renamed from "openwebui-classifier" / "Classifier UI" to Image Verifier. The desktop
  app moves data from the old folder on first launch.

[0.1.0]: https://github.com/KieranHolroyd/openwebui-classifier/releases/tag/v0.1.0
