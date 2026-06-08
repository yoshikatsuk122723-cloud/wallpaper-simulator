"use client"
import React from 'react'

type Props = {
  onUpload: (file: File) => void
}

export default function UploadDropzone({ onUpload }: Props) {
  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    onUpload(files[0])
  }

  return (
    <div className="border-2 border-dashed rounded-md p-4 text-center">
      <input
        type="file"
        accept="image/*"
        onChange={(e) => handleFiles(e.target.files)}
        className="mb-2"
      />
      <p className="text-sm text-gray-600">画像をアップロードしてください（壁画像）</p>
    </div>
  )
}
