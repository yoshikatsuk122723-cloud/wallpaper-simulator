"use client"

import React, { useEffect, useRef } from "react"

type WallMask = {
  mask: Uint8ClampedArray
  width: number
  height: number
}

type Props = {
  imageSrc: string
  wallMask: WallMask | null
  setWallMask: (mask: WallMask | null) => void
  selectedColor?: string
  showAfter?: boolean
  brushSize?: number
  drawMode?: "brush" | "eraser"
}

export default function CanvasEditor({
  imageSrc,
  wallMask,
  setWallMask,
  selectedColor = "#ef4444",
  showAfter = true,
  brushSize = 24,
  drawMode = "brush",
}: Props) {
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const maskRef = useRef<WallMask | null>(null)
  const isDrawingRef = useRef(false)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)

  const hexToRgb = (hex: string) => {
    const clean = hex.replace("#", "")
    const value = parseInt(
      clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean,
      16
    )

    return {
      r: (value >> 16) & 255,
      g: (value >> 8) & 255,
      b: value & 255,
    }
  }

  const createEmptyMask = (width: number, height: number): WallMask => ({
    width,
    height,
    mask: new Uint8ClampedArray(width * height),
  })

  const drawBaseImage = () => {
    const canvas = baseCanvasRef.current
    const img = imageRef.current
    if (!canvas || !img) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  }

  const redrawOverlay = () => {
    const canvas = overlayCanvasRef.current
    const mask = maskRef.current
    if (!canvas || !mask) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    canvas.width = mask.width
    canvas.height = mask.height
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    if (!showAfter) return

    const imageData = ctx.createImageData(mask.width, mask.height)
    const { r, g, b } = hexToRgb(selectedColor)

    for (let i = 0; i < mask.mask.length; i++) {
      if (mask.mask[i]) {
        const index = i * 4
        imageData.data[index] = r
        imageData.data[index + 1] = g
        imageData.data[index + 2] = b
        imageData.data[index + 3] = 150
      }
    }

    ctx.putImageData(imageData, 0, 0)
  }

  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = overlayCanvasRef.current
    const mask = maskRef.current
    if (!canvas || !mask) return null

    const rect = canvas.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * mask.width
    const y = ((event.clientY - rect.top) / rect.height) * mask.height

    return {
      x: Math.max(0, Math.min(mask.width - 1, Math.round(x))),
      y: Math.max(0, Math.min(mask.height - 1, Math.round(y))),
    }
  }

  const paintCircle = (cx: number, cy: number) => {
    const mask = maskRef.current
    if (!mask) return

    const radius = Math.max(2, Math.round(brushSize))
    const r2 = radius * radius

    for (let y = Math.max(0, cy - radius); y <= Math.min(mask.height - 1, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(mask.width - 1, cx + radius); x++) {
        const dx = x - cx
        const dy = y - cy

        if (dx * dx + dy * dy <= r2) {
          mask.mask[y * mask.width + x] = drawMode === "brush" ? 1 : 0
        }
      }
    }
  }

  const paintLine = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const distance = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y))
    const steps = Math.ceil(distance / Math.max(1, brushSize / 3))

    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const x = Math.round(from.x + (to.x - from.x) * t)
      const y = Math.round(from.y + (to.y - from.y) * t)
      paintCircle(x, y)
    }
  }

  const publishMask = () => {
    const mask = maskRef.current
    if (!mask) return

    setWallMask({
      width: mask.width,
      height: mask.height,
      mask: new Uint8ClampedArray(mask.mask),
    })
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault()

    const point = getCanvasPoint(event)
    if (!point) return

    overlayCanvasRef.current?.setPointerCapture(event.pointerId)

    isDrawingRef.current = true
    lastPointRef.current = point

    paintCircle(point.x, point.y)
    redrawOverlay()
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault()

    if (!isDrawingRef.current) return

    const point = getCanvasPoint(event)
    const lastPoint = lastPointRef.current
    if (!point || !lastPoint) return

    paintLine(lastPoint, point)
    lastPointRef.current = point

    redrawOverlay()
  }

  const stopDrawing = (event?: React.PointerEvent<HTMLCanvasElement>) => {
    if (event) {
      event.preventDefault()
      try {
        overlayCanvasRef.current?.releasePointerCapture(event.pointerId)
      } catch {}
    }

    if (!isDrawingRef.current) return

    isDrawingRef.current = false
    lastPointRef.current = null

    publishMask()
    redrawOverlay()
  }

  useEffect(() => {
    const img = new Image()
    img.src = imageSrc

    img.onload = () => {
      imageRef.current = img

      const emptyMask = createEmptyMask(img.naturalWidth, img.naturalHeight)

      maskRef.current =
        wallMask && wallMask.width === img.naturalWidth && wallMask.height === img.naturalHeight
          ? {
              width: wallMask.width,
              height: wallMask.height,
              mask: new Uint8ClampedArray(wallMask.mask),
            }
          : emptyMask

      drawBaseImage()
      redrawOverlay()

      if (!wallMask) {
        setWallMask({
          width: emptyMask.width,
          height: emptyMask.height,
          mask: new Uint8ClampedArray(emptyMask.mask),
        })
      }
    }
  }, [imageSrc])

  useEffect(() => {
    if (wallMask && imageRef.current) {
      maskRef.current = {
        width: wallMask.width,
        height: wallMask.height,
        mask: new Uint8ClampedArray(wallMask.mask),
      }
      redrawOverlay()
    }

    if (!wallMask && imageRef.current) {
      const img = imageRef.current
      maskRef.current = createEmptyMask(img.naturalWidth, img.naturalHeight)
      redrawOverlay()
    }
  }, [wallMask])

  useEffect(() => {
    redrawOverlay()
  }, [selectedColor, showAfter])

  return (
    <div className="w-full">
      <div className="relative w-full overflow-hidden rounded-2xl border border-gray-200 bg-gray-100">
        <canvas ref={baseCanvasRef} className="block w-full h-auto" />

        <canvas
          ref={overlayCanvasRef}
          className="absolute inset-0 block h-full w-full cursor-crosshair touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          onPointerLeave={stopDrawing}
        />
      </div>

      <p className="mt-3 text-xs text-gray-500">
        画像上をドラッグして壁を塗ってください。色を変えると、塗った範囲だけ反映されます。
      </p>
    </div>
  )
}