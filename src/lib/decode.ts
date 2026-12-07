/**
 * Canvas readback can silently return zeros when the GPU canvas path is broken
 * (e.g. Chromium with Vulkan on Linux). A fully transparent RGBA buffer would
 * then be classified as a black square, giving the same verdict for every
 * image, so refuse it instead.
 */
export function assertDecoded(rgba: ArrayLike<number>) {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 0) return
  throw new Error(
    "The image decoded to blank pixels, so it can't be verified. If every image fails like this, the browser's canvas readback is broken (try disabling hardware acceleration)."
  )
}
