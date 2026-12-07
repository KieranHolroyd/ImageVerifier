import type { ModelConfig } from "@/lib/types"

const ALL: ModelConfig["availableDtypes"] = [
  "int8",
  "q8",
  "uint8",
  "fp16",
  "fp32",
  "q4",
  "q4f16",
  "bnb4",
]

/** Seeded on first run so the app is useful immediately. */
export const DEFAULT_MODELS: ModelConfig[] = [
  {
    id: "falconsai-nsfw-int8",
    name: "Falconsai NSFW",
    description:
      "Falconsai/nsfw_image_detection ViT exported to ONNX by onnx-community. Labels: normal, nsfw.",
    task: "image-classification",
    category: "safety",
    failLabels: ["nsfw"],
    source: { kind: "hub", repo: "onnx-community/nsfw_image_detection-ONNX" },
    dtype: "int8",
    device: "wasm",
    topK: 5,
    availableDtypes: ALL,
    createdAt: 0,
  },
  {
    id: "adamcodd-vit-nsfw-int8",
    name: "AdamCodd ViT NSFW",
    description: "AdamCodd/vit-base-nsfw-detector. Labels: sfw, nsfw.",
    task: "image-classification",
    category: "safety",
    failLabels: ["nsfw"],
    source: { kind: "hub", repo: "AdamCodd/vit-base-nsfw-detector" },
    dtype: "int8",
    device: "wasm",
    topK: 5,
    availableDtypes: ALL,
    createdAt: 1,
  },
  {
    id: "smogy-ai-image-int8",
    name: "SMOGY AI-image detector",
    description:
      "Swin classifier for AI-generated images. Labels: artificial, human.",
    task: "image-classification",
    category: "authenticity",
    failLabels: ["artificial"],
    source: {
      kind: "hub",
      repo: "onnx-community/SMOGY-Ai-images-detector-ONNX",
    },
    dtype: "int8",
    device: "wasm",
    topK: 5,
    availableDtypes: ALL,
    createdAt: 4,
  },
  {
    id: "deepfake-detector-v2-int8",
    name: "Deepfake detector v2",
    description:
      "ViT face-manipulation detector (prithivMLmods). Labels: Realism, Deepfake.",
    task: "image-classification",
    category: "authenticity",
    failLabels: ["Deepfake"],
    source: {
      kind: "hub",
      repo: "onnx-community/Deep-Fake-Detector-v2-Model-ONNX",
    },
    dtype: "int8",
    device: "wasm",
    topK: 5,
    availableDtypes: ALL,
    createdAt: 5,
  },
]

export const DEFAULT_MODEL_IDS = ["falconsai-nsfw-int8", "smogy-ai-image-int8"]
