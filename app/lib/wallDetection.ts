export type WallMask = {
  mask: Uint8ClampedArray
  width: number
  height: number
}

const loadImage = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = src
    img.onload = () => resolve(img)
    img.onerror = reject
  })
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const getPixelIndex = (x: number, y: number, width: number) => y * width + x

const distanceSq = (r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) => {
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return dr * dr + dg * dg + db * db
}

// Sobel gradient magnitude
function computeEdgeMap(data: Uint8ClampedArray, width: number, height: number) {
  const gray = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const off = (y * width + x) * 4
      const r = data[off]
      const g = data[off + 1]
      const b = data[off + 2]
      gray[y * width + x] = 0.299 * r + 0.587 * g + 0.114 * b
    }
  }
  const edge = new Float32Array(width * height)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx = (
        -1 * gray[(y - 1) * width + (x - 1)] + 1 * gray[(y - 1) * width + (x + 1)] +
        -2 * gray[y * width + (x - 1)] + 2 * gray[y * width + (x + 1)] +
        -1 * gray[(y + 1) * width + (x - 1)] + 1 * gray[(y + 1) * width + (x + 1)]
      )
      const gy = (
        -1 * gray[(y - 1) * width + (x - 1)] + -2 * gray[(y - 1) * width + x] + -1 * gray[(y - 1) * width + (x + 1)] +
         1 * gray[(y + 1) * width + (x - 1)] +  2 * gray[(y + 1) * width + x] +  1 * gray[(y + 1) * width + (x + 1)]
      )
      edge[y * width + x] = Math.hypot(gx, gy)
    }
  }
  return { gray, edge }
}

// Flood-fill region growth with color similarity and edge avoidance
function floodFillMask(startX: number, startY: number, data: Uint8ClampedArray, width: number, height: number, gray: Float32Array, edge: Float32Array, maxColorDistSq: number, edgeThreshold: number, visited: Uint8Array) {
  const stack: number[] = []
  const mask = new Uint8ClampedArray(width * height)
  const startIdx = getPixelIndex(startX, startY, width)
  const off = startIdx * 4
  const sr = data[off]
  const sg = data[off + 1]
  const sb = data[off + 2]
  stack.push(startIdx)
  visited[startIdx] = 1
  
  while (stack.length) {
    const idx = stack.pop()!
    const px = idx % width
    const py = Math.floor(idx / width)
    const o = idx * 4
    const r = data[o]
    const g = data[o + 1]
    const b = data[o + 2]
    const d = distanceSq(sr, sg, sb, r, g, b)
    if (d > maxColorDistSq) continue
    if (edge[idx] > edgeThreshold) continue
    mask[idx] = 255
    
    // Add unvisited neighbors to stack
    const neighbors = [
      { ni: idx - 1, nx: px - 1 },    // left
      { ni: idx + 1, nx: px + 1 },    // right
      { ni: idx - width, nx: px },    // top
      { ni: idx + width, nx: px }     // bottom
    ]
    
    for (const { ni, nx } of neighbors) {
      if (ni < 0 || ni >= width * height) continue
      if (px === 0 && nx < 0) continue
      if (px === width - 1 && nx >= width) continue
      if (visited[ni]) continue
      visited[ni] = 1
      stack.push(ni)
    }
  }
  return mask
}

// connected components labeling for mask aggregation
function labelComponents(mask: Uint8ClampedArray, width: number, height: number) {
  const labels = new Int32Array(width * height).fill(0)
  let currentLabel = 0
  for (let i = 0; i < width * height; i++) {
    if (mask[i] === 0 || labels[i] !== 0) continue
    currentLabel++
    const stack = [i]
    labels[i] = currentLabel
    while (stack.length) {
      const idx = stack.pop()!
      const x = idx % width
      const y = Math.floor(idx / width)
      
      // Check 4-neighbors: left, right, top, bottom
      const neighbors = [
        { ni: idx - 1, nx: x - 1 },    // left
        { ni: idx + 1, nx: x + 1 },    // right
        { ni: idx - width, nx: x },    // top
        { ni: idx + width, nx: x }     // bottom
      ]
      
      for (const { ni, nx } of neighbors) {
        if (ni < 0 || ni >= width * height) continue
        if (x === 0 && nx < 0) continue  // wrap-around prevention for left
        if (x === width - 1 && nx >= width) continue  // wrap-around prevention for right
        if (labels[ni] !== 0) continue
        if (mask[ni] === 0) continue
        labels[ni] = currentLabel
        stack.push(ni)
      }
    }
  }
  return { labels, count: currentLabel }
}

