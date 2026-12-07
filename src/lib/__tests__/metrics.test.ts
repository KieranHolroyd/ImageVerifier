import { describe, expect, it } from "vitest"

import {
  expectedFromPath,
  percentile,
  summarize,
  toCsv,
  type EvalRow,
} from "@/lib/metrics"

const row = (
  expected: string | null,
  predicted: string | null,
  ms = 10
): EvalRow => ({
  id: `${expected}-${predicted}-${Math.random()}`,
  name: "x.jpg",
  expected,
  predicted,
  score: predicted ? 0.9 : null,
  labels: [],
  inferenceMs: predicted ? ms : null,
  error: null,
})

describe("expectedFromPath", () => {
  it("matches the nearest folder name against model labels, case-insensitively", () => {
    const labels = ["normal", "nsfw"]
    expect(expectedFromPath("dataset/NSFW/a.jpg", labels)).toBe("nsfw")
    expect(expectedFromPath("normal/sub/a.jpg", labels)).toBe("normal")
    expect(expectedFromPath("a.jpg", labels)).toBeNull()
    expect(expectedFromPath("cats/a.jpg", labels)).toBeNull()
  })
})

describe("summarize", () => {
  it("computes accuracy, per-label precision/recall and the confusion matrix", () => {
    const s = summarize([
      row("nsfw", "nsfw"),
      row("nsfw", "normal"),
      row("normal", "normal"),
      row("normal", "normal"),
      row(null, "nsfw"),
      row("nsfw", null),
    ])
    expect(s.total).toBe(6)
    expect(s.completed).toBe(5)
    expect(s.labelled).toBe(4)
    expect(s.accuracy).toBe(0.75)
    expect(s.confusion).toEqual({
      normal: { normal: 2, nsfw: 0 },
      nsfw: { normal: 1, nsfw: 1 },
    })
    const nsfw = s.perLabel.find((l) => l.label === "nsfw")!
    expect(nsfw.precision).toBe(1)
    expect(nsfw.recall).toBe(0.5)
    expect(nsfw.f1).toBeCloseTo(2 / 3)
  })

  it("handles an empty run", () => {
    const s = summarize([])
    expect(s.accuracy).toBeNull()
    expect(s.meanMs).toBeNull()
  })
})

describe("percentile", () => {
  it("uses nearest-rank", () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3)
    expect(percentile([1, 2, 3, 4, 100], 95)).toBe(100)
    expect(percentile([], 95)).toBeNull()
  })
})

describe("toCsv", () => {
  it("escapes commas and quotes", () => {
    const csv = toCsv([{ ...row("a", "a"), name: 'he said "hi", ok' }])
    expect(csv.split("\n")[1]).toMatch(/^"he said ""hi"", ok",a,a,/)
  })
})
