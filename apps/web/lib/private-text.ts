const patterns = [
  ["PRIVATE_KEY", /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z ]+ )?PRIVATE KEY-----/g],
  ["GITHUB_TOKEN", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g],
  ["API_KEY", /\b(?:AIza[A-Za-z0-9_-]{35}|sk-(?:proj-)?[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16})\b/g],
  ["JWT_TOKEN", /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g],
  ["EMAIL", /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
  ["INTERNAL_ID", /\b(?:usr|acct|org|tenant)_[A-Za-z0-9-]{8,}\b/g],
  ["SECRET", /\b[A-Z0-9_]{0,96}(?:api[_-]?key|token|password|secret)"?\s*[:=]\s*["']?(?!process\.env\.|import\.meta\.env\.)([A-Za-z0-9!_./+=@-]{8,})/gi],
] as const;

export function sensitiveSpans(input: string) {
  const candidates = patterns.flatMap(([kind, rule]) => Array.from(input.matchAll(rule), match => {
    const value = match[1] ?? match[0];
    const start = match.index + match[0].lastIndexOf(value);
    return { kind, start, end: start + value.length };
  }));
  candidates.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: typeof candidates = [];
  for (const span of candidates) {
    const last = merged.at(-1);
    if (last && span.start < last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

export function redact(input: string) {
  const values = new Map<string, string>();
  const tokens = new Map<string, string>();
  const occupied = new Set(input.match(/\[[A-Z_]+_\d+\]/g));
  let text = "";
  let offset = 0;
  let index = 0;
  for (const { kind, start, end } of sensitiveSpans(input)) {
    const value = input.slice(start, end);
    let token = tokens.get(value);
    if (!token) {
      do { token = "[" + kind + "_" + ++index + "]"; } while (occupied.has(token));
      tokens.set(value, token);
      values.set(token, value);
    }
    text += input.slice(offset, start) + token;
    offset = end;
  }
  return { text: text + input.slice(offset), values };
}

export function restore(input: string, values: ReadonlyMap<string, string>) {
  return input.replace(/\[[A-Z_]+_\d+\]/g, placeholder => values.get(placeholder) ?? placeholder);
}
