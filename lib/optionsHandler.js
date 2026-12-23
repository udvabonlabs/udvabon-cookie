import { EventEmitter } from './eventEmitter.js';

export const STORAGE_KEY = 'udvabon_cookie_options';

export const ExportFormats = Object.freeze({
  Ask: 'ask',
  JSON: 'json',
  HeaderString: 'headerstring',
  Netscape: 'netscape',
});

export const ExtraInfos = Object.freeze({
  Nothing: 'nothing',
  Value: 'value',
  Domain: 'domain',
  Path: 'path',
  Expiration: 'expiration',
  SameSite: 'samesite',
  HostOnly: 'hostonly',
  Session: 'session',
  Secure: 'secure',
  HttpOnly: 'httponly',
});

export const Themes = Object.freeze({
  Auto: 'auto',
  Dark: 'dark',
  Light: 'light',
});

export const DEFAULT_OPTIONS = Object.freeze({
  advancedCookies: false,
  devtoolsEnabled: true,
  animationsEnabled: true,
  exportFormat: ExportFormats.Ask,
  extraInfo: ExtraInfos.Nothing,
  theme: Themes.Dark,
  buttonBarTop: false,
});

let mediaListenerAttached = false;
let currentThemeSetting = Themes.Dark;

/**
 * Resolves a theme preference ('auto' | 'dark' | 'light') and applies it to <html>.
 * @param {string} theme
 * @return {'dark'|'light'}
 */
export function applyTheme(theme) {
  currentThemeSetting = theme || Themes.Dark;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved =
    currentThemeSetting === Themes.Auto
      ? prefersDark
        ? 'dark'
        : 'light'
      : currentThemeSetting === Themes.Light
      ? 'light'
      : 'dark';

  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = resolved;
  }

  if (
    !mediaListenerAttached &&
    typeof window !== 'undefined' &&
    window.matchMedia
  ) {
    mediaListenerAttached = true;
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => {
        if (currentThemeSetting === Themes.Auto) {
          applyTheme(Themes.Auto);
        }
      });
  }

  return resolved;
}

export class OptionsHandler extends EventEmitter {
  constructor() {
    super();
    this.options = { ...DEFAULT_OPTIONS };
    this._onStorageChanged = this._onStorageChanged.bind(this);
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(this._onStorageChanged);
    }
  }

  _onStorageChanged(changes, areaName) {
    if (areaName !== 'local' || !changes[STORAGE_KEY]) {
      return;
    }
    const oldOptions = { ...this.options };
    this.options = {
      ...DEFAULT_OPTIONS,
      ...(changes[STORAGE_KEY].newValue || {}),
    };
    this.emit('optionsChanged', oldOptions);
  }

  async loadOptions() {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      this.options = {
        ...DEFAULT_OPTIONS,
        ...(result?.[STORAGE_KEY] || {}),
      };
    } catch (err) {
      console.error('Failed to load options:', err);
      this.options = { ...DEFAULT_OPTIONS };
    }
    return this.options;
  }

  async _updateOption(key, value) {
    const oldOptions = { ...this.options };
    this.options = {
      ...this.options,
      [key]: value,
    };
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: this.options });
    } catch (err) {
      console.error('Failed to save options:', err);
    }
    this.emit('optionsChanged', oldOptions);
  }

  getCookieAdvanced() {
    return Boolean(this.options.advancedCookies);
  }
  setCookieAdvanced(val) {
    return this._updateOption('advancedCookies', Boolean(val));
  }

  getDevtoolsEnabled() {
    return Boolean(this.options.devtoolsEnabled);
  }
  setDevtoolsEnabled(val) {
    return this._updateOption('devtoolsEnabled', Boolean(val));
  }

  getAnimationsEnabled() {
    return Boolean(this.options.animationsEnabled);
  }
  setAnimationsEnabled(val) {
    return this._updateOption('animationsEnabled', Boolean(val));
  }

  getExportFormat() {
    return this.options.exportFormat || ExportFormats.Ask;
  }
  setExportFormat(val) {
    return this._updateOption('exportFormat', val);
  }

  getExtraInfo() {
    return this.options.extraInfo || ExtraInfos.Nothing;
  }
  setExtraInfo(val) {
    return this._updateOption('extraInfo', val);
  }

  getTheme() {
    return this.options.theme || Themes.Dark;
  }
  setTheme(val) {
    return this._updateOption('theme', val);
  }

  getButtonBarTop() {
    return Boolean(this.options.buttonBarTop);
  }
  setButtonBarTop(val) {
    return this._updateOption('buttonBarTop', Boolean(val));
  }
}
