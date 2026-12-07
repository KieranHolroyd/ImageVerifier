import { ResultCard } from "@/components/chat/result-card"
import { BlobImage } from "@/components/blob-image"
import type { Message, ModelConfig } from "@/lib/types"

function InputBubble({ message }: { message: Message }) {
  const input = message.input
  if (input.kind === "image") {
    return (
      <figure className="ml-auto flex max-w-xs flex-col items-end gap-1">
        <BlobImage
          blob={input.blob}
          alt={input.name}
          className="max-h-72 rounded-2xl border object-contain"
        />
        <figcaption className="max-w-full truncate text-xs text-muted-foreground">
          {input.name}
        </figcaption>
      </figure>
    )
  }
  return (
    <div className="ml-auto max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 text-sm whitespace-pre-wrap">
      {input.text}
    </div>
  )
}

export function MessageView({
  message,
  models,
}: {
  message: Message
  models: Map<string, ModelConfig>
}) {
  const cols =
    message.results.length === 1
      ? "grid-cols-1"
      : message.results.length === 2
        ? "grid-cols-1 md:grid-cols-2"
        : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
  return (
    <div className="flex flex-col gap-4">
      <InputBubble message={message} />
      <div className={`grid gap-3 ${cols}`}>
        {message.results.map((r) => (
          <ResultCard
            key={r.modelId}
            result={r}
            model={models.get(r.modelId)}
          />
        ))}
      </div>
    </div>
  )
}
