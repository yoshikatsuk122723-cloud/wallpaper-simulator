"use client"
import React, { useState } from 'react'
import UploadDropzone from './UploadDropzone'
import CanvasEditor from './CanvasEditor'
import BeforeAfterToggle from './BeforeAfterToggle'
import { detectWallRegion, WallMask } from '../lib/wallDetection'

const WALL_COLORS = [
  { id: 'white', label: 'ホワイト', value: '#f8fafc' },
  { id: 'ivory', label: 'アイボリー', value: '#f7f1e3' },
  { id: 'beige', label: 'ベージュ', value: '#e9d6b1' },
  { id: 'light-gray', label: 'ライトグレー', value: '#d6d8dc' },
  { id: 'gray', label: 'グレー', value: '#8f99a8' },
  { id: 'dark-gray', label: 'ダークグレー', value: '#4b5563' },
  { id: 'black', label: 'ブラック', value: '#111827' },
]

export default function WallpaperApp() {
  const [imageSrc, setImageSrc] = useState<string | null>(null)
  const [wallMask, setWallMask] = useState<WallMask | null>(null)
  const [selectedColor, setSelectedColor] = useState(WALL_COLORS[0].value)
  const [showAfter, setShowAfter] = useState(true)
  const [statusMessage, setStatusMessage] = useState('壁の検出ボタンを押してください。')
  const [isDetecting, setIsDetecting] = useState(false)
  const [brushSize, setBrushSize] = useState(20)
  const [drawMode, setDrawMode] = useState<'brush' | 'eraser'>('brush')

  const handleUpload = (file: File) => {
    const url = URL.createObjectURL(file)
    setImageSrc(url)
    
    // 初期マスク作成（手動描画用に空マスク）
    const img = new Image()
    img.src = url
    img.onload = () => {
      // create an empty mask at the image's natural resolution so canvas mapping is 1:1
      const width = img.width
      const height = img.height
      const emptyMask = new Uint8ClampedArray(width * height)
      setWallMask({ mask: emptyMask, width, height })
      setStatusMessage('壁の検出ボタンを押すか、ブラシで壁を手動描画してください。')
    }
  }

  const detectWall = async () => {
    if (!imageSrc) return
    setIsDetecting(true)
    setStatusMessage('壁領域を検出中です…')
    try {
      const mask = await detectWallRegion(imageSrc)
      if (mask.width === 0 || mask.height === 0 || !mask.mask.some((v) => v > 0)) {
        setWallMask(null)
        setStatusMessage('壁領域を自動検出できませんでした。ブラシで手動描画してください。')
      } else {
        setWallMask(mask)
        setStatusMessage('壁領域を検出しました。色を選択してください。')
      }
    } catch (error) {
      console.error('Wall detection failed:', error)
      setWallMask(null)
      setStatusMessage('壁検出エラー。ブラシで手動描画してください。')
    } finally {
      setIsDetecting(false)
    }
  }

  const clearMask = () => {
    setWallMask(null)
    setStatusMessage('壁の検出結果をクリアしました。再検出してください。')
  }

  return (
    <div className="p-4 max-w-6xl mx-auto">
      <h1 className="text-2xl font-semibold mb-4">壁紙シミュレーター</h1>
      <div className="grid gap-4 lg:grid-cols-[minmax(320px,360px)_1fr]">
        <div className="space-y-4">
          <UploadDropzone onUpload={handleUpload} />

          <div className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold">壁の自動検出</h2>
                <p className="text-xs text-gray-500">壁を優先的に検出し、窓・家具・床・天井を除外します。</p>
              </div>
              <button
                onClick={detectWall}
                disabled={!imageSrc || isDetecting}
                className="w-full rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-indigo-300 sm:w-auto"
              >
                {isDetecting ? '検出中…' : '壁を検出'}
              </button>
            </div>
            <div className="mt-3 text-sm text-gray-600">{statusMessage}</div>
            <button
              onClick={clearMask}
              disabled={!wallMask}
              className="mt-3 w-full rounded-2xl bg-gray-100 px-4 py-3 text-sm font-medium text-gray-700 transition disabled:opacity-50 sm:w-auto"
            >
              検出結果をクリア
            </button>
          </div>

          <div className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold mb-3">壁の色を選択</h2>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {WALL_COLORS.map((color) => (
                <button
                  key={color.id}
                  type="button"
                  onClick={() => setSelectedColor(color.value)}
                  className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-center text-xs font-semibold transition ${selectedColor === color.value ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                >
                  <span className="h-10 w-10 rounded-full border" style={{ background: color.value }} />
                  <span>{color.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold mb-3">描画ツール</h2>
            <div className="flex gap-2 mb-3">
              <button
                onClick={() => setDrawMode('brush')}
                className={`flex-1 rounded-2xl px-3 py-2 text-sm font-medium transition ${drawMode === 'brush' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                ✏️ ブラシ
              </button>
              <button
                onClick={() => setDrawMode('eraser')}
                className={`flex-1 rounded-2xl px-3 py-2 text-sm font-medium transition ${drawMode === 'eraser' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                🧹 消しゴム
              </button>
            </div>
            <div className="space-y-2">
              <label className="flex items-center justify-between text-sm">
                <span className="font-medium">ブラシサイズ: {brushSize}px</span>
              </label>
              <input
                type="range"
                min="5"
                max="100"
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <p className="mt-2 text-xs text-gray-500">
              {drawMode === 'brush'
                ? '画像上をドラッグして壁を追加してください。'
                : '画像上をドラッグして壁を削除してください。'}
            </p>
          </div>

          <div className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
            <BeforeAfterToggle after={showAfter} onToggle={setShowAfter} />
            <p className="mt-3 text-sm text-gray-500">Before/Afterで壁色変更の違いを確認できます。</p>
          </div>
        </div>

        <div>
          {!imageSrc ? (
            <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-dashed border-gray-300 bg-white p-8 text-center text-gray-500">
              画像をアップロードして壁検出を開始してください。
            </div>
          ) : (
            <div className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
              <CanvasEditor
                imageSrc={imageSrc}
                wallMask={wallMask}
                setWallMask={setWallMask}
                selectedColor={selectedColor}
                showAfter={showAfter}
                brushSize={brushSize}
                drawMode={drawMode}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
