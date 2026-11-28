export function dollarsToCents(price: number) {
  return Math.round(price * 100);
}

export function formatUsd(cents: number) {
  return `$${(cents / 100).toFixed(2)} USD`;
}
