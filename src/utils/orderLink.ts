export function orderLink(orderId: string) {
  return `orderapp://orders/${encodeURIComponent(orderId)}`;
}
