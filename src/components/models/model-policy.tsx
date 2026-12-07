import { ChevronDownIcon, PlusIcon, ShieldAlertIcon } from "lucide-react"
import { useState } from "react"

import { CATEGORY_META, CATEGORY_ORDER } from "@/components/verify/verdict"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { useModelLabels } from "@/hooks/use-model-labels"
import { db } from "@/lib/db"
import { categoryOf, guessFailLabels } from "@/lib/verdict"
import type { ModelCategory, ModelConfig } from "@/lib/types"

export function CategorySelect({ model }: { model: ModelConfig }) {
  return (
    <Select
      value={categoryOf(model)}
      onValueChange={(v) =>
        void db.models.update(model.id, { category: v as ModelCategory })
      }
    >
      <SelectTrigger size="sm" className="w-44" aria-label="Detector category">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {CATEGORY_ORDER.map((c) => {
          const { icon: Icon, label } = CATEGORY_META[c]
          return (
            <SelectItem key={c} value={c}>
              <Icon />
              {label}
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

/** Choose which of the model's labels fail verification. */
export function FailLabelsPicker({ model }: { model: ModelConfig }) {
  const labels = useModelLabels(model)
  const all = labels.data ?? []
  const auto = model.failLabels === undefined
  const current = model.failLabels ?? guessFailLabels(all)

  const save = (failLabels: string[] | undefined) =>
    void db.models.update(model.id, { failLabels })

  const [draft, setDraft] = useState("")
  // APIs (and models without a config) only reveal labels as they answer;
  // let people name the failing labels up front.
  const addLabel = () => {
    const label = draft.trim()
    if (!label) return
    setDraft("")
    void db.models.update(model.id, {
      knownLabels: [...new Set([...(model.knownLabels ?? []), label])],
      failLabels: [...new Set([...current, label])],
    })
  }

  const toggle = (label: string, on: boolean) =>
    save(
      on
        ? all.filter((l) => l === label || current.includes(l))
        : current.filter((l) => l !== label)
    )

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-64 justify-start"
          aria-label="Failing labels"
        >
          <ShieldAlertIcon />
          <span className="truncate">
            {current.length
              ? `Fails on ${current.join(", ")}`
              : labels.isLoading
                ? "Failing labels…"
                : "No failing labels"}
          </span>
          {auto && current.length > 0 && (
            <span className="text-muted-foreground">(auto)</span>
          )}
          <ChevronDownIcon className="ml-auto text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">Failing labels</span>
            <span className="text-xs text-muted-foreground">
              An image fails this detector when any of these labels scores at or
              above the policy threshold.
            </span>
          </div>
          {labels.isLoading && <Spinner />}
          {labels.error && (
            <span className="text-xs text-destructive">
              Couldn't read the model's labels: {labels.error.message}
            </span>
          )}
          {all.length > 0 && (
            <ul className="-m-1 flex max-h-64 flex-col gap-2 overflow-y-auto p-1">
              {all.map((label) => {
                const id = `${model.id}-fail-${label}`
                return (
                  <li key={label} className="flex items-center gap-2">
                    <Checkbox
                      id={id}
                      checked={current.includes(label)}
                      onCheckedChange={(v) => toggle(label, v === true)}
                    />
                    <Label htmlFor={id} className="font-normal">
                      {label}
                    </Label>
                  </li>
                )
              })}
            </ul>
          )}
          {(model.source.kind === "api" ||
            (!labels.isLoading && all.length === 0)) && (
            <form
              className="flex gap-1"
              onSubmit={(e) => {
                e.preventDefault()
                addLabel()
              }}
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Add a label, e.g. nsfw"
                aria-label="Add failing label"
                className="h-8"
              />
              <Button
                type="submit"
                variant="outline"
                size="icon-sm"
                aria-label="Add label"
              >
                <PlusIcon />
              </Button>
            </form>
          )}
          {model.source.kind === "api" && all.length === 0 && (
            <span className="text-xs text-muted-foreground">
              Labels appear here after the first verification.
            </span>
          )}
          {!auto && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => save(undefined)}
            >
              Reset to auto-detect
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
