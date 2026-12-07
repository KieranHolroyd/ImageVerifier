import { describe, expect, it } from "vitest"

import {
  analyzeLocalModel,
  normalizePaths,
  taskFromArchitectures,
} from "@/lib/local-model"

const json = (value: unknown) => new Blob([JSON.stringify(value)])
const bin = new Blob([new Uint8Array(4)])

describe("normalizePaths", () => {
  it("strips the shared folder, drops junk and moves root .onnx files into onnx/", () => {
    const { folderName, files } = normalizePaths([
      { path: "my-model/config.json", blob: bin },
      { path: "my-model/model_int8.onnx", blob: bin },
      { path: "my-model/.DS_Store", blob: bin },
      { path: "my-model/README.md", blob: bin },
    ])
    expect(folderName).toBe("my-model")
    expect(files.map((f) => f.path)).toEqual([
      "config.json",
      "onnx/model_int8.onnx",
    ])
  })
})

describe("taskFromArchitectures", () => {
  it("detects image and text classifiers", () => {
    expect(taskFromArchitectures(["ViTForImageClassification"])).toBe(
      "image-classification"
    )
    expect(taskFromArchitectures(["BertForSequenceClassification"])).toBe(
      "text-classification"
    )
    expect(taskFromArchitectures(["GPT2LMHeadModel"])).toBeNull()
  })
})

describe("analyzeLocalModel", () => {
  it("accepts a transformers.js-style image classifier export", async () => {
    const result = await analyzeLocalModel([
      {
        path: "nsfw/config.json",
        blob: json({
          architectures: ["ViTForImageClassification"],
          id2label: { "1": "nsfw", "0": "normal" },
        }),
      },
      { path: "nsfw/preprocessor_config.json", blob: json({}) },
      { path: "nsfw/onnx/model_int8.onnx", blob: bin },
      { path: "nsfw/onnx/model.onnx", blob: bin },
    ])
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.task).toBe("image-classification")
    expect(result.dtypes).toEqual(["int8", "fp32"])
    expect(result.labels).toEqual(["normal", "nsfw"])
  })

  it("explains what is missing", async () => {
    const result = await analyzeLocalModel([{ path: "x/model.bin", blob: bin }])
    expect(result.errors).toHaveLength(2)
    expect(result.errors[0]).toMatch(/config\.json is missing/)
    expect(result.errors[1]).toMatch(/No ONNX weights/)
  })
})
