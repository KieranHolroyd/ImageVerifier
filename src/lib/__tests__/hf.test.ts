import { describe, expect, it } from "vitest"

import { parseModelInfo, parseSearchResults } from "@/lib/hf"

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
    expect(info).toEqual({
      id: "onnx-community/nsfw_image_detection-ONNX",
      task: "image-classification",
      dtypes: ["int8", "fp32"],
      hasConfig: true,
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
    expect(parseSearchResults([{ id: "a/b" }])).toEqual([
      { id: "a/b", task: undefined, downloads: 0, likes: 0 },
    ])
  })
})
