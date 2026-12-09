export function splitCoins(copper: number) {
  const whole = Math.max(0, Math.floor(copper));
  return {
    gold: Math.floor(whole / 10000),
    silver: Math.floor(whole / 100) % 100,
    copper: whole % 100,
  };
}

export function stackValue(unit: number | null, count: number) {
  if (unit === null) return null;
  return unit * count;
}