export async function detectWallRegion(imageSrc: string): Promise<WallMask> {
  try {
    const image = await loadImage(imageSrc)
    const maxDim = 480
    const scale = Math.min(1, maxDim / Math.max(image.width, image.height))
    const width = Math.max(160, Math.floor(image.width * scale))
    const height = Math.max(160, Math.floor(image.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0, width, height)

    const imageData = ctx.getImageData(0, 0, width, height)
    const data = imageData.data

    const { gray, edge } = computeEdgeMap(data, width, height)

    // Compute max edge safely without spreading
    let maxEdgeVal = 0
    for (let i = 0; i < edge.length; i++) {
      if (edge[i] > maxEdgeVal) maxEdgeVal = edge[i]
    }

    // Seeds: sample across three columns near upper-middle of image (likely wall region)
    const seedYs = [Math.floor(height * 0.30), Math.floor(height * 0.40)]
    const seedXs = [Math.floor(width * 0.25), Math.floor(width * 0.5), Math.floor(width * 0.75)]

    const globalVisited = new Uint8Array(width * height)
    const aggregateMask = new Uint8ClampedArray(width * height)

    const maxColorDistSq = 90 * 90
    const edgeThreshold = Math.max(20, Math.min(80, maxEdgeVal * 0.25))

    for (const sy of seedYs) {
      for (const sx of seedXs) {
        const idx = getPixelIndex(sx, sy, width)
        if (edge[idx] > edgeThreshold * 1.2) continue
        const g = gray[idx]
        if (g < 25 || g > 245) continue
        const region = floodFillMask(sx, sy, data, width, height, gray, edge, maxColorDistSq, edgeThreshold, globalVisited)
        for (let i = 0; i < region.length; i++) if (region[i]) aggregateMask[i] = 255
      }
    }

    // Check if any wall detected
    const hasWall = aggregateMask.some((v) => v > 0)
    if (!hasWall) {
      console.warn('No wall region detected. Returning empty mask.')
      return { mask: new Uint8ClampedArray(width * height), width, height }
    }

    // remove small islands and regions touching bottom/top (floor/ceiling)
    const { labels, count } = labelComponents(aggregateMask, width, height)
    const regionAreas = new Map<number, { area: number; sumY: number; sumX: number; edgeDensity: number; colorVar: number }>()

    for (let i = 1; i <= count; i++) regionAreas.set(i, { area: 0, sumY: 0, sumX: 0, edgeDensity: 0, colorVar: 0 })

    for (let i = 0; i < width * height; i++) {
      const lab = labels[i]
      if (lab === 0) continue
      const y = Math.floor(i / width)
      const x = i % width
      const entry = regionAreas.get(lab)!
      entry.area += 1
      entry.sumY += y
      entry.sumX += x
      entry.edgeDensity += edge[i]
    }

    // compute color variance per region
    const meanColor = new Map<number, { r: number; g: number; b: number }>()
    for (let i = 0; i < width * height; i++) {
      const lab = labels[i]
      if (lab === 0) continue
      const o = i * 4
      const c = meanColor.get(lab) || { r: 0, g: 0, b: 0 }
      c.r += data[o]
      c.g += data[o + 1]
      c.b += data[o + 2]
      meanColor.set(lab, c)
    }
    for (const [lab, c] of meanColor.entries()) {
      const entry = regionAreas.get(lab)!
      c.r /= entry.area
      c.g /= entry.area
      c.b /= entry.area
    }

    // variance
    for (let i = 0; i < width * height; i++) {
      const lab = labels[i]
      if (lab === 0) continue
      const o = i * 4
      const c = meanColor.get(lab)!
      const dr = data[o] - c.r
      const dg = data[o + 1] - c.g
      const db = data[o + 2] - c.b
      regionAreas.get(lab)!.colorVar += (dr * dr + dg * dg + db * db)
    }

    // finalize region metrics
    const finalMask = new Uint8ClampedArray(width * height)
    for (const [lab, metrics] of regionAreas.entries()) {
      const area = metrics.area
      if (area < (width * height) * 0.003) continue
      const cy = metrics.sumY / area
      const avgEdge = metrics.edgeDensity / area
      const colorVar = metrics.colorVar / area

      if (cy > height * 0.82) continue
      if (cy < height * 0.08) continue
      if (avgEdge > 30) continue
      if (colorVar > 1200) continue

      for (let i = 0; i < labels.length; i++) if (labels[i] === lab) finalMask[i] = 255
    }

    // morphological closing
    const closed = new Uint8ClampedArray(width * height)
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = getPixelIndex(x, y, width)
        let count = 0
        for (let ny = y - 1; ny <= y + 1; ny++) {
          for (let nx = x - 1; nx <= x + 1; nx++) {
            if (finalMask[getPixelIndex(nx, ny, width)]) count++
          }
        }
        if (count >= 3) closed[idx] = 255
      }
    }

    return { mask: closed, width, height }
  } catch (error) {
    console.error('Wall detection error:', error)
    return { mask: new Uint8ClampedArray(0), width: 0, height: 0 }
  }
}
