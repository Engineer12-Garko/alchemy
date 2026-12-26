const METHOD_LABELS: Record<string, string> = {
  visual: 'Visual',
  'worked-example': 'Worked examples',
  audio: 'Audio',
  'retrieval-practice': 'Retrieval practice',
}

export function preferenceChipLabel(preferences?: Record<string, unknown> | null): string {
  const methodKey = String(preferences?.preferred_modality ?? 'visual')
  const method = METHOD_LABELS[methodKey] ?? 'Visual'
  const hours = Number(preferences?.weekly_goal_hours ?? 8)
  const safeHours = Number.isFinite(hours) && hours > 0 ? hours : 8
  return `${method} · ${safeHours}h/wk`
}
