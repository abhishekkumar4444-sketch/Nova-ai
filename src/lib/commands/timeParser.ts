import type { AssistantLanguage } from '../../types/nova';

export interface ParsedTimeResult {
  triggerAt: number;
  timeDisplay: string;
  hour24: number;
  minute: number;
  isTomorrow: boolean;
  remainingText: string;
}

const LOCALE_MAP: Record<AssistantLanguage, string> = {
  'en-IN': 'en-IN',
  'hi-IN': 'hi-IN',
  'en-US': 'en-US',
};

function applyDayPart(hour: number, dayPart?: string): number {
  const part = (dayPart ?? '').toLowerCase();
  if (
    part === 'pm' ||
    part === 'shaam' ||
    part === 'sham' ||
    part === 'evening' ||
    part === 'raat' ||
    part === 'night' ||
    part === 'dopahar' ||
    part === 'afternoon' ||
    part === 'शाम' ||
    part === 'रात' ||
    part === 'दोपहर'
  ) {
    if (hour >= 1 && hour <= 11) return hour + 12;
    return hour;
  }
  if (
    part === 'am' ||
    part === 'subah' ||
    part === 'morning' ||
    part === 'सुबह'
  ) {
    if (hour === 12) return 0;
    return hour;
  }
  return hour;
}

/**
 * Parses common Hindi, Hinglish, and English time expressions:
 * - "in 15 minutes", "10 minute baad", "1 ghante baad"
 * - "kal subah 7 baje", "shaam 5:30 baje", "tomorrow at 8 am", "सुबह 7 बजे"
 */
export function parseSpokenTime(
  normalized: string,
  language: AssistantLanguage,
  now: Date = new Date(),
): ParsedTimeResult | null {
  // 1) Relative time: "in 15 minutes" / "15 minute baad" / "1 ghante baad"
  const relativeMatch = normalized.match(
    /(?:in\s+)?(\d{1,3})\s*(minute|minutes|min|mins|मिनट|hour|hours|hr|hrs|ghanta|ghante|घंटा|घंटे)(?:\s+(?:baad|later|mein|me|बाद|में))?/i,
  );
  if (relativeMatch) {
    const amount = Number(relativeMatch[1]);
    const unit = relativeMatch[2].toLowerCase();
    if (Number.isFinite(amount) && amount > 0 && amount <= 720) {
      const isHour = /hour|hr|ghant|घंट/.test(unit);
      const target = new Date(
        now.getTime() + amount * (isHour ? 60 : 1) * 60 * 1000,
      );
      const timeDisplay = target.toLocaleTimeString(LOCALE_MAP[language], {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      return {
        triggerAt: target.getTime(),
        timeDisplay,
        hour24: target.getHours(),
        minute: target.getMinutes(),
        isTomorrow: target.getDate() !== now.getDate(),
        remainingText: normalized.replace(relativeMatch[0], ' ').trim(),
      };
    }
  }

  // 2) Absolute time with optional day & day-part marker
  const isTomorrow = /\b(kal|tomorrow)\b|कल/i.test(normalized);
  const dayPartMatch = normalized.match(
    /\b(subah|morning|dopahar|afternoon|shaam|sham|evening|raat|night|am|pm)\b|सुबह|दोपहर|शाम|रात/i,
  );
  const clockMatch = normalized.match(
    /(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:(am|pm)\b|(?:baje|बजे))?/i,
  );

  if (!clockMatch) return null;

  const rawHour = Number(clockMatch[1]);
  const minute = clockMatch[2] ? Number(clockMatch[2]) : 0;
  const inlineMeridiem = clockMatch[3];
  const hasBajeOrMeridiem =
    Boolean(inlineMeridiem) ||
    Boolean(clockMatch[2]) ||
    /baje|बजे|\bat\b/.test(clockMatch[0]) ||
    Boolean(dayPartMatch);

  if (!hasBajeOrMeridiem) return null;
  if (rawHour < 0 || rawHour > 23 || minute < 0 || minute > 59) return null;

  const hour24 = applyDayPart(rawHour, inlineMeridiem ?? dayPartMatch?.[0]);
  if (hour24 < 0 || hour24 > 23) return null;

  const target = new Date(now.getTime());
  target.setSeconds(0, 0);
  target.setHours(hour24, minute);
  let resolvedTomorrow = isTomorrow;
  if (isTomorrow) {
    target.setDate(target.getDate() + 1);
  } else if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
    resolvedTomorrow = true;
  }

  const timeLabel = target.toLocaleTimeString(LOCALE_MAP[language], {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const dayPrefix = resolvedTomorrow
    ? language === 'hi-IN'
      ? 'कल '
      : language === 'en-IN'
        ? 'Kal '
        : 'Tomorrow '
    : '';

  const remainingText = normalized
    .replace(/\b(kal|tomorrow|aaj|today)\b|कल|आज/gi, ' ')
    .replace(
      /\b(subah|morning|dopahar|afternoon|shaam|sham|evening|raat|night|am|pm)\b|सुबह|दोपहर|शाम|रात/gi,
      ' ',
    )
    .replace(clockMatch[0], ' ')
    .trim();

  return {
    triggerAt: target.getTime(),
    timeDisplay: `${dayPrefix}${timeLabel}`,
    hour24,
    minute,
    isTomorrow: resolvedTomorrow,
    remainingText,
  };
}
