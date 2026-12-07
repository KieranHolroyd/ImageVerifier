import { useEffect, useRef, type ComponentProps } from "react"

/** <img> backed by a Blob; the object URL is revoked on change/unmount. */
export function BlobImage({
  blob,
  ...props
}: { blob: Blob } & Omit<ComponentProps<"img">, "src">) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const img = ref.current
    if (!img) return
    const url = URL.createObjectURL(blob)
    img.src = url
    return () => {
      img.removeAttribute("src")
      URL.revokeObjectURL(url)
    }
  }, [blob])
  return <img ref={ref} {...props} />
}
