export function attributeDelta(active: Record<string, number>, proposed: Record<string, number>) {
  const names = new Set([...Object.keys(active), ...Object.keys(proposed)]);
  return [...names]
    .map((attribute) => ({
      attribute,
      delta: (proposed[attribute] ?? 0) - (active[attribute] ?? 0),
    }))
    .filter((row) => row.delta !== 0)
    .sort((a, b) => a.attribute.localeCompare(b.attribute));
}
