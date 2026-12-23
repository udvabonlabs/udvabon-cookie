import { Clipboard } from '../../lib/clipboard.js';
import { CookieHandlerPopup } from '../../lib/cookieHandlerPopup.js';
import { getUrl } from '../../lib/cookieUtils.js';
import { JsonFormat, NetscapeFormat } from '../../lib/formats.js';
import { applyTheme, OptionsHandler } from '../../lib/optionsHandler.js';
import { PermissionHandler } from '../../lib/permissionHandler.js';

document.addEventListener('DOMContentLoaded', async () => {
  const optionsHandler = new OptionsHandler();
  const permissionHandler = new PermissionHandler();
  const cookieHandler = new CookieHandlerPopup();

  const themeSelect = document.getElementById('opt-theme');
  const advancedInput = document.getElementById('opt-advanced');
  const animationsInput = document.getElementById('opt-animations');
  const buttonBarTopInput = document.getElementById('opt-button-bar-top');
  const devtoolsInput = document.getElementById('opt-devtools');
  const exportFormatSelect = document.getElementById('opt-export-format');
  const extraInfoSelect = document.getElementById('opt-extra-info');
  const versionBadge = document.getElementById('options-version');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;

  function showToast(message, isError = false) {
    toastEl.textContent = message;
    toastEl.classList.toggle('toast-error', isError);
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('visible');
    }, 2600);
  }

  function syncUi() {
    applyTheme(optionsHandler.getTheme());
    document.body.classList.toggle('notransition', !optionsHandler.getAnimationsEnabled());
    themeSelect.value = optionsHandler.getTheme();
    advancedInput.checked = optionsHandler.getCookieAdvanced();
    animationsInput.checked = optionsHandler.getAnimationsEnabled();
    buttonBarTopInput.checked = optionsHandler.getButtonBarTop();
    devtoolsInput.checked = optionsHandler.getDevtoolsEnabled();
    exportFormatSelect.value = optionsHandler.getExportFormat();
    extraInfoSelect.value = optionsHandler.getExtraInfo();
  }

  await optionsHandler.loadOptions();
  syncUi();
  optionsHandler.on('optionsChanged', syncUi);

  try {
    const manifest = chrome.runtime.getManifest();
    versionBadge.textContent = `v${manifest.version}`;
  } catch {
    // ignore
  }

  themeSelect.addEventListener('change', async () => {
    await optionsHandler.setTheme(themeSelect.value);
    showToast('Theme updated');
  });

  advancedInput.addEventListener('change', async () => {
    await optionsHandler.setCookieAdvanced(advancedInput.checked);
    showToast('Default advanced view updated');
  });

  animationsInput.addEventListener('change', async () => {
    await optionsHandler.setAnimationsEnabled(animationsInput.checked);
    showToast('Animation setting updated');
  });

  buttonBarTopInput.addEventListener('change', async () => {
    await optionsHandler.setButtonBarTop(buttonBarTopInput.checked);
    showToast('Action bar position updated');
  });

  devtoolsInput.addEventListener('change', async () => {
    await optionsHandler.setDevtoolsEnabled(devtoolsInput.checked);
    showToast('DevTools panel setting saved');
  });

  exportFormatSelect.addEventListener('change', async () => {
    await optionsHandler.setExportFormat(exportFormatSelect.value);
    showToast('Default export format saved');
  });

  extraInfoSelect.addEventListener('change', async () => {
    await optionsHandler.setExtraInfo(extraInfoSelect.value);
    showToast('Extra info display updated');
  });

  async function ensureAllPermissions() {
    const has = await permissionHandler.checkPermissions('<all_urls>');
    if (has) {
      return true;
    }
    return await permissionHandler.requestPermission('<all_urls>');
  }

  document.getElementById('btn-export-all-json').addEventListener('click', async () => {
    try {
      const allowed = await ensureAllPermissions();
      if (!allowed) {
        showToast('Permission required to export all cookies', true);
        return;
      }
      const cookies = await cookieHandler.getAllCookiesInBrowser();
      await Clipboard.copy(JsonFormat.format(cookies));
      showToast(`Exported ${cookies.length} cookies as JSON`);
    } catch (err) {
      showToast(err.message || 'Export failed', true);
    }
  });

  document.getElementById('btn-export-all-netscape').addEventListener('click', async () => {
    try {
      const allowed = await ensureAllPermissions();
      if (!allowed) {
        showToast('Permission required to export all cookies', true);
        return;
      }
      const cookies = await cookieHandler.getAllCookiesInBrowser();
      await Clipboard.copy(NetscapeFormat.format(cookies));
      showToast(`Exported ${cookies.length} cookies as Netscape`);
    } catch (err) {
      showToast(err.message || 'Export failed', true);
    }
  });

  document.getElementById('btn-delete-all-browser').addEventListener('click', async () => {
    const confirmed = confirm(
      'Are you sure you want to permanently delete ALL cookies across EVERY website in this browser?'
    );
    if (!confirmed) {
      return;
    }
    try {
      const allowed = await ensureAllPermissions();
      if (!allowed) {
        showToast('Permission required to delete all cookies', true);
        return;
      }
      const cookies = await cookieHandler.getAllCookiesInBrowser();
      let deleted = 0;
      for (const cookie of cookies) {
        try {
          await cookieHandler.removeCookie(
            cookie.name,
            getUrl(cookie, ''),
            cookie.partitionKey,
            cookie.storeId
          );
          deleted++;
        } catch (err) {
          console.error('Failed deleting cookie:', cookie.name, err);
        }
      }
      showToast(`Deleted ${deleted} cookies from browser`);
    } catch (err) {
      showToast(err.message || 'Delete failed', true);
    }
  });
});
