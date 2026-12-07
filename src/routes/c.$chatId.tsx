import { createFileRoute, notFound } from "@tanstack/react-router"
import { useEffect, useMemo, useRef } from "react"

import { Composer } from "@/components/chat/composer"
import { MessageView } from "@/components/chat/message-view"
import { ModelPicker } from "@/components/chat/model-picker"
import { PageHeader } from "@/components/page-header"
import { useChat, useMessages, useModels } from "@/hooks/use-data"
import { sendToModels } from "@/inference/runner"
import { db } from "@/lib/db"

export const Route = createFileRoute("/c/$chatId")({
  loader: async ({ params }) => {
    const chat = await db.chats.get(params.chatId)
    if (!chat) throw notFound()
  },
  component: ChatPage,
})

function ChatPage() {
  const { chatId } = Route.useParams()
  const chat = useChat(chatId)
  const messages = useMessages(chatId)
  const models = useModels()
  const modelMap = useMemo(
    () => new Map(models.map((m) => [m.id, m])),
    [models]
  )
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [messages.length])

  const selected = models.filter((m) => chat?.modelIds.includes(m.id))

  return (
    <>
      <PageHeader>
        <ModelPicker
          value={chat?.modelIds ?? []}
          onChange={(ids) => void db.chats.update(chatId, { modelIds: ids })}
        />
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-8">
          {messages.map((m) => (
            <MessageView key={m.id} message={m} models={modelMap} />
          ))}
          <div ref={bottom} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-4xl px-4 pb-4">
        <Composer
          disabled={selected.length === 0}
          placeholder={
            selected.length === 0 ? "Select a model above first" : undefined
          }
          onSend={(inputs) => void sendToModels(chatId, inputs, selected)}
        />
      </div>
    </>
  )
}
