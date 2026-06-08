"use client"
import React, { useRef, useEffect, useState } from 'react'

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
  drawMode?: 'brush' | 'eraser'
}

export default function CanvasEditor({ imageSrc, wallMask, setWallMask, selectedColor, brushSize = 24, drawMode = 'brush' }: Props) {
  const baseRef = useRef<HTMLCanvasElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const displaySizeRef = useRef<{ width: number; height: number } | null>(null)
  const isDrawingRef = useRef(false)
  const lastPointRef = useRef({ x: 0, y: 0 })
  const BRUSH_SIZE = brushSize

  const setCanvasSize = (canvas: HTMLCanvasElement, displayWidth: number, displayHeight: number) => {
    const dpr = window.devicePixelRatio || 1
    const width = Math.max(1, Math.round(displayWidth * dpr))
    const height = Math.max(1, Math.round(displayHeight * dpr))
    canvas.width = width
    canvas.height = height
    canvas.style.width = `${displayWidth}px`
    canvas.style.height = `${displayHeight}px`
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  useEffect(() => {
    if (wallMask) {
      redrawOverlayFromWallMask()
    }
  }, [wallMask, selectedColor])

  useEffect(() => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = imageSrc
    img.onload = () => {
      imgRef.current = img
      const base = baseRef.current
      const overlay = overlayRef.current
      if (base && overlay) {
        base.style.width = '100%'
        base.style.height = 'auto'
        overlay.style.width = '100%'
        overlay.style.height = 'auto'
        const rect = base.getBoundingClientRect()
        const displayWidth = rect.width
        const displayHeight = rect.height
        displaySizeRef.current = { width: displayWidth, height: displayHeight }
        setCanvasSize(base, displayWidth, displayHeight)
        setCanvasSize(overlay, displayWidth, displayHeight)
        const bctx = base.getContext('2d')!
        bctx.clearRect(0, 0, displayWidth, displayHeight)
        bctx.drawImage(img, 0, 0, displayWidth, displayHeight)
        const octx = overlay.getContext('2d')!
        octx.clearRect(0, 0, displayWidth, displayHeight)
        // initialize wallMask if missing (use image natural resolution)
        if (!wallMask) {
          const maskArr = new Uint8ClampedArray(img.width * img.height)
          setWallMask({ mask: maskArr, width: img.width, height: img.height })
        }
      }
    }
  }, [imageSrc])

  useEffect(() => {
    // When parent clears mask (wallMask === null), clear overlay
    if (wallMask === null) {
      const overlay = overlayRef.current
      const img = imgRef.current
      if (overlay && img) {
        const ctx = overlay.getContext('2d')!
        ctx.clearRect(0, 0, img.width, img.height)
      }
    }
  }, [wallMask])

  const toLocal = (clientX: number, clientY: number) => {
    const overlay = overlayRef.current
    const img = imgRef.current
    if (!overlay || !img) return null
    const rect = overlay.getBoundingClientRect()
    const xCss = clientX - rect.left
    const yCss = clientY - rect.top
    const maskW = wallMask ? wallMask.width : img.width
    const maskH = wallMask ? wallMask.height : img.height
    const mx = Math.floor((xCss / rect.width) * maskW)
    const my = Math.floor((yCss / rect.height) * maskH)
    return { x: xCss, y: yCss, mx, my, rect }
  }

  const drawCircle = (x: number, y: number) => {
    const overlay = overlayRef.current
    if (!overlay) return
    const ctx = overlay.getContext('2d')!
    ctx.save()
    ctx.fillStyle = selectedColor || 'rgba(255,0,0,0.5)'
    ctx.beginPath()
    ctx.arc(x, y, BRUSH_SIZE / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    // also update logical mask
    const img = imgRef.current
    if (img && wallMask) {
      const rect = overlay.getBoundingClientRect()
      const radiusMask = Math.ceil((BRUSH_SIZE / rect.width) * wallMask.width / 2)
      applyMaskCircle(Math.floor((x / rect.width) * wallMask.width), Math.floor((y / rect.height) * wallMask.height), radiusMask, drawMode)
    }
  }

  const drawLine = (x1: number, y1: number, x2: number, y2: number) => {
    const overlay = overlayRef.current
    if (!overlay) return
    const ctx = overlay.getContext('2d')!
    ctx.save()
    ctx.strokeStyle = selectedColor || 'rgba(255,0,0,0.5)'
    ctx.lineWidth = BRUSH_SIZE
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.restore()
    // also update logical mask along the stroke
    const overlayRect = overlay.getBoundingClientRect()
    if (wallMask) {
      const maskW = wallMask.width
      const maskH = wallMask.height
      const x1m = Math.floor((x1 / overlayRect.width) * maskW)
      const y1m = Math.floor((y1 / overlayRect.height) * maskH)
      const x2m = Math.floor((x2 / overlayRect.width) * maskW)
      const y2m = Math.floor((y2 / overlayRect.height) * maskH)
      const dx = x2m - x1m
      const dy = y2m - y1m
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)))
      const radiusMask = Math.ceil((BRUSH_SIZE / overlayRect.width) * maskW / 2)
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const ix = Math.floor(x1m + (x2m - x1m) * t)
        const iy = Math.floor(y1m + (y2m - y1m) * t)
        applyMaskCircle(ix, iy, radiusMask, drawMode)
      }
    }
  }

  const applyMaskCircle = (mx: number, my: number, r: number, mode: 'brush' | 'eraser') => {
    if (!wallMask) return
    const w = wallMask.width
    const h = wallMask.height
    const rSq = r * r
    const x0 = Math.max(0, mx - r)
    const x1 = Math.min(w - 1, mx + r)
    const y0 = Math.max(0, my - r)
    const y1 = Math.min(h - 1, my + r)
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx - mx
        const dy = yy - my
        if (dx * dx + dy * dy <= rSq) {
          const idx = yy * w + xx
          wallMask.mask[idx] = mode === 'brush' ? 1 : 0
        }
      }
    }
    // publish a copy
    setWallMask({ mask: new Uint8ClampedArray(wallMask.mask), width: w, height: h })
  }

  const hexToRgb = (hex: string) => {
    if (!hex) return { r: 255, g: 0, b: 0 }
    if (hex.startsWith('#')) {
      let h = hex.replace('#', '')
      if (h.length === 3) h = h.split('').map(c => c + c).join('')
      const bigint = parseInt(h, 16)
      return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 }
    }
    // fallback to named color parsing
    return { r: 255, g: 0, b: 0 }
  }

  const redrawOverlayFromWallMask = () => {
    const overlay = overlayRef.current
    if (!overlay || !wallMask) return
    const rect = overlay.getBoundingClientRect()
    const maskW = wallMask.width
    const maskH = wallMask.height
    const off = document.createElement('canvas')
    off.width = maskW
    off.height = maskH
    const offCtx = off.getContext('2d')!
    const id = offCtx.createImageData(maskW, maskH)
    const { r, g, b } = hexToRgb(typeof selectedColor === 'string' ? selectedColor : '')
    for (let i = 0; i < wallMask.mask.length; i++) {
      const v = wallMask.mask[i]
      const di = i * 4
      if (v) {
        id.data[di] = r
        id.data[di + 1] = g
        id.data[di + 2] = b
        id.data[di + 3] = 160
      } else {
        id.data[di + 3] = 0
      }
    }
    offCtx.putImageData(id, 0, 0)
    const octx = overlay.getContext('2d')!
    octx.clearRect(0, 0, rect.width, rect.height)
    octx.drawImage(off, 0, 0, maskW, maskH, 0, 0, rect.width, rect.height)
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const p = toLocal(e.clientX, e.clientY)
    if (!p) return
    isDrawingRef.current = true
    lastPointRef.current = { x: p.x, y: p.y }
    drawCircle(p.x, p.y)
    applyMaskCircle(p.mx, p.my, Math.ceil((BRUSH_SIZE / p.rect.width) * (wallMask ? wallMask.width : imgRef.current!.width) / 2), drawMode)
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return
    const p = toLocal(e.clientX, e.clientY)
    if (!p) return
    const start = lastPointRef.current
    drawLine(start.x, start.y, p.x, p.y)
    const overlayRect = p.rect
    const maskW = wallMask ? wallMask.width : imgRef.current!.width
    const maskH = wallMask ? wallMask.height : imgRef.current!.height
    const lastMx = Math.floor((start.x / overlayRect.width) * maskW)
    const lastMy = Math.floor((start.y / overlayRect.height) * maskH)
    const steps = Math.max(1, Math.ceil(Math.hypot(p.mx - lastMx, p.my - lastMy)))
    const radiusMask = Math.ceil((BRUSH_SIZE / overlayRect.width) * maskW / 2)
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const ix = Math.floor(lastMx + (p.mx - lastMx) * t)
      const iy = Math.floor(lastMy + (p.my - lastMy) * t)
      applyMaskCircle(ix, iy, radiusMask, drawMode)
    }
    lastPointRef.current = { x: p.x, y: p.y }
  }

  const handleMouseUp = () => {
    isDrawingRef.current = false
  }

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const t = e.touches[0]
    const p = toLocal(t.clientX, t.clientY)
    if (!p) return
    setIsDrawing(true)
    lastX = p.x
    lastY = p.y
    drawCircle(p.x, p.y)
    applyMaskCircle(p.mx, p.my, Math.ceil((BRUSH_SIZE / p.rect.width) * (wallMask ? wallMask.width : imgRef.current!.width) / 2), drawMode)
  }

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    if (!isDrawing) return
    const t = e.touches[0]
    const p = toLocal(t.clientX, t.clientY)
    if (!p) return
    drawLine(lastX, lastY, p.x, p.y)
    const overlayRect = p.rect
    const maskW = wallMask ? wallMask.width : imgRef.current!.width
    const maskH = wallMask ? wallMask.height : imgRef.current!.height
    const lastMx = Math.floor((lastX / overlayRect.width) * maskW)
    const lastMy = Math.floor((lastY / overlayRect.height) * maskH)
    const steps = Math.max(1, Math.ceil(Math.hypot(p.mx - lastMx, p.my - lastMy)))
    const radiusMask = Math.ceil((BRUSH_SIZE / overlayRect.width) * maskW / 2)
    for (let i = 0; i <= steps; i++) {
      const t2 = i / steps
      const ix = Math.floor(lastMx + (p.mx - lastMx) * t2)
      const iy = Math.floor(lastMy + (p.my - lastMy) * t2)
      applyMaskCircle(ix, iy, radiusMask, drawMode)
    }
    lastX = p.x
    lastY = p.y
  }

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    setIsDrawing(false)
  }

  return (
    <div className="overflow-auto">
      <div className="relative inline-block w-full max-w-full">
        <canvas
          ref={baseRef}
          className="block max-w-full"
        />
        <canvas
          ref={overlayRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="absolute top-0 left-0 cursor-crosshair"
        />
      </div>
    </div>
  )
}
