import { getDomainFromUrl, prepareCookieDetails } from './cookieUtils.js';
import { EventEmitter } from './eventEmitter.js';

/**
 * Cookie API handler for Popup and Side Panel contexts.
 * Tracks active tab changes so Side Panel stays live when switching tabs.
 */
export class CookieHandlerPopup extends EventEmitter {
  constructor() {
    super();
    this.currentTab = null;
    this.isReady = false;

    this._onCookiesChanged = this._onCookiesChanged.bind(this);
    this._onTabsUpdated = this._onTabsUpdated.bind(this);
    this._onTabActivated = this._onTabActivated.bind(this);

    chrome.cookies.onChanged.addListener(this._onCookiesChanged);
    chrome.tabs.onUpdated.addListener(this._onTabsUpdated);
    chrome.tabs.onActivated.addListener(this._onTabActivated);

    this._init();
  }

  async _init() {
    await this.updateCurrentTab(false);
    this.isReady = true;
    this.emit('ready');
  }

  async updateCurrentTab(emitIfChanged = true) {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs && tabs[0] ? tabs[0] : null;
      const changed =
        !this.currentTab ||
        !activeTab ||
        this.currentTab.id !== activeTab.id ||
        this.currentTab.url !== activeTab.url;
      this.currentTab = activeTab;
      if (emitIfChanged && changed && this.isReady) {
        this.emit('cookiesChanged', null);
      }
    } catch (err) {
      console.error('Failed to query active tab:', err);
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

  _onTabsUpdated(tabId, changeInfo, tab) {
    if (this.currentTab && tabId === this.currentTab.id) {
      if (changeInfo.url || changeInfo.status === 'complete') {
        this.currentTab = tab || this.currentTab;
        this.emit('cookiesChanged', null);
      }
    }
  }

  _onTabActivated(activeInfo) {
    if (!this.currentTab || activeInfo.windowId === this.currentTab.windowId) {
      this.updateCurrentTab(true);
    }
  }

  async _getAllWithPartitions(filter = {}) {
    try {
      return await chrome.cookies.getAll({
        ...filter,
        partitionKey: {},
      });
    } catch {
      return await chrome.cookies.getAll(filter);
    }
  }

  async getAllCookies() {
    if (!this.currentTab?.url) {
      return [];
    }
    const filter = { url: this.currentTab.url };
    if (this.currentTab.cookieStoreId) {
      filter.storeId = this.currentTab.cookieStoreId;
    }
    return this._getAllWithPartitions(filter);
  }

  async getAllCookiesInBrowser() {
    return this._getAllWithPartitions({});
  }

  async saveCookie(cookie, url) {
    const details = prepareCookieDetails(
      cookie,
      url || this.currentTab?.url || '',
      this.currentTab?.cookieStoreId
    );
    return chrome.cookies.set(details);
  }

  async removeCookie(name, url, partitionKey = null, storeId = undefined) {
    const removeParams = {
      name,
      url: url || this.currentTab?.url || '',
    };
    const resolvedStoreId = storeId || this.currentTab?.cookieStoreId;
    if (resolvedStoreId) {
      removeParams.storeId = resolvedStoreId;
    }
    if (partitionKey) {
      removeParams.partitionKey = partitionKey;
    }
    return chrome.cookies.remove(removeParams);
  }

  destroy() {
    chrome.cookies.onChanged.removeListener(this._onCookiesChanged);
    chrome.tabs.onUpdated.removeListener(this._onTabsUpdated);
    chrome.tabs.onActivated.removeListener(this._onTabActivated);
  }
}
