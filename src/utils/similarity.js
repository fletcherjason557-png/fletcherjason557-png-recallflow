const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'of', 'to', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'it', 'its',
  'this', 'that', 'and', 'or', 'as', 'into', 'they', 'their', 'which',
]);

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  const raw = norm.split(' ');
  const filtered = raw.filter((t) => t.length > 1 && !STOP_WORDS.has(t));
  return filtered.length > 0 ? filtered : raw;
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Returns a 0..1 similarity score comparing a student's response to a model answer.
 * Used both as a helpful visual guide during Student Self-Marking and to flag
 * suspicious self-marks during Teacher Marking Moderation.
 */
function calculateSimilarity(studentAnswer, modelAnswer) {
  const normStudent = normalizeText(studentAnswer);
  const normModel = normalizeText(modelAnswer);

  if (!normStudent || !normModel) return 0;
  if (normStudent === normModel) return 1;

  // Direct substring match for concise factual answers
  if (normModel.includes(normStudent) && normStudent.length >= Math.max(4, normModel.length * 0.55)) {
    return 0.88;
  }
  if (normStudent.includes(normModel) && normModel.length >= 3) {
    return 0.92;
  }

  const studentTokens = tokenize(normStudent);
  const modelTokens = tokenize(normModel);

  let matchedModelTokens = 0;
  for (const mt of modelTokens) {
    const exactOrClose = studentTokens.some((st) => {
      if (st === mt) return true;
      if (mt.length >= 4 && st.length >= 4) {
        const dist = levenshtein(st, mt);
        return dist <= (mt.length >= 7 ? 2 : 1);
      }
      return false;
    });
    if (exactOrClose) matchedModelTokens++;
  }

  const recall = modelTokens.length ? matchedModelTokens / modelTokens.length : 0;
  const precision = studentTokens.length ? Math.min(1, matchedModelTokens / studentTokens.length) : 0;
  const tokenF1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;

  const maxLen = Math.max(normStudent.length, normModel.length);
  const charSim = maxLen > 0 ? Math.max(0, 1 - levenshtein(normStudent, normModel) / maxLen) : 0;

  const blended = Math.max(tokenF1 * 0.72 + charSim * 0.28, recall * 0.85);
  return Math.round(Math.min(1, blended) * 100) / 100;
}

/**
 * Flags self-marks that strongly disagree with answer similarity so teachers
 * can prioritize them during Marking Moderation.
 */
function shouldFlagDiscrepancy(studentAnswer, selfMark, similarityScore) {
  const trimmed = String(studentAnswer || '').trim();
  if (selfMark === 1) {
    // Student marked themselves right, but answer is blank or very low similarity
    if (!trimmed || trimmed.length < 2) return 1;
    if (similarityScore < 0.32) return 1;
  }
  if (selfMark === 0) {
    // Student marked themselves wrong even though their answer is nearly identical
    if (similarityScore >= 0.85) return 1;
  }
  return 0;
}

module.exports = {
  normalizeText,
  calculateSimilarity,
  shouldFlagDiscrepancy,
};
