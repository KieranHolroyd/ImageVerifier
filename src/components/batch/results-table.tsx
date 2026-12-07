import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  CheckIcon,
  XIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { formatMs, formatPercent } from "@/lib/format"
import type { EvalRow } from "@/lib/metrics"
import { cn } from "@/lib/utils"

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
})

const helper = createColumnHelper<typeof features, EvalRow>()

const columns = helper.columns([
  helper.accessor("name", {
    header: "Input",
    sortFn: "alphanumeric",
    cell: (info) => (
      <span
        className="block max-w-[22rem] truncate font-mono text-xs"
        title={info.getValue()}
      >
        {info.getValue()}
      </span>
    ),
  }),
  helper.accessor("expected", {
    header: "Expected",
    sortUndefined: "last",
    cell: (info) =>
      info.getValue() ?? <span className="text-muted-foreground">—</span>,
  }),
  helper.accessor("predicted", {
    header: "Predicted",
    cell: (info) => {
      const row = info.row.original
      if (row.error) return <Badge variant="destructive">error</Badge>
      if (row.predicted === null)
        return <span className="text-muted-foreground">…</span>
      const correct =
        row.expected === null ? null : row.expected === row.predicted
      return (
        <span className="inline-flex items-center gap-1.5">
          {correct === true && (
            <CheckIcon className="size-3.5 text-emerald-500" />
          )}
          {correct === false && <XIcon className="size-3.5 text-destructive" />}
          {row.predicted}
        </span>
      )
    },
  }),
  helper.accessor("score", {
    header: "Score",
    sortFn: "basic",
    sortUndefined: "last",
    cell: (info) => {
      const v = info.getValue()
      return v === null ? (
        "—"
      ) : (
        <span className="font-mono tabular-nums">{formatPercent(v, 2)}</span>
      )
    },
  }),
  helper.accessor("inferenceMs", {
    header: "Latency",
    sortFn: "basic",
    sortUndefined: "last",
    cell: (info) => (
      <span className="font-mono tabular-nums">
        {formatMs(info.getValue())}
      </span>
    ),
  }),
])

export function ResultsTable({ rows }: { rows: EvalRow[] }) {
  const table = useTable({
    features,
    columns,
    data: rows,
    getRowId: (row) => row.id,
  })

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                const SortIcon =
                  sorted === "asc"
                    ? ArrowUpIcon
                    : sorted === "desc"
                      ? ArrowDownIcon
                      : ArrowUpDownIcon
                return (
                  <th
                    key={header.id}
                    className="h-9 px-3 text-left font-medium whitespace-nowrap"
                  >
                    {header.isPlaceholder ? null : (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 hover:text-foreground"
                      >
                        <table.FlexRender header={header} />
                        <SortIcon
                          className={cn(
                            "size-3",
                            sorted ? "opacity-100" : "opacity-40"
                          )}
                        />
                      </button>
                    )}
                  </th>
                )
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              className={cn(
                "border-t",
                row.original.expected !== null &&
                  row.original.predicted !== null &&
                  row.original.expected !== row.original.predicted &&
                  "bg-destructive/5"
              )}
            >
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className="px-3 py-2 whitespace-nowrap">
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
