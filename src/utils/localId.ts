export function createLocalId(prefix: string, timestamp: number) {
  // The random suffix provides 128 bits of space for these non-secret IDs.
  const suffix = Array.from({ length: 4 }, () =>
    Math.floor(Math.random() * 0x100000000)
      .toString(16)
      .padStart(8, '0'),
  ).join('');
  return `${prefix}-${timestamp.toString(36)}-${suffix}`;
}
