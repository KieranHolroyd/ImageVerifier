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
    name: "Falconsai NSFW (int8)",
    description:
      "Falconsai/nsfw_image_detection ViT exported to ONNX by onnx-community. Labels: normal, nsfw.",
    task: "image-classification",
    source: { kind: "hub", repo: "onnx-community/nsfw_image_detection-ONNX" },
    dtype: "int8",
    device: "wasm",
    topK: 5,
    availableDtypes: ALL,
    createdAt: 0,
  },
  {
    id: "adamcodd-vit-nsfw-int8",
    name: "AdamCodd ViT NSFW (int8)",
    description: "AdamCodd/vit-base-nsfw-detector. Labels: sfw, nsfw.",
    task: "image-classification",
    source: { kind: "hub", repo: "AdamCodd/vit-base-nsfw-detector" },
    dtype: "int8",
    device: "wasm",
    topK: 5,
    availableDtypes: ALL,
    createdAt: 1,
  },
  {
    id: "toxic-bert-int8",
    name: "Toxic BERT (int8)",
    description: "Xenova/toxic-bert multi-label toxicity text classifier.",
    task: "text-classification",
    source: { kind: "hub", repo: "Xenova/toxic-bert" },
    dtype: "int8",
    device: "wasm",
    topK: 6,
    availableDtypes: ALL,
    createdAt: 2,
  },
  {
    id: "sst2-sentiment-int8",
    name: "DistilBERT SST-2 sentiment (int8)",
    description:
      "Xenova/distilbert-base-uncased-finetuned-sst-2-english. Labels: POSITIVE, NEGATIVE.",
    task: "text-classification",
    source: {
      kind: "hub",
      repo: "Xenova/distilbert-base-uncased-finetuned-sst-2-english",
    },
    dtype: "int8",
    device: "wasm",
    topK: 2,
    availableDtypes: ALL,
    createdAt: 3,
  },
]

export const DEFAULT_MODEL_ID = DEFAULT_MODELS[0].id
