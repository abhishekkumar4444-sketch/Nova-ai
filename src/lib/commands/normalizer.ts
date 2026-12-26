import type { AssistantLanguage } from '../../types/nova';

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export function toAsciiDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => DEVANAGARI_DIGITS[digit] ?? digit);
}

/**
 * Normalizes Hindi (Devanagari), Hinglish, and English voice transcripts by
 * converting Devanagari digits, stripping optional wake/filler words, and
 * tidying punctuation so downstream command handlers stay simple and reliable.
 */
export function normalizeCommand(rawInput: string): string {
  let text = toAsciiDigits(rawInput).trim().toLowerCase();

  // Normalize punctuation spacing
  text = text.replace(/[,।!?]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Strip optional leading wake phrase or polite filler
  text = text.replace(
    /^(?:hey\s+nova|hi\s+nova|ok\s+nova|nova|हे\s*नोवा|नोवा)\s+/i,
    '',
  );
  text = text.replace(/^(?:please|zara|bhai|yaar|कृपया|ज़रा|जरा)\s+/i, '');
  text = text.replace(/\s+(?:please|yaar|bhai|कृपया)$/i, '');

  return text.trim();
}

export function pickReply(
  lang: AssistantLanguage,
  replies: { hinglish: string; hindi: string; english: string },
): string {
  if (lang === 'hi-IN') return replies.hindi;
  if (lang === 'en-IN') return replies.hinglish;
  return replies.english;
}

export function cleanLabelText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[-:,\s]+|[-:,\s]+$/g, '')
    .trim();
}
