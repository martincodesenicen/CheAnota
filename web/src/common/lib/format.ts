export function extractHostname(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function formatDateInTimeZone(
  isoUtc: string | null | undefined,
  timeZoneId: string | null | undefined,
  includeTime = false,
): string {
  if (!isoUtc) return '';
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '';

  const options: Intl.DateTimeFormatOptions = includeTime
    ? {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }
    : {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      };

  try {
    return new Intl.DateTimeFormat('es-AR', {
      ...options,
      timeZone: timeZoneId || undefined,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('es-AR', options).format(date);
  }
}

export function formatLocalDate(isoDateOnly: string | null | undefined): string {
  if (!isoDateOnly) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDateOnly);
  if (!match) return isoDateOnly;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return isoDateOnly;

  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function getZonedParts(date: Date, timeZoneId: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZoneId,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '00';

  const rawHour = read('hour');
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: rawHour === '24' ? '00' : rawHour,
    minute: read('minute'),
    second: read('second'),
  };
}

function getTimeZoneOffsetMs(utcMs: number, timeZoneId: string): number {
  const parts = getZonedParts(new Date(utcMs), timeZoneId);
  const zonedAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return zonedAsUtc - utcMs;
}

export function formatDateTimeLocalValue(
  isoUtc: string | null | undefined,
  timeZoneId: string | null | undefined,
): string {
  if (!isoUtc) return '';
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '';

  const tz = timeZoneId && isValidTimeZoneId(timeZoneId) ? timeZoneId : detectBrowserTimeZone();
  try {
    const parts = getZonedParts(date, tz);
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  } catch {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}

export function convertDateTimeLocalToIsoUtc(
  localValue: string,
  timeZoneId: string | null | undefined,
): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const checkDate = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    return null;
  }

  const tz = timeZoneId && isValidTimeZoneId(timeZoneId) ? timeZoneId : null;
  if (!tz) {
    const localDate = new Date(year, month - 1, day, hour, minute, 0, 0);
    return Number.isNaN(localDate.getTime()) ? null : localDate.toISOString();
  }

  try {
    const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const firstPassOffset = getTimeZoneOffsetMs(naiveUtcMs, tz);
    const candidateMs = naiveUtcMs - firstPassOffset;
    const refinedOffset = getTimeZoneOffsetMs(candidateMs, tz);
    return new Date(naiveUtcMs - refinedOffset).toISOString();
  } catch {
    const localDate = new Date(year, month - 1, day, hour, minute, 0, 0);
    return Number.isNaN(localDate.getTime()) ? null : localDate.toISOString();
  }
}

export function detectBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.length > 0 ? tz : 'America/Argentina/Buenos_Aires';
  } catch {
    return 'America/Argentina/Buenos_Aires';
  }
}

export function isValidTimeZoneId(timeZoneId: string): boolean {
  const trimmed = timeZoneId.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function getSuggestedTimeZones(): string[] {
  const defaults = [
    'America/Argentina/Buenos_Aires',
    'America/Argentina/Cordoba',
    'America/Argentina/Mendoza',
    'America/Montevideo',
    'America/Santiago',
    'America/Sao_Paulo',
    'America/Bogota',
    'America/Mexico_City',
    'Europe/Madrid',
    'UTC',
  ];

  const detected = detectBrowserTimeZone();
  const intlWithSupported = Intl as typeof Intl & {
    supportedValuesOf?: (key: 'timeZone') => string[];
  };

  if (typeof intlWithSupported.supportedValuesOf === 'function') {
    try {
      const supported = intlWithSupported.supportedValuesOf('timeZone');
      return Array.from(new Set([detected, ...defaults, ...supported]));
    } catch {
      return Array.from(new Set([detected, ...defaults]));
    }
  }

  return Array.from(new Set([detected, ...defaults]));
}

export function normalizeTagInput(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim().toLowerCase();
}