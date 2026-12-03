const CONNECTOR_TOKEN_RE = /^[&+\-/–—]$/;

/**
 * Razdeli ime ekipe v največ 2 smiselni vrstici (prelom samo na presledkih).
 *
 * - Ena beseda ostane v 1 vrstici (npr. "KLASMETAL").
 * - Več besed se razdeli v 2 čim bolj uravnoteženi vrstici, brez lomljenja
 *   tik ob vezniku (&, -, /, +) in brez osamljene kratke zadnje besede/številke
 *   (npr. "N & N SAUNE 2" → ["N & N", "SAUNE 2"],
 *   "N&N SAUNAS 2" → ["N&N", "SAUNAS 2"]).
 */
export function splitTeamNameLines(name: string): string[] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return words;
  if (words.length === 2) return [words[0]!, words[1]!];

  let best: [string, string] = [words[0]!, words.slice(1).join(" ")];
  let bestScore = Infinity;
  let bestDiff = Infinity;

  for (let k = 1; k < words.length; k++) {
    const left = words.slice(0, k).join(" ");
    const right = words.slice(k).join(" ");
    const maxLen = Math.max(left.length, right.length);
    const diff = Math.abs(left.length - right.length);

    const splitsConnector =
      CONNECTOR_TOKEN_RE.test(words[k - 1]!) || CONNECTOR_TOKEN_RE.test(words[k]!);
    const hasOrphan = left.length <= 2 || right.length <= 2;

    const score = maxLen + (splitsConnector ? 100 : 0) + (hasOrphan ? 20 : 0);

    if (score < bestScore || (score === bestScore && diff < bestDiff)) {
      bestScore = score;
      bestDiff = diff;
      best = [left, right];
    }
  }

  return best;
}
