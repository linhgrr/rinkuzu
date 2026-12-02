/** Topic names are stored as entered. Public copy supplies its own quiz label. */
export function topicDisplayName(name: string): string {
  const trimmed = name.trim();
  const normalized = trimmed.normalize('NFC');
  const subject = normalized.replace(/^trắc\s+nghiệm[\s\p{P}|]+/iu, '');
  return subject && subject !== normalized ? subject : trimmed;
}
