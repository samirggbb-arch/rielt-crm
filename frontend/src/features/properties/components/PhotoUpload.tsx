import { useCallback, useRef, useState } from 'react'

export interface UploadedPhoto {
  storagePath: string
  publicUrl: string | null
  previewUrl: string
}

// Property photos are stored at-rest as base64 data URLs in `PropertyPhoto.url`
// (String column). This matches the existing avatar pattern (`User.avatarUrl`).
// No external storage backend (Supabase Storage / S3) is wired yet — that is
// future PROPERTY-PHOTO-STORAGE-BACKEND-1. For now the file is converted to a
// data URL client-side via FileReader (no /api/properties/upload route exists).
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (typeof result === 'string') resolve(result)
      else reject(new Error('Не удалось прочитать файл'))
    }
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'))
    reader.readAsDataURL(file)
  })
}

interface Props {
  photos: UploadedPhoto[]
  onChange: (photos: UploadedPhoto[]) => void
  maxPhotos?: number
  maxSizeMb?: number
}

const MAX_PHOTOS = 20
const MAX_MB = 2
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export function PhotoUpload({ photos, onChange, maxPhotos = MAX_PHOTOS, maxSizeMb = MAX_MB }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function uploadFiles(files: FileList) {
    if (photos.length >= maxPhotos) {
      setError(`Максимум ${maxPhotos} фотографий`)
      return
    }

    const allowed = Array.from(files).slice(0, maxPhotos - photos.length)
    const invalidType = allowed.find((f) => !ALLOWED_TYPES.includes(f.type))
    if (invalidType) {
      setError('Только JPEG, PNG, WebP')
      return
    }
    const tooBig = allowed.find((f) => f.size > maxSizeMb * 1024 * 1024)
    if (tooBig) {
      setError(`Максимум ${maxSizeMb} МБ на файл`)
      return
    }

    setError('')
    setUploading(true)
    const newPhotos: UploadedPhoto[] = []

    try {
      for (const file of allowed) {
        const dataUrl = await readFileAsDataUrl(file)
        newPhotos.push({
          storagePath: dataUrl,
          publicUrl: dataUrl,
          previewUrl: dataUrl,
        })
      }
      onChange([...photos, ...newPhotos])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const handleFiles = useCallback(
    (files: FileList | null) => { if (files?.length) void uploadFiles(files) },
    [photos],
  )

  function removePhoto(index: number) {
    onChange(photos.filter((_, i) => i !== index))
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files) }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${uploading ? 'pointer-events-none opacity-60' : ''}`}
        style={{
          borderColor: dragOver ? 'var(--c-accent)' : 'var(--c-line-2)',
          background: dragOver ? 'var(--c-accent-soft)' : 'transparent',
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        {uploading ? (
          <p className="text-sm" style={{ color: 'var(--c-accent)' }}>Загрузка...</p>
        ) : (
          <>
            <p className="text-sm text-gray-600">Перетащи файлы или нажми для выбора</p>
            <p className="mt-1 text-xs text-gray-400">
              JPEG, PNG, WebP · макс. {maxSizeMb} МБ · до {maxPhotos} фото
            </p>
          </>
        )}
      </div>

      {error && <p className="text-xs text-red-500">{error}</p>}

      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((photo, i) => (
            <div key={photo.storagePath} className="relative group">
              <img
                src={photo.previewUrl}
                alt={`Фото ${i + 1}`}
                className="h-20 w-20 rounded-lg object-cover border border-gray-200"
              />
              <button
                type="button"
                onClick={() => removePhoto(i)}
                aria-label="Удалить фото"
                /* MOBILE-FIX-1B.2-trim (U1): always visible on touch (< lg);
                   keep the hover-reveal affordance on ≥ lg desktop. Size bumped
                   20×20 → 32×32 for WCAG 2.5.5 touch target. */
                className="absolute -top-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full bg-red-500 text-white text-sm shadow-sm opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
