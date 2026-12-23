import { getDomainFromUrl } from './cookieUtils.js';
import { EventEmitter } from './eventEmitter.js';

/**
 * Cookie API handler for DevTools panel context.
 * Proxies cookie, tab, and permission operations through background.js.
 */
export class CookieHandlerDevtools extends EventEmitter {
  constructor() {
    super();
    this.currentTabId = chrome.devtools.inspectedWindow.tabId;
    this.currentTab = null;
    this.isReady = false;
    this.port = null;

    this._init();
  }

  async _init() {
    this._connectPort();
    await this.updateCurrentTab(false);
    this.isReady = true;
    this.emit('ready');
  }

  _connectPort() {
    try {
      this.port = chrome.runtime.connect({ name: 'udvabon-devtools' });
      this.port.postMessage({
        type: 'init_cookieHandler',
        tabId: this.currentTabId,
      });
      this.port.onMessage.addListener((msg) => {
        if (!msg) return;
        if (msg.type === 'cookiesChanged') {
          this._onCookiesChanged(msg.data);
        } else if (msg.type === 'tabsChanged') {
          this._onTabsChanged(msg.data);
        }
      });
      this.port.onDisconnect.addListener(() => {
        this.port = null;
      });
    } catch (err) {
      console.error('Failed to connect DevTools port:', err);
    }
  }

  _onCookiesChanged(changeInfo) {
    if (!this.currentTab?.url || !changeInfo?.cookie) {
      return;
    }
    const tabHost = getDomainFromUrl(this.currentTab.url).toLowerCase();
    const cookieDomain = String(changeInfo.cookie.domain || '')
      .replace(/^\./, '')
      .toLowerCase();
    if (
      tabHost === cookieDomain ||
      tabHost.endsWith(`.${cookieDomain}`) ||
      cookieDomain.endsWith(`.${tabHost}`)
    ) {
      this.emit('cookiesChanged', changeInfo);
    }
  }

  _onTabsChanged(changeInfo) {
    if (changeInfo?.url || changeInfo?.status === 'complete') {
      this.updateCurrentTab(true);
    }
  }

  async updateCurrentTab(emitIfChanged = true) {
    try {
      const tabs = await this._sendMessage('getTabs', null);
      let tab = null;
      if (Array.isArray(tabs)) {
        tab = tabs.find((t) => t.id === this.currentTabId) || null;
      }
      if (!tab) {
        const current = await this._sendMessage('getCurrentTab', null);
        if (Array.isArray(current) && current[0]) {
          tab = current[0];
        }
      }
      if (!tab) {
        return;
      }
      const changed =
        !this.currentTab ||
        this.currentTab.id !== tab.id ||
        this.currentTab.url !== tab.url;
      this.currentTab = tab;
      if (emitIfChanged && changed && this.isReady) {
        this.emit('cookiesChanged', null);
      }
    } catch (err) {
      console.error('DevTools failed to update current tab:', err);
    }
  }

  async getAllCookies() {
    if (!this.currentTab?.url) {
      return [];
    }
    const res = await this._sendMessage('getAllCookies', {
      url: this.currentTab.url,
      storeId: this.currentTab.cookieStoreId,
    });
    if (res && res.success === false) {
      throw new Error(res.error || 'Failed to read cookies');
    }
    return Array.isArray(res) ? res : [];
  }

  async getAllCookiesInBrowser() {
    const res = await this._sendMessage('getAllCookies', {});
    if (res && res.success === false) {
      throw new Error(res.error || 'Failed to read browser cookies');
    }
    return Array.isArray(res) ? res : [];
  }

  async saveCookie(cookie, url) {
    const res = await this._sendMessage('saveCookie', {
      cookie,
      url: url || this.currentTab?.url || '',
      storeId: this.currentTab?.cookieStoreId,
    });
    if (res && res.success === false) {
      throw new Error(res.error || 'Failed to save cookie');
    }
    return res;
  }

  async removeCookie(name, url, partitionKey = null, storeId = undefined) {
    const res = await this._sendMessage('removeCookie', {
      name,
      url: url || this.currentTab?.url || '',
      partitionKey,
      storeId: storeId || this.currentTab?.cookieStoreId,
    });
    if (res && res.success === false) {
      throw new Error(res.error || 'Failed to remove cookie');
    }
    return res;
  }

  _sendMessage(type, params) {
    return chrome.runtime.sendMessage({ type, params });
  }
}
