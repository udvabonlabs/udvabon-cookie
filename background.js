import { prepareCookieDetails } from './lib/cookieUtils.js';
import { PermissionHandler } from './lib/permissionHandler.js';

const connections = {};
const permissionHandler = new PermissionHandler();

// Register listeners synchronously at startup for MV3 service worker lifecycle.
chrome.runtime.onConnect.addListener(onConnect);
chrome.runtime.onMessage.addListener(handleMessage);
chrome.tabs.onUpdated.addListener(onTabsChanged);
chrome.cookies.onChanged.addListener(onCookiesChanged);

if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: false })
    .catch((err) => {
      console.warn('sidePanel.setPanelBehavior failed:', err);
    });
}

async function getAllCookiesWithFallback(filter = {}) {
  try {
    return await chrome.cookies.getAll({
      ...filter,
      partitionKey: {},
    });
  } catch {
    return await chrome.cookies.getAll(filter);
  }
}

function handleMessage(request, _sender, sendResponse) {
  if (!request || typeof request !== 'object') {
    return false;
  }

  const respondError = (label, error) => {
    console.error(label, error);
    sendResponse({
      success: false,
      error: error?.message || String(error),
    });
  };

  switch (request.type) {
    case 'getTabs': {
      chrome.tabs
        .query({})
        .then(sendResponse)
        .catch((err) => respondError('Failed to get tabs', err));
      return true;
    }

    case 'getCurrentTab': {
      chrome.tabs
        .query({ active: true, currentWindow: true })
        .then(sendResponse)
        .catch((err) => respondError('Failed to get current tab', err));
      return true;
    }

    case 'getAllCookies': {
      const params = request.params || {};
      const filter = {};
      if (params.url) {
        filter.url = params.url;
      }
      if (params.storeId) {
        filter.storeId = params.storeId;
      }
      getAllCookiesWithFallback(filter)
        .then(sendResponse)
        .catch((err) => respondError('Failed to get cookies', err));
      return true;
    }

    case 'saveCookie': {
      const params = request.params || {};
      try {
        const details = prepareCookieDetails(
          params.cookie || {},
          params.url || '',
          params.storeId
        );
        chrome.cookies
          .set(details)
          .then(sendResponse)
          .catch((err) => respondError('Failed to save cookie', err));
      } catch (err) {
        respondError('Failed to prepare cookie', err);
      }
      return true;
    }

    case 'removeCookie': {
      const params = request.params || {};
      const removeParams = {
        name: params.name,
        url: params.url,
      };
      if (params.storeId) {
        removeParams.storeId = params.storeId;
      }
      if (params.partitionKey) {
        removeParams.partitionKey = params.partitionKey;
      }
      chrome.cookies
        .remove(removeParams)
        .then(sendResponse)
        .catch((err) => respondError('Failed to remove cookie', err));
      return true;
    }

    case 'permissionsCheck': {
      permissionHandler
        .checkPermissions(request.params)
        .then(sendResponse)
        .catch((err) => respondError('Failed to check permissions', err));
      return true;
    }

    case 'permissionsRequest': {
      permissionHandler
        .requestPermission(request.params)
        .then(sendResponse)
        .catch((err) => respondError('Failed to request permissions', err));
      return true;
    }

    case 'optionsChanged': {
      sendMessageToAll('optionsChanged', {
        from: request.params?.from,
      });
      sendResponse({ ok: true });
      return false;
    }

    default:
      return false;
  }
}

function onConnect(port) {
  const onPortMessage = (request, connectedPort) => {
    if (!request || typeof request !== 'object') {
      return;
    }
    if (request.type === 'init_cookieHandler' && request.tabId !== undefined) {
      connections[String(request.tabId)] = connectedPort;
    } else if (request.type === 'init_optionsHandler') {
      const key = connectedPort.name || `options_${Date.now()}`;
      connections[key] = connectedPort;
    }
  };

  port.onMessage.addListener(onPortMessage);
  port.onDisconnect.addListener((disconnectedPort) => {
    port.onMessage.removeListener(onPortMessage);
    for (const key of Object.keys(connections)) {
      if (connections[key] === disconnectedPort) {
        delete connections[key];
        break;
      }
    }
  });
}

function sendMessageToTab(tabId, type, data) {
  const port = connections[String(tabId)];
  if (!port) {
    return;
  }
  try {
    port.postMessage({ type, data });
  } catch (err) {
    console.warn(`Failed sending ${type} to tab ${tabId}:`, err);
    delete connections[String(tabId)];
  }
}

function sendMessageToAll(type, data) {
  for (const key of Object.keys(connections)) {
    sendMessageToTab(key, type, data);
  }
}

function onCookiesChanged(changeInfo) {
  sendMessageToAll('cookiesChanged', changeInfo);
}

function onTabsChanged(tabId, changeInfo, _tab) {
  sendMessageToTab(tabId, 'tabsChanged', changeInfo);
}
