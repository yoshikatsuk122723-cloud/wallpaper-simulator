"use client"
import React from 'react'

type Props = {
  after: boolean
  onToggle: (v: boolean) => void
}

export default function BeforeAfterToggle({ after, onToggle }: Props) {
  return (
    <div className="flex items-center gap-3">
      <label className="text-sm">Before</label>
      <button
        onClick={() => onToggle(!after)}
        className="px-3 py-1 bg-gray-200 rounded-full"
      >
        {after ? 'After' : 'Before'}
      </button>
      <label className="text-sm">After</label>
    </div>
  )
}
