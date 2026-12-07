import { describe, expect, it } from "vitest"

import {
  checkOutcome,
  guessCategory,
  guessFailLabels,
  overallVerdict,
  riskScore,
  verdictForRisk,
} from "@/lib/verdict"

const policy = { failThreshold: 0.5, reviewThreshold: 0.25 }

describe("guessing a policy from labels", () => {
  it("finds failing labels for safety and authenticity models", () => {
    expect(guessFailLabels(["normal", "nsfw"])).toEqual(["nsfw"])
    expect(
      guessFailLabels(["drawings", "hentai", "neutral", "porn", "sexy"])
    ).toEqual(["hentai", "porn", "sexy"])
    expect(guessFailLabels(["artificial", "human"])).toEqual(["artificial"])
    expect(guessFailLabels(["REAL", "FAKE"])).toEqual(["FAKE"])
    expect(guessFailLabels(["AI_Generated", "Real"])).toEqual(["AI_Generated"])
    expect(guessFailLabels(["cat", "dog"])).toEqual([])
  })

  it("categorises by the failing labels", () => {
    expect(guessCategory(["nsfw"])).toBe("safety")
    expect(guessCategory(["Deepfake"])).toBe("authenticity")
    expect(guessCategory([])).toBe("custom")
  })
})

describe("verdicts", () => {
  it("scores risk as the highest failing label, case-insensitively", () => {
    expect(
      riskScore(
        [
          { label: "neutral", score: 0.6 },
          { label: "Porn", score: 0.3 },
          { label: "sexy", score: 0.1 },
        ],
        ["porn", "sexy"]
      )
    ).toEqual({ risk: 0.3, label: "Porn" })
    expect(riskScore([{ label: "normal", score: 1 }], ["nsfw"])).toEqual({
      risk: 0,
      label: null,
    })
  })

  it("maps risk onto fail / review / pass bands", () => {
    expect(verdictForRisk(0.5, policy)).toBe("fail")
    expect(verdictForRisk(0.3, policy)).toBe("review")
    expect(verdictForRisk(0.1, policy)).toBe("pass")
  })

  it("derives a check outcome from a run result", () => {
    const done = {
      modelId: "m",
      modelName: "m",
      status: "done" as const,
      labels: [
        { label: "normal", score: 0.7 },
        { label: "nsfw", score: 0.3 },
      ],
    }
    expect(checkOutcome(done, undefined, policy)).toMatchObject({
      verdict: "review",
      risk: 0.3,
      label: "nsfw",
    })
    expect(checkOutcome(done, { failLabels: [] }, policy).verdict).toBe(
      "unscored"
    )
    expect(
      checkOutcome({ ...done, status: "running" }, undefined, policy).verdict
    ).toBe("pending")
    expect(
      checkOutcome({ ...done, status: "error" }, undefined, policy).verdict
    ).toBe("error")
  })

  it("takes the worst check as the image verdict", () => {
    expect(overallVerdict(["pass", "review", "pass"])).toBe("review")
    expect(overallVerdict(["pass", "pending"])).toBe("pending")
    expect(overallVerdict(["fail", "error"])).toBe("fail")
    expect(overallVerdict(["unscored", "pass"])).toBe("pass")
    expect(overallVerdict([])).toBe("unscored")
  })
})
