import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

export const MOCK_KEY = "test-key-123"

/**
 * A stand-in for a hosted detection API: needs `Authorization: Bearer
 * <MOCK_KEY>`, takes a multipart image and returns scores that depend on the
 * image bytes, so different images score differently.
 */
export async function startMockApi(): Promise<{
  url: string
  requests: () => number
  close: () => Promise<void>
}> {
  let count = 0
  const server: Server = createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*")
    res.setHeader("Access-Control-Allow-Headers", "authorization, accept")
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS")
    if (req.method === "OPTIONS") {
      res.writeHead(204).end()
      return
    }
    const chunks: Buffer[] = []
    req.on("data", (c: Buffer) => chunks.push(c))
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json")
      if (req.headers.authorization !== `Bearer ${MOCK_KEY}`) {
        res.writeHead(401).end(JSON.stringify({ error: "Invalid API key" }))
        return
      }
      const body = Buffer.concat(chunks)
      if (!/name="image"; filename=/.test(body.toString("latin1"))) {
        res.writeHead(400).end(JSON.stringify({ error: "No image field" }))
        return
      }
      count++
      let sum = 0
      for (const b of body) sum = (sum + b) % 9973
      const fake = Math.round((sum / 9973) * 1000) / 1000
      res.writeHead(200).end(
        JSON.stringify({
          data: {
            predictions: [
              { label: "fake", score: fake },
              { label: "real", score: 1 - fake },
            ],
          },
        })
      )
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/classify`,
    requests: () => count,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
