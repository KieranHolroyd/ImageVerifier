#!/usr/bin/env python3
"""Image Verifier Python runtime.

Runs Hugging Face image classifiers that can't run in the browser (PyTorch
Transformers models, timm models, custom-code models) and answers over JSON
lines on stdin/stdout:

  request:  {"id": 1, "type": "info" | "load" | "classify" | "unload", ...}
  response: {"id": 1, "ok": true, "data": ...} | {"id": 1, "ok": false, "error": "..."}
  event:    {"event": "progress", "key": "...", "loaded": n, "total": n}

stdout carries only the protocol; anything libraries print goes to stderr.
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import sys
import threading
import time
import traceback
from pathlib import Path
from typing import Any, Callable

PROTOCOL = sys.stdout
sys.stdout = sys.stderr
_write_lock = threading.Lock()


def send(obj: dict[str, Any]) -> None:
    with _write_lock:
        PROTOCOL.write(json.dumps(obj) + "\n")
        PROTOCOL.flush()


# Heavy imports happen after the protocol is set up so import-time noise lands
# on stderr.
import torch  # noqa: E402
from huggingface_hub import HfApi, snapshot_download  # noqa: E402
from huggingface_hub.constants import HF_HUB_CACHE  # noqa: E402
from PIL import Image, ImageOps  # noqa: E402

WEIGHT_EXTS = (".safetensors", ".bin", ".pth", ".pt", ".ckpt")
# Trainer checkpoints that sit next to the weights but aren't needed.
TRAINING_STATE = ("optimizer", "scheduler", "rng_state", "training_args")


def accelerator() -> str | None:
    if torch.cuda.is_available():  # CUDA and ROCm both report as cuda
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return None


def runtime_info() -> dict[str, Any]:
    import transformers

    try:
        import timm

        timm_version = timm.__version__
    except ImportError:
        timm_version = None
    acc = accelerator()
    gpu = None
    if acc == "cuda":
        gpu = torch.cuda.get_device_name(0)
    elif acc == "mps":
        gpu = "Apple GPU (MPS)"
    return {
        "python": sys.version.split()[0],
        "torch": torch.__version__,
        "transformers": transformers.__version__,
        "timm": timm_version,
        "backend": "rocm"
        if getattr(torch.version, "hip", None)
        else ("cuda" if acc == "cuda" else acc or "cpu"),
        "gpu": gpu,
    }


# ── downloads ──────────────────────────────────────────────────────────────


def _repo_cache_dir(repo: str) -> Path:
    return Path(HF_HUB_CACHE) / ("models--" + repo.replace("/", "--"))


def _dir_size(path: Path) -> int:
    total = 0
    for root, _, files in os.walk(path):
        for f in files:
            p = Path(root) / f
            if not p.is_symlink():  # snapshots/ symlink into blobs/
                try:
                    total += p.stat().st_size
                except OSError:
                    pass
    return total


def download(key: str, repo: str, revision: str | None, code: bool) -> str:
    """Fetch config, preprocessing and weights, reporting byte progress."""
    info = HfApi().model_info(repo, revision=revision, files_metadata=True)
    files = {s.rfilename: (s.size or 0) for s in info.siblings or []}
    has_safetensors = any(f.endswith(".safetensors") for f in files)
    weight_exts = (".safetensors",) if has_safetensors else WEIGHT_EXTS

    def wanted(name: str) -> bool:
        if name.startswith(TRAINING_STATE):
            return False
        if "/" in name and not name.startswith(("onnx/",)):
            # Sub-folders (checkpoints, training runs) aren't needed, except
            # custom-code packages.
            if not (code and name.endswith(".py")):
                return False
        if name.startswith("onnx/"):
            return False
        return (
            name.endswith((".json", ".txt", ".model"))
            or name.endswith(weight_exts)
            or (code and name.endswith(".py"))
        )

    allow = [f for f in files if wanted(f)]
    total = sum(files[f] for f in allow)
    cache = _repo_cache_dir(repo)
    start = _dir_size(cache) if cache.exists() else 0
    done = threading.Event()

    def report() -> None:
        while not done.wait(0.4):
            loaded = max(0, _dir_size(cache) - start) if cache.exists() else 0
            send(
                {
                    "event": "progress",
                    "key": key,
                    "loaded": min(loaded, total),
                    "total": total,
                }
            )

    thread = threading.Thread(target=report, daemon=True)
    thread.start()
    try:
        path = snapshot_download(repo, revision=revision, allow_patterns=allow)
    finally:
        done.set()
        thread.join()
    send({"event": "progress", "key": key, "loaded": total, "total": total})
    return path


# ── models ─────────────────────────────────────────────────────────────────

Classifier = Callable[[Image.Image, int], list[dict[str, Any]]]
models: dict[str, Classifier] = {}


def _labels_from(config: dict[str, Any], n: int) -> list[str]:
    if isinstance(config.get("id2label"), dict):
        m = config["id2label"]
        return [str(m.get(str(i), m.get(i, f"LABEL_{i}"))) for i in range(n)]
    names = config.get("label_names") or (config.get("pretrained_cfg") or {}).get(
        "label_names"
    )
    if names and len(names) == n:
        return [str(x) for x in names]
    return [f"LABEL_{i}" for i in range(n)]


def _top(probs: torch.Tensor, labels: list[str], top_k: int) -> list[dict[str, Any]]:
    scores, idx = probs.float().cpu().topk(min(top_k, probs.numel()))
    return [
        {"label": labels[i], "score": float(s)}
        for s, i in zip(scores.tolist(), idx.tolist())
    ]


def _activation(config: dict[str, Any]) -> Callable[[torch.Tensor], torch.Tensor]:
    if config.get("problem_type") == "multi_label_classification":
        return torch.sigmoid
    return lambda x: x.softmax(-1)


def load_timm(path: str, repo: str, device: str, dtype: torch.dtype) -> Classifier:
    import timm
    from timm.data import create_transform, resolve_model_data_config

    config = json.loads((Path(path) / "config.json").read_text())
    model = timm.create_model("hf-hub:" + repo, pretrained=True)
    model = model.eval().to(device=device, dtype=dtype)
    transform = create_transform(
        **resolve_model_data_config(model), is_training=False
    )
    labels = _labels_from(config, model.num_classes)
    activate = _activation(config)

    @torch.inference_mode()
    def run(image: Image.Image, top_k: int):
        x = transform(image).unsqueeze(0).to(device=device, dtype=dtype)
        return _top(activate(model(x))[0], labels, top_k)

    return run


def _fallback_processor(config: Any) -> Callable[..., Any]:
    from torchvision import transforms
    from transformers import BatchFeature

    size = getattr(config, "image_size", None) or 224
    if isinstance(size, (list, tuple)):
        size = tuple(size)
    elif isinstance(size, dict):
        size = (size.get("height", 224), size.get("width", 224))
    else:
        size = (int(size), int(size))
    tf = transforms.Compose(
        [
            transforms.Resize(size),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ]
    )

    def process(images: Image.Image, return_tensors: str = "pt") -> Any:
        return BatchFeature({"pixel_values": tf(images).unsqueeze(0)})

    return process


def load_transformers(
    path: str, device: str, dtype: torch.dtype, code: bool
) -> Classifier:
    from transformers import (
        AutoConfig,
        AutoImageProcessor,
        AutoModel,
        AutoModelForImageClassification,
    )

    config = AutoConfig.from_pretrained(path, trust_remote_code=code)
    try:
        processor = AutoImageProcessor.from_pretrained(path, trust_remote_code=code)
    except (OSError, ValueError):
        # No preprocessor_config.json: resize + ImageNet normalisation.
        processor = _fallback_processor(config)
    kwargs = {"trust_remote_code": code}
    try:
        model = AutoModelForImageClassification.from_pretrained(
            path, dtype=dtype, **kwargs
        )
    except TypeError:  # older transformers: torch_dtype
        model = AutoModelForImageClassification.from_pretrained(
            path, torch_dtype=dtype, **kwargs
        )
    except ValueError:
        # Custom architectures that only register with AutoModel.
        model = AutoModel.from_pretrained(path, **kwargs).to(dtype=dtype)
    model = model.eval().to(device)
    raw = config.to_dict()
    activate = _activation(raw)

    @torch.inference_mode()
    def run(image: Image.Image, top_k: int):
        inputs = processor(images=image, return_tensors="pt").to(device)
        if "pixel_values" in inputs:
            inputs["pixel_values"] = inputs["pixel_values"].to(dtype)
        out = model(**inputs)
        logits = getattr(out, "logits", None)
        if logits is None:
            logits = out[0] if isinstance(out, (tuple, list)) else out
        logits = logits[0]
        return _top(activate(logits), _labels_from(raw, logits.numel()), top_k)

    return run


def is_timm(path: str) -> bool:
    cfg = Path(path) / "config.json"
    if not cfg.exists():
        return False
    config = json.loads(cfg.read_text())
    # timm's hub format: {"architecture": "...", "num_classes": ..., ...}
    return "architecture" in config and "architectures" not in config


def load(req: dict[str, Any]) -> dict[str, Any]:
    key = req["key"]
    if key in models:
        return {"cached": True}
    started = time.perf_counter()
    repo = req["repo"]
    code = bool(req.get("trustRemoteCode"))
    path = download(key, repo, req.get("revision"), code)

    acc = accelerator()
    device = acc if req.get("device") == "gpu" and acc else "cpu"
    dtype = torch.float32
    if device != "cpu" and req.get("dtype") == "fp16":
        dtype = torch.float16

    if is_timm(path):
        run = load_timm(path, repo, device, dtype)
    else:
        run = load_transformers(path, device, dtype, code)
    models[key] = run
    return {"loadMs": (time.perf_counter() - started) * 1000, "device": device}


def classify(req: dict[str, Any]) -> dict[str, Any]:
    run = models.get(req["key"])
    if run is None:
        raise RuntimeError("Model is not loaded")
    image = Image.open(io.BytesIO(base64.b64decode(req["image"])))
    image = ImageOps.exif_transpose(image).convert("RGB")
    started = time.perf_counter()
    labels = run(image, int(req.get("topK") or 5))
    if accelerator() == "cuda":
        torch.cuda.synchronize()
    return {"labels": labels, "inferenceMs": (time.perf_counter() - started) * 1000}


def unload(req: dict[str, Any]) -> None:
    key = req.get("key")
    for k in [key] if key else list(models):
        models.pop(k, None)
    if accelerator() == "cuda":
        torch.cuda.empty_cache()


def missing_packages(err: BaseException) -> list[str]:
    """pip packages a custom-code model needs that aren't installed."""
    msg = str(err)
    # transformers' check_imports: "...not found in your environment: a, b. Run `pip install a b`"
    m = re.search(r"not found in your environment: ([^.]+)\.", msg)
    if m:
        return [p.strip() for p in m.group(1).split(",") if p.strip()]
    if isinstance(err, ModuleNotFoundError) and err.name:
        return [err.name.split(".")[0]]
    return []


HANDLERS: dict[str, Callable[[dict[str, Any]], Any]] = {
    "info": lambda _: runtime_info(),
    "load": load,
    "classify": classify,
    "unload": unload,
}


def main() -> None:
    send({"event": "ready"})
    for line in sys.stdin:
        if not line.strip():
            continue
        req = json.loads(line)
        try:
            data = HANDLERS[req["type"]](req)
            send({"id": req["id"], "ok": True, "data": data})
        except Exception as err:  # report every failure to the app
            traceback.print_exc()
            reply: dict[str, Any] = {
                "id": req["id"],
                "ok": False,
                "error": f"{type(err).__name__}: {err}",
            }
            missing = missing_packages(err)
            if missing:
                reply["missing"] = missing
            send(reply)


if __name__ == "__main__":
    main()
