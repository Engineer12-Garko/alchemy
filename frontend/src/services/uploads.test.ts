import { describe, expect, it } from 'vitest'
import { maxUploadBytes, validateImageFile, validateMaterialFile } from './uploads'

function fileWithSize(name: string, size: number, type: string): File {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('upload validation', () => {
  it('uses the Vercel 4 MB cap outside localhost', () => {
    expect(maxUploadBytes('localhost')).toBe(20 * 1024 * 1024)
    expect(maxUploadBytes('alchemy.example')).toBe(4 * 1024 * 1024)
  })

  it('rejects empty, oversized, and unsupported study materials', () => {
    expect(validateMaterialFile(fileWithSize('notes.txt', 0, 'text/plain'))).toMatch(/empty/i)
    expect(validateMaterialFile(fileWithSize('big.pdf', 5 * 1024 * 1024, 'application/pdf'), 4 * 1024 * 1024)).toMatch(/4 MB/)
    expect(validateMaterialFile(fileWithSize('notes.docx', 1200, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'))).toMatch(/PDF, TXT, Markdown and CSV/)
    expect(validateMaterialFile(fileWithSize('notes.md', 1200, 'application/octet-stream'))).toBeNull()
  })

  it('accepts images even when the browser omits a MIME type', () => {
    expect(validateImageFile(fileWithSize('work.png', 800, ''))).toBeNull()
    expect(validateImageFile(fileWithSize('work.pdf', 800, 'application/pdf'))).toMatch(/image/i)
  })
})
