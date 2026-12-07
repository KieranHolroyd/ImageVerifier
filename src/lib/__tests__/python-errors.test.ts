import { describe, expect, it } from "vitest"

import { missingPackagesFrom } from "@/inference/client"

describe("missingPackagesFrom", () => {
  it("reads the packages a failed load needs", () => {
    expect(
      missingPackagesFrom(
        "ImportError: requires facenet_pytorch\nNeeds Python packages: facenet_pytorch, einops"
      )
    ).toEqual(["facenet_pytorch", "einops"])
    expect(missingPackagesFrom("OSError: nope")).toEqual([])
    expect(missingPackagesFrom(undefined)).toEqual([])
  })
})
