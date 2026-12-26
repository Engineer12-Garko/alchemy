import { afterEach, describe, expect, it } from 'vitest'
import { applyTheme, getStoredTheme, persistTheme, THEME_STORAGE_KEY } from './theme'

describe('theme persistence', () => {
  afterEach(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY)
    document.documentElement.dataset.theme = 'light'
    document.documentElement.classList.remove('dark')
  })

  it('defaults to light and persists a dark choice', () => {
    expect(getStoredTheme()).toBe('light')
    persistTheme('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(getStoredTheme()).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    applyTheme('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})
