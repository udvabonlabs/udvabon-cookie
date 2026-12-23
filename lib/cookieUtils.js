/**
 * Shared cookie utilities for Udvabon Cookie.
 */

const VALID_SAME_SITE = new Set(['no_restriction', 'lax', 'strict', 'unspecified']);

/**
 * Generates a random unique identifier for DOM element IDs.
 * @return {string}
 */
export function guid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'c-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
}

/**
 * Generates a deterministic 32-bit hash identifying a cookie slot.
 * Mirrors Cookie-Editor's key parts: name, domain, path, storeId, partitionKey.
 * @param {object} cookie
 * @return {number}
 */
export function hashCode(cookie) {
  if (!cookie) {
    return 0;
  }
  const partitionKey = cookie.partitionKey
    ? `${cookie.partitionKey.topLevelSite || ''}\u0000${
        cookie.partitionKey.hasCrossSiteAncestor ? '1' : '0'
      }`
    : '';
  const parts = [
    cookie.name || '',
    cookie.domain || '',
    cookie.path || '',
    cookie.storeId || '',
    partitionKey,
  ];
  if (parts.every((part) => part.length === 0)) {
    return 0;
  }
  const str = parts.join('\u0000');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

/**
 * Constructs a valid URL targeting a cookie based on domain, path, and secure flag.
 * @param {object} cookie
 * @param {string} [fallbackUrl='']
 * @return {string}
 */
export function getUrl(cookie, fallbackUrl = '') {
  if (!cookie || !cookie.domain) {
    return fallbackUrl;
  }
  const isHttpsFallback = typeof fallbackUrl === 'string' && fallbackUrl.startsWith('https://');
  const protocol = cookie.secure || isHttpsFallback ? 'https://' : 'http://';
  const domain = String(cookie.domain).replace(/^\./, '');
  const path = cookie.path
    ? String(cookie.path).startsWith('/')
      ? String(cookie.path)
      : `/${cookie.path}`
    : '/';
  return `${protocol}${domain}${path}`;
}

/**
 * Prepares a clean details object for chrome.cookies.set().
 * Strictly omits null/undefined optional properties to satisfy Chrome MV3 validation.
 * @param {object} cookie
 * @param {string} fallbackUrl
 * @param {string} [tabStoreId]
 * @return {object}
 */
export function prepareCookieDetails(cookie, fallbackUrl, tabStoreId) {
  const url = fallbackUrl || getUrl(cookie, '');
  const details = {
    url,
    name: cookie.name ?? '',
    value: cookie.value ?? '',
  };

  if (!cookie.hostOnly && cookie.domain) {
    details.domain = cookie.domain;
  }

  if (cookie.path) {
    details.path = cookie.path;
  }

  if (typeof cookie.secure === 'boolean') {
    details.secure = cookie.secure;
  }

  if (typeof cookie.httpOnly === 'boolean') {
    details.httpOnly = cookie.httpOnly;
  }

  if (
    !cookie.session &&
    typeof cookie.expirationDate === 'number' &&
    !Number.isNaN(cookie.expirationDate) &&
    Number.isFinite(cookie.expirationDate)
  ) {
    details.expirationDate = cookie.expirationDate;
  }

  if (cookie.sameSite && VALID_SAME_SITE.has(cookie.sameSite)) {
    details.sameSite = cookie.sameSite;
    if (cookie.sameSite === 'no_restriction') {
      details.secure = true;
    }
  }

  const storeId = cookie.storeId || tabStoreId;
  if (storeId) {
    details.storeId = storeId;
  }

  if (cookie.partitionKey && typeof cookie.partitionKey === 'object') {
    details.partitionKey = cookie.partitionKey;
  }

  return details;
}

function pad2(num) {
  return String(num).padStart(2, '0');
}

/**
 * Formats a cookie expiration timestamp into a reliable, parseable string.
 * Uses local "YYYY-MM-DD HH:mm:ss" so V8 Date parsing round-trips cleanly.
 * @param {number|null|undefined} expirationDate Seconds since epoch
 * @param {boolean} [session=false]
 * @return {string}
 */
export function formatExpiration(expirationDate, session = false) {
  if (session || expirationDate === undefined || expirationDate === null) {
    return 'Session';
  }
  const num = Number(expirationDate);
  if (!Number.isFinite(num) || num <= 0) {
    return 'Session';
  }
  const d = new Date(num * 1000);
  if (Number.isNaN(d.getTime())) {
    return 'Session';
  }
  return (
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  );
}

/**
 * Formats expiration compactly for the cookie list badge.
 * @param {number|null|undefined} expirationDate
 * @param {boolean} [session=false]
 * @return {string}
 */
export function formatExpirationShort(expirationDate, session = false) {
  if (session || expirationDate === undefined || expirationDate === null) {
    return 'Session';
  }
  const num = Number(expirationDate);
  if (!Number.isFinite(num) || num <= 0) {
    return 'Session';
  }
  const d = new Date(num * 1000);
  if (Number.isNaN(d.getTime())) {
    return 'Session';
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Parses a user-entered expiration string into Unix seconds (or null for session).
 * Supports "YYYY-MM-DD HH:mm:ss", ISO strings, UTC strings, and numeric Unix timestamps.
 * @param {string|number|null|undefined} value
 * @return {number|null}
 */
export function parseExpirationInput(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const str = String(value).trim();
  if (!str || str.toLowerCase() === 'session') {
    return null;
  }
  if (/^\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  // Convert "YYYY-MM-DD HH:mm:ss" cleanly for local timezone parsing
  const localMatch = str.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (localMatch) {
    const [, y, m, d, hh, mm, ss = '0'] = localMatch;
    const date = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss)
    );
    return Number.isNaN(date.getTime()) ? null : date.getTime() / 1000;
  }
  const parsed = Date.parse(str);
  return Number.isNaN(parsed) ? null : parsed / 1000;
}

/**
 * Returns the extra info text and tooltip displayed beside a cookie name.
 * @param {object} cookie
 * @param {string} extraInfoType
 * @return {{ text: string, title: string }}
 */
export function getExtraInfo(cookie, extraInfoType) {
  if (!cookie) {
    return { text: '', title: '' };
  }
  switch (extraInfoType) {
    case 'value':
      return {
        text: cookie.value ?? '',
        title: cookie.value ? `Value: ${cookie.value}` : 'Empty value',
      };
    case 'domain':
      return {
        text: cookie.domain || '',
        title: `Domain: ${cookie.domain || ''}`,
      };
    case 'path':
      return {
        text: cookie.path || '/',
        title: `Path: ${cookie.path || '/'}`,
      };
    case 'expiration':
      return {
        text: formatExpirationShort(cookie.expirationDate, cookie.session),
        title: `Expiration: ${formatExpiration(cookie.expirationDate, cookie.session)}`,
      };
    case 'samesite': {
      const val = cookie.sameSite || 'unspecified';
      return { text: val, title: `SameSite: ${val}` };
    }
    case 'hostonly':
      return {
        text: cookie.hostOnly ? 'Host Only' : 'Subdomains',
        title: `Host Only: ${Boolean(cookie.hostOnly)}`,
      };
    case 'session':
      return {
        text: cookie.session ? 'Session' : 'Persistent',
        title: `Session: ${Boolean(cookie.session)}`,
      };
    case 'secure':
      return {
        text: cookie.secure ? 'Secure' : 'Not Secure',
        title: `Secure: ${Boolean(cookie.secure)}`,
      };
    case 'httponly':
      return {
        text: cookie.httpOnly ? 'HttpOnly' : 'Script Accessible',
        title: `HttpOnly: ${Boolean(cookie.httpOnly)}`,
      };
    case 'nothing':
    default:
      return { text: '', title: '' };
  }
}

/**
 * Case-insensitive alphabetical comparator for cookies.
 * @param {object} a
 * @param {object} b
 * @return {number}
 */
export function sortCookiesByName(a, b) {
  const aName = (a?.name || '').toLowerCase();
  const bName = (b?.name || '').toLowerCase();
  if (aName < bName) return -1;
  if (aName > bName) return 1;
  return (a?.domain || '').localeCompare(b?.domain || '');
}

/**
 * Extracts hostname from a URL string safely.
 * @param {string} url
 * @return {string}
 */
export function getDomainFromUrl(url) {
  if (!url) {
    return '';
  }
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}
