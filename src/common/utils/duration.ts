const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

/**
 * Parses a simple duration such as "30s", "15m", "24h" or "1d" (or a plain
 * number of seconds) into seconds. Returns null for invalid input.
 */
export function parseDurationToSeconds(value: string): number | null {
  const match = /^(\d+)\s*([smhd])?$/i.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = (match[2] ?? 's').toLowerCase();
  const seconds = amount * UNIT_SECONDS[unit];
  return seconds > 0 ? seconds : null;
}
