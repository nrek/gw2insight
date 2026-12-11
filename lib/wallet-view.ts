export function formatWalletBalance(value: number | undefined) {
  return value === undefined ? "--" : value.toLocaleString();
}

export function hideEmptyWalletBalance(value: number | undefined, hideEmpty: boolean) {
  return hideEmpty && value === 0;
}
