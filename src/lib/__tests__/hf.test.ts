import { describe, expect, it } from "vitest"

import {
  hubCompatibility,
  labelsFromConfig,
  parseModelInfo,
  parseSearchResults,
} from "@/lib/hf"

describe("parseModelInfo", () => {
  it("reads the task and available dtypes from a Hub API response", () => {
    const info = parseModelInfo({
      id: "onnx-community/nsfw_image_detection-ONNX",
      pipeline_tag: "image-classification",
      siblings: [
        { rfilename: "config.json" },
        { rfilename: "onnx/model.onnx" },
        { rfilename: "onnx/model_int8.onnx" },
      ],
    })
    expect(info).toMatchObject({
      id: "onnx-community/nsfw_image_detection-ONNX",
      task: "image-classification",
      dtypes: ["int8", "fp32"],
      hasConfig: true,
      compat: { onnx: true, python: false },
    })
  })

  it("returns a null task for unsupported pipelines", () => {
    expect(
      parseModelInfo({ id: "a/b", pipeline_tag: "text-generation" }).task
    ).toBeNull()
  })
})

describe("parseSearchResults", () => {
  it("defaults missing counters to zero", () => {
    expect(parseSearchResults([{ id: "a/b" }])[0]).toMatchObject({
      id: "a/b",
      downloads: 0,
      likes: 0,
      gated: false,
    })
  })
})

const files = (...names: string[]) => names.map((rfilename) => ({ rfilename }))

describe("hubCompatibility", () => {
  it("runs PyTorch Transformers models in Python", () => {
    expect(
      hubCompatibility({
        id: "Falconsai/nsfw_image_detection",
        library_name: "transformers",
        siblings: files("config.json", "model.safetensors", "optimizer.pt"),
      })
    ).toEqual({ onnx: false, python: true, customCode: false })
  })

  it("runs timm models in Python", () => {
    expect(
      hubCompatibility({
        id: "Marqo/nsfw-image-detection-384",
        library_name: "timm",
        siblings: files("config.json", "model.safetensors"),
      }).python
    ).toBe(true)
  })

  it("flags custom code", () => {
    const c = hubCompatibility({
      id: "a/b",
      tags: ["transformers", "custom_code"],
      siblings: files("config.json", "model.safetensors", "modeling.py"),
      config: { auto_map: { AutoModel: "modeling.M" } },
    })
    expect(c).toMatchObject({ python: true, customCode: true })
  })

  it("explains what can't run", () => {
    expect(
      hubCompatibility({
        id: "a/b",
        library_name: "keras",
        siblings: files("config.json", "model.keras"),
      })
    ).toMatchObject({
      onnx: false,
      python: false,
      reason: "keras models aren't supported",
    })
    expect(
      hubCompatibility({
        id: "a/b",
        library_name: "transformers",
        siblings: files("config.json", "optimizer.pt"),
      }).reason
    ).toBe("No PyTorch weights")
  })
})

describe("labelsFromConfig", () => {
  it("reads id2label in index order", () => {
    expect(labelsFromConfig({ id2label: { 1: "nsfw", 0: "normal" } })).toEqual([
      "normal",
      "nsfw",
    ])
  })

  it("reads timm label_names", () => {
    expect(labelsFromConfig({ label_names: ["NSFW", "SFW"] })).toEqual([
      "NSFW",
      "SFW",
    ])
    expect(
      labelsFromConfig({ pretrained_cfg: { label_names: ["a", "b"] } })
    ).toEqual(["a", "b"])
  })
})
