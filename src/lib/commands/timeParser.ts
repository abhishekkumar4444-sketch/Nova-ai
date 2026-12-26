import type { AssistantLanguage } from '../../types/nova';

export interface ParsedTimeResult {
  triggerAt: number;
  timeDisplay: string;
  hour24: number;
  minute: number;
  isTomorrow: boolean;
  remainingText: string;
  error?: 'invalid' | 'past';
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

function formatDateTime(target: Date, language: AssistantLanguage): string {
  const datePart = target.toLocaleDateString(LOCALE_MAP[language], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const timePart = target.toLocaleTimeString(LOCALE_MAP[language], {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} · ${timePart}`;
}

/**
 * Parses common Hindi, Hinglish, and English time expressions:
 * - "in 15 minutes", "10 minute baad", "1 ghante baad"
 * - "kal subah 7 baje", "tomorrow at 6 PM", "shaam 5:30 baje", "सुबह 7 बजे"
 * Rejects impossible times (e.g., 25:99) and explicit past expressions (e.g., "yesterday 5 pm").
 */
export function parseSpokenTime(
  normalized: string,
  language: AssistantLanguage,
  now: Date = new Date(),
): ParsedTimeResult | null {
  // Explicitly reject past-day references ("yesterday", "beeta kal", "pichle")
  if (/\b(yesterday|beeta\s+kal|last\s+night)\b|बीता\s*कल/i.test(normalized)) {
    return {
      triggerAt: 0,
      timeDisplay: '',
      hour24: 0,
      minute: 0,
      isTomorrow: false,
      remainingText: normalized,
      error: 'past',
    };
  }

  // 1) Relative time: "in 15 minutes" / "15 minute baad" / "1 ghante baad"
  const relativeMatch = normalized.match(
    /(?:in\s+)?(\d{1,3})\s*(minutes|minute|mins|min|मिनट|hours|hour|hrs|hr|ghante|ghanta|घंटे|घंटा)(?:\s+(?:baad|later|mein|me|बाद|में))?/i,
  );
  if (relativeMatch) {
    const amount = Number(relativeMatch[1]);
    const unit = relativeMatch[2].toLowerCase();
    if (!Number.isFinite(amount) || amount <= 0 || amount > 720) {
      return {
        triggerAt: 0,
        timeDisplay: '',
        hour24: 0,
        minute: 0,
        isTomorrow: false,
        remainingText: normalized,
        error: 'invalid',
      };
    }

    const isHour = /hour|hr|ghant|घंट/.test(unit);
    const target = new Date(
      now.getTime() + amount * (isHour ? 60 : 1) * 60 * 1000,
    );
    return {
      triggerAt: target.getTime(),
      timeDisplay: formatDateTime(target, language),
      hour24: target.getHours(),
      minute: target.getMinutes(),
      isTomorrow: target.getDate() !== now.getDate(),
      remainingText: normalized.replace(relativeMatch[0], ' ').trim(),
    };
  }

  // Reject impossible colon times like 25:99 or 12:75
  const colonCheck = normalized.match(/\b(\d{1,2}):(\d{2})\b/);
  if (colonCheck) {
    const h = Number(colonCheck[1]);
    const m = Number(colonCheck[2]);
    if (h > 23 || m > 59) {
      return {
        triggerAt: 0,
        timeDisplay: '',
        hour24: 0,
        minute: 0,
        isTomorrow: false,
        remainingText: normalized,
        error: 'invalid',
      };
    }
  }

  // 2) Absolute time with optional day & day-part marker
  const isTomorrow = /\b(kal|tomorrow)\b|कल/i.test(normalized);
  const isTodayExplicit = /\b(aaj|today)\b|आज/i.test(normalized);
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
  if (rawHour < 0 || rawHour > 23 || minute < 0 || minute > 59) {
    return {
      triggerAt: 0,
      timeDisplay: '',
      hour24: 0,
      minute: 0,
      isTomorrow: false,
      remainingText: normalized,
      error: 'invalid',
    };
  }

  const hour24 = applyDayPart(rawHour, inlineMeridiem ?? dayPartMatch?.[0]);
  if (hour24 < 0 || hour24 > 23) {
    return {
      triggerAt: 0,
      timeDisplay: '',
      hour24: 0,
      minute: 0,
      isTomorrow: false,
      remainingText: normalized,
      error: 'invalid',
    };
  }

  const target = new Date(now.getTime());
  target.setSeconds(0, 0);
  target.setHours(hour24, minute);
  let resolvedTomorrow = isTomorrow;
  if (isTomorrow) {
    target.setDate(target.getDate() + 1);
  } else if (target.getTime() <= now.getTime()) {
    if (isTodayExplicit) {
      return {
        triggerAt: 0,
        timeDisplay: '',
        hour24,
        minute,
        isTomorrow: false,
        remainingText: normalized,
        error: 'past',
      };
    }
    target.setDate(target.getDate() + 1);
    resolvedTomorrow = true;
  }

  const remainingText = normalized
    .replace(clockMatch[0], ' ')
    .replace(/\b(kal|tomorrow|aaj|today)\b|कल|आज/gi, ' ')
    .replace(
      /\b(subah|morning|dopahar|afternoon|shaam|sham|evening|raat|night|am|pm)\b|सुबह|दोपहर|शाम|रात/gi,
      ' ',
    )
    .trim();

  return {
    triggerAt: target.getTime(),
    timeDisplay: formatDateTime(target, language),
    hour24,
    minute,
    isTomorrow: resolvedTomorrow,
    remainingText,
  };
}
