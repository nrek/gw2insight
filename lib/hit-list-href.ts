export function hitListHref(id: string) {
  const goal = encodeURIComponent(id);
  return `/lists?goal=${goal}#goal-${goal}`;
}
