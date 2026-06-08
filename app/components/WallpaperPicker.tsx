"use client"
import React from 'react'

type Props = {
  wallpapers: string[]
  selected: number
  onSelect: (index: number) => void
}

export default function WallpaperPicker({ wallpapers, selected, onSelect }: Props) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {wallpapers.map((src, i) => (
        <button
          key={src}
          onClick={() => onSelect(i)}
          className={`border rounded overflow-hidden ${selected===i? 'ring-2 ring-indigo-500':''}`}
        >
          <img src={src} alt={`wallpaper-${i}`} className="w-full h-20 object-cover" />
        </button>
      ))}
    </div>
  )
}
