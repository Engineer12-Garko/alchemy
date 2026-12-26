const LOCAL_MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const VERCEL_MAX_UPLOAD_BYTES = 4 * 1024 * 1024

export const MATERIAL_EXTENSIONS = ['.pdf', '.txt', '.md', '.csv'] as const
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp'] as const

export function maxUploadBytes(hostname = window.location.hostname): number {
  const local = hostname === 'localhost' || hostname === '127.0.0.1'
  return local ? LOCAL_MAX_UPLOAD_BYTES : VERCEL_MAX_UPLOAD_BYTES
}

export function formatUploadLimit(bytes = maxUploadBytes()): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

function extensionOf(filename: string): string {
  const index = filename.lastIndexOf('.')
  return index >= 0 ? filename.slice(index).toLowerCase() : ''
}

export function validateMaterialFile(file: File, limit = maxUploadBytes()): string | null {
  if (!file.size) return 'The selected file is empty. Choose a PDF, TXT, Markdown, or CSV file with text content.'
  if (file.size > limit) return `File exceeds the ${formatUploadLimit(limit)} upload limit.`
  const extension = extensionOf(file.name)
  if (!MATERIAL_EXTENSIONS.includes(extension as typeof MATERIAL_EXTENSIONS[number])) {
    return 'Supported documents are PDF, TXT, Markdown and CSV.'
  }
  return null
}

export function validateImageFile(file: File, limit = maxUploadBytes()): string | null {
  if (!file.size) return 'The selected image is empty.'
  if (file.size > limit) return `File exceeds the ${formatUploadLimit(limit)} upload limit.`
  const extension = extensionOf(file.name)
  const typeOk = file.type.startsWith('image/') || IMAGE_EXTENSIONS.includes(extension as typeof IMAGE_EXTENSIONS[number])
  if (!typeOk) return 'Upload an image to recognize handwriting or equations.'
  return null
}
