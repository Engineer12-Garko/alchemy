import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from './api_client'

describe('apiRequest uploads', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.sessionStorage.clear()
  })

  it('does not set a multipart Content-Type header so the browser can supply the boundary', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ id: 1 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const form = new FormData()
    form.append('file', new File(['notes'], 'notes.txt', { type: 'text/plain' }))
    await apiRequest('/materials', { method: 'POST', body: form })
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.has('Content-Type')).toBe(false)
  })
})
