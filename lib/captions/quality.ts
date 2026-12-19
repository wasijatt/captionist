export function isCharacterChangeWithinLimit(original: string, candidate: string, maxRatio = 0.25): boolean {
  if (!original) return candidate.length === 0;
  const distance = editDistance(original, candidate);
  return distance / original.length <= maxRatio;
}

export function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = old;
    }
  }
  return row[b.length];
}

export interface CorrectionExample {
  wrong: string;
  right: string;
  fullSentence?: string;
}

function tokens(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}'-]+/gu) ?? [];
}

export function retrieveFewShotExamples(query: string, examples: CorrectionExample[], limit = 6): CorrectionExample[] {
  const queryTokens = new Set(tokens(query));
  return examples
    .map((example) => {
      const exampleTokens = new Set(tokens(`${example.wrong} ${example.fullSentence ?? ""}`));
      let overlap = 0;
      for (const token of queryTokens) if (exampleTokens.has(token)) overlap++;
      const score = overlap / Math.max(1, queryTokens.size);
      return { example, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .filter((item) => item.score > 0)
    .map((item) => item.example);
}
