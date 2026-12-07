import { describe, expect, it } from "vitest"

import { missingDetectors, toggleDetector } from "@/lib/detectors"

const models = [{ id: "a" }, { id: "b" }, { id: "c" }]

describe("toggleDetector", () => {
  it("enables in model order and disables", () => {
    expect(toggleDetector(["c"], "a", true, models)).toEqual(["a", "c"])
    expect(toggleDetector(["a", "c"], "a", false, models)).toEqual(["c"])
  })

  it("drops ids of removed models", () => {
    expect(toggleDetector(["gone", "b"], "c", true, models)).toEqual(["b", "c"])
  })
})

describe("missingDetectors", () => {
  it("lists enabled detectors that haven't run on an image", () => {
    const message = {
      results: [{ modelId: "a", modelName: "A", status: "done" as const }],
    }
    expect(missingDetectors(message, models).map((m) => m.id)).toEqual([
      "b",
      "c",
    ])
  })
})
