/**
 * Optional host permissions handler for per-site and all-sites access.
 */

const IMPOSSIBLE_PREFIXES = [
  'about:',
  'moz-extension:',
  'chrome:',
  'chrome-extension:',
  'edge:',
  'safari-web-extension:',
  'devtools:',
];

const COMMON_SLDS = new Set([
  'com', 'edu', 'gov', 'net', 'mil', 'org', 'nom', 'co', 'name', 'info', 'biz', 'ac',
]);

function isIpAddress(hostname) {
  // IPv4 or bracketed/plain IPv6
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    return true;
  }
  if (hostname.includes(':')) {
    return true;
  }
  return false;
}

export class PermissionHandler {
  canHavePermissions(url) {
    if (!url || typeof url !== 'string') {
      return false;
    }
    for (const prefix of IMPOSSIBLE_PREFIXES) {
      if (url.startsWith(prefix)) {
        return false;
      }
    }
    return true;
  }

  getRootDomainName(hostname) {
    if (!hostname) {
      return '';
    }
    if (hostname === 'localhost' || isIpAddress(hostname) || !hostname.includes('.')) {
      return hostname;
    }
    const parts = hostname.split('.').reverse();
    if (parts.length >= 3 && COMMON_SLDS.has(parts[1].toLowerCase())) {
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
    return `${parts[1]}.${parts[0]}`;
  }

  getPermissionOrigins(url) {
    if (url === '<all_urls>') {
      return ['<all_urls>'];
    }
    try {
      const { hostname } = new URL(url);
      if (!hostname) {
        return [url];
      }
      if (hostname === 'localhost' || isIpAddress(hostname) || !hostname.includes('.')) {
        return [`*://${hostname}/*`];
      }
      const rootDomain = this.getRootDomainName(hostname);
      const origins = new Set([`*://${hostname}/*`, `*://*.${rootDomain}/*`]);
      return [...origins];
    } catch {
      return [url];
    }
  }

  async checkPermissions(url) {
    const origins = this.getPermissionOrigins(url);
    if (typeof chrome !== 'undefined' && chrome.permissions?.contains) {
      return await chrome.permissions.contains({ origins });
    }
    // DevTools pages do not have direct access to chrome.permissions; proxy through background.
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      return await chrome.runtime.sendMessage({
        type: 'permissionsCheck',
        params: url,
      });
    }
    return true;
  }

  async requestPermission(url) {
    const origins = this.getPermissionOrigins(url);
    if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
      return await chrome.permissions.request({ origins });
    }
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      return await chrome.runtime.sendMessage({
        type: 'permissionsRequest',
        params: url,
      });
    }
    return false;
  }
}
