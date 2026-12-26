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