import { Clipboard } from '../../lib/clipboard.js';
import { CookieHandlerDevtools } from '../../lib/cookieHandlerDevtools.js';
import { CookieHandlerPopup } from '../../lib/cookieHandlerPopup.js';
import {
  formatExpiration,
  getDomainFromUrl,
  getExtraInfo,
  getUrl,
  guid,
  hashCode,
  parseExpirationInput,
  sortCookiesByName,
} from '../../lib/cookieUtils.js';
import {
  HeaderstringFormat,
  JsonFormat,
  NetscapeFormat,
  parseCookiesAuto,
} from '../../lib/formats.js';
import {
  applyTheme,
  ExportFormats,
  OptionsHandler,
  Themes,
} from '../../lib/optionsHandler.js';
import { PermissionHandler } from '../../lib/permissionHandler.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createIcon(paths, className = 'icon icon-sm') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', className);
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

const ICONS = {
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z', 'm21 21-4.35-4.35'],
  close: ['M18 6 6 18M6 6l12 12'],
  chevronDown: ['m6 9 6 6 6-6'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'm7 6 1 14h8l1-14'],
  copy: ['M9 9h10v10H9z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
  save: ['M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z', 'M17 21v-8H7v8', 'M7 3v5h8'],
  check: ['M20 6 9 17l-5-5'],
  lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v10H5z'],
  sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6'],
  paste: ['M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2', 'M9 3h6v4H9z'],
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

document.addEventListener('DOMContentLoaded', async () => {
  const mode = document.body.dataset.mode || 'popup';
  const isDevtools = mode === 'devtools';

  const optionsHandler = new OptionsHandler();
  const permissionHandler = new PermissionHandler();
  const cookieHandler = isDevtools
    ? new CookieHandlerDevtools()
    : new CookieHandlerPopup();

  // DOM References
  const appMain = document.getElementById('app-main');
  const appHeader = document.getElementById('app-header');
  const actionDock = document.getElementById('action-dock');
  const headerTitle = document.getElementById('header-title');
  const versionBadge = document.getElementById('version-badge');
  const domainSubtitle = document.getElementById('domain-subtitle');
  const cookieCountBadge = document.getElementById('cookie-count');
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  const themeIconSun = document.getElementById('theme-icon-sun');
  const themeIconMoon = document.getElementById('theme-icon-moon');
  const mainMenuBtn = document.getElementById('main-menu-btn');
  const mainMenuDropdown = document.getElementById('main-menu-dropdown');
  const advancedToggleAll = document.getElementById('advanced-toggle-all');
  const menuOpenSidepanel = document.getElementById('menu-open-sidepanel');
  const menuAllOptions = document.getElementById('menu-all-options');
  const dockDefault = document.getElementById('dock-default');
  const dockAdd = document.getElementById('dock-add');
  const dockImport = document.getElementById('dock-import');
  const exportPopover = document.getElementById('export-popover');
  const toastEl = document.getElementById('toast');
  const toastTextEl = document.getElementById('toast-text');
  const toastCloseBtn = document.getElementById('toast-close');

  // State
  let currentView = 'list'; // 'list' | 'add' | 'import' | 'permission' | 'impossible'
  let loadedCookies = new Map(); // id -> { id, cookie, cardEl, formRefs }
  let searchQuery = '';
  let toastTimer = null;
  let listUlEl = null;
  let searchMatchEl = null;
  let searchClearEl = null;
  let noResultsEl = null;

  // --- Notifications ---
  function notify(message, type = 'info') {
    toastTextEl.textContent = message;
    toastEl.className = 'toast visible';
    if (type === 'success') toastEl.classList.add('toast-success');
    if (type === 'error') toastEl.classList.add('toast-error');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('visible');
    }, 2800);
  }

  toastCloseBtn.addEventListener('click', () => {
    toastEl.classList.remove('visible');
  });

  // --- Theme / Layout Sync ---
  function syncThemeIcons(resolved) {
    if (resolved === 'dark') {
      themeIconSun.classList.remove('hidden');
      themeIconMoon.classList.add('hidden');
      themeToggleBtn.title = 'Switch to Light theme';
    } else {
      themeIconSun.classList.add('hidden');
      themeIconMoon.classList.remove('hidden');
      themeToggleBtn.title = 'Switch to Dark theme';
    }
  }

  function applyLayoutOptions() {
    const resolved = applyTheme(optionsHandler.getTheme());
    syncThemeIcons(resolved);
    document.body.classList.toggle('notransition', !optionsHandler.getAnimationsEnabled());
    advancedToggleAll.checked = optionsHandler.getCookieAdvanced();

    const barOnTop = optionsHandler.getButtonBarTop();
    document.body.classList.toggle('button-bar-top', barOnTop);
    if (barOnTop) {
      appHeader.after(actionDock);
    } else {
      appMain.after(actionDock);
    }
  }

  function setDock(modeName) {
    dockDefault.classList.toggle('active', modeName === 'default');
    dockAdd.classList.toggle('active', modeName === 'add');
    dockImport.classList.toggle('active', modeName === 'import');
    actionDock.classList.toggle('hidden', modeName === 'none');
  }

  function updateCountBadge() {
    const count = loadedCookies.size;
    if (currentView !== 'list') {
      cookieCountBadge.classList.add('hidden');
      return;
    }
    cookieCountBadge.textContent = `${count} ${count === 1 ? 'cookie' : 'cookies'}`;
    cookieCountBadge.classList.remove('hidden');
  }

  function getCurrentTabUrl() {
    return cookieHandler.currentTab?.url || '';
  }

  function hideExportPopover() {
    exportPopover.classList.add('hidden');
  }

  function toggleExportPopover() {
    exportPopover.classList.toggle('hidden');
  }

  function closeMainMenu() {
    mainMenuDropdown.classList.remove('open');
    mainMenuBtn.setAttribute('aria-expanded', 'false');
  }

  // --- Cookie Card Builder (XSS-safe: textContent / .value only) ---
  function buildFlagToggle(labelText, name, idPrefix, checked) {
    const pill = el('label', 'flag-pill');
    const span = el('span', '', labelText);
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = name;
    input.id = `${name}-${idPrefix}`;
    input.checked = Boolean(checked);
    pill.append(span, input);
    return { pill, input };
  }

  function buildCookieCard(id, cookie) {
    const domId = guid();
    const card = el('li', 'cookie-card');
    card.dataset.id = id;
    card.dataset.name = cookie.name || '';

    // Header
    const header = el('div', 'cookie-card-header');
    header.setAttribute('role', 'button');
    header.tabIndex = 0;
    header.setAttribute('aria-expanded', 'false');

    const nameBlock = el('div', 'cookie-name-block');
    const nameRow = el('div', 'cookie-name-row');
    const nameSpan = el('span', 'cookie-name', cookie.name || '(empty name)');
    nameRow.appendChild(nameSpan);

    const flagsWrap = el('span', 'flag-dots');
    const secureTag = el('span', 'mini-tag secure', 'S');
    secureTag.title = 'Secure';
    const httpTag = el('span', 'mini-tag httponly', 'H');
    httpTag.title = 'HttpOnly';
    secureTag.classList.toggle('hidden', !cookie.secure);
    httpTag.classList.toggle('hidden', !cookie.httpOnly);
    flagsWrap.append(secureTag, httpTag);
    nameRow.appendChild(flagsWrap);

    const extraSpan = el('span', 'cookie-extra-info');
    const extraInfo = getExtraInfo(cookie, optionsHandler.getExtraInfo());
    extraSpan.textContent = extraInfo.text;
    extraSpan.title = extraInfo.title;
    extraSpan.classList.toggle('hidden', !extraInfo.text);

    nameBlock.append(nameRow, extraSpan);

    const rowActions = el('div', 'header-row-actions');
    const quickDel = el('button', 'quick-del-btn');
    quickDel.type = 'button';
    quickDel.title = 'Delete cookie';
    quickDel.setAttribute('aria-label', `Delete ${cookie.name}`);
    quickDel.appendChild(createIcon(ICONS.trash, 'icon icon-sm'));

    const chevron = createIcon(ICONS.chevronDown, 'chevron');
    rowActions.append(quickDel, chevron);

    header.append(nameBlock, rowActions);

    // Body
    const bodyWrap = el('div', 'cookie-body-wrap');
    const bodyInner = el('div', 'cookie-body-inner');
    const form = el('form', 'cookie-form');
    form.dataset.id = id;

    // Name field
    const nameField = el('div', 'field');
    const nameLabel = el('label', '', 'Name');
    nameLabel.setAttribute('for', `name-${domId}`);
    const nameInput = el('input', 'input mono');
    nameInput.type = 'text';
    nameInput.name = 'name';
    nameInput.id = `name-${domId}`;
    nameInput.value = cookie.name ?? '';
    nameField.append(nameLabel, nameInput);

    // Value field
    const valueField = el('div', 'field');
    const valueLabelRow = el('div', 'field-label-row');
    const valueLabel = el('label', '', 'Value');
    valueLabel.setAttribute('for', `value-${domId}`);
    const copyValBtn = el('button', 'input-copy-btn');
    copyValBtn.type = 'button';
    copyValBtn.title = 'Copy value';
    copyValBtn.append(createIcon(ICONS.copy, 'icon icon-sm'), el('span', '', 'Copy'));
    valueLabelRow.append(valueLabel, copyValBtn);

    const valueInput = el('textarea', 'textarea mono');
    valueInput.name = 'value';
    valueInput.id = `value-${domId}`;
    valueInput.value = cookie.value ?? '';
    valueInput.rows = 2;
    valueField.append(valueLabelRow, valueInput);

    // Advanced toggle link
    const advOpenDefault = optionsHandler.getCookieAdvanced();
    const advToggleBtn = el('button', 'advanced-toggle-link');
    advToggleBtn.type = 'button';
    const advToggleText = el('span', '', advOpenDefault ? 'Hide Advanced' : 'Show Advanced');
    advToggleBtn.append(createIcon(ICONS.sliders, 'icon icon-sm'), advToggleText);

    // Advanced section
    const advSection = el('div', 'advanced-section');
    advSection.classList.toggle('hidden', !advOpenDefault);

    const domPathGrid = el('div', 'field-grid');

    const domainField = el('div', 'field');
    const domainLabel = el('label', '', 'Domain');
    domainLabel.setAttribute('for', `domain-${domId}`);
    const domainInput = el('input', 'input mono');
    domainInput.type = 'text';
    domainInput.name = 'domain';
    domainInput.id = `domain-${domId}`;
    domainInput.value = cookie.domain ?? '';
    domainField.append(domainLabel, domainInput);

    const pathField = el('div', 'field');
    const pathLabel = el('label', '', 'Path');
    pathLabel.setAttribute('for', `path-${domId}`);
    const pathInput = el('input', 'input mono');
    pathInput.type = 'text';
    pathInput.name = 'path';
    pathInput.id = `path-${domId}`;
    pathInput.value = cookie.path ?? '/';
    pathField.append(pathLabel, pathInput);

    domPathGrid.append(domainField, pathField);

    const expSameGrid = el('div', 'field-grid');

    const expField = el('div', 'field');
    const expLabel = el('label', '', 'Expiration');
    expLabel.setAttribute('for', `expiration-${domId}`);
    const expInput = el('input', 'input mono');
    expInput.type = 'text';
    expInput.name = 'expiration';
    expInput.id = `expiration-${domId}`;
    expInput.placeholder = 'YYYY-MM-DD HH:mm:ss';
    expInput.value = formatExpiration(cookie.expirationDate, cookie.session);
    expInput.disabled = Boolean(cookie.session);
    expField.append(expLabel, expInput);

    const sameSiteField = el('div', 'field');
    const sameSiteLabel = el('label', '', 'SameSite');
    sameSiteLabel.setAttribute('for', `sameSite-${domId}`);
    const sameSiteSelect = el('select', 'select');
    sameSiteSelect.name = 'sameSite';
    sameSiteSelect.id = `sameSite-${domId}`;
    for (const [val, label] of [
      ['unspecified', 'No Restriction / Default'],
      ['no_restriction', 'None (no_restriction)'],
      ['lax', 'Lax'],
      ['strict', 'Strict'],
    ]) {
      const opt = el('option', '', label);
      opt.value = val;
      sameSiteSelect.appendChild(opt);
    }
    sameSiteSelect.value = cookie.sameSite || 'unspecified';
    sameSiteField.append(sameSiteLabel, sameSiteSelect);

    expSameGrid.append(expField, sameSiteField);

    const flagsGrid = el('div', 'flags-grid');
    const hostOnlyToggle = buildFlagToggle('Host Only', 'hostOnly', domId, cookie.hostOnly);
    const sessionToggle = buildFlagToggle('Session', 'session', domId, cookie.session);
    const secureToggle = buildFlagToggle('Secure', 'secure', domId, cookie.secure);
    const httpOnlyToggle = buildFlagToggle('HttpOnly', 'httpOnly', domId, cookie.httpOnly);

    domainInput.disabled = Boolean(cookie.hostOnly);

    flagsGrid.append(
      hostOnlyToggle.pill,
      sessionToggle.pill,
      secureToggle.pill,
      httpOnlyToggle.pill
    );

    advSection.append(domPathGrid, expSameGrid, flagsGrid);

    // Card footer buttons
    const formActions = el('div', 'form-actions');
    const saveBtn = el('button', 'btn btn-success btn-grow');
    saveBtn.type = 'submit';
    saveBtn.append(createIcon(ICONS.save, 'icon icon-sm'), el('span', '', 'Save Changes'));

    const delBtn = el('button', 'btn btn-danger-soft');
    delBtn.type = 'button';
    delBtn.append(createIcon(ICONS.trash, 'icon icon-sm'), el('span', '', 'Delete'));

    formActions.append(saveBtn, delBtn);

    form.append(nameField, valueField, advToggleBtn, advSection, formActions);
    bodyInner.appendChild(form);
    bodyWrap.appendChild(bodyInner);
    card.append(header, bodyWrap);

    // Events
    const toggleExpand = () => {
      const expanded = card.classList.toggle('expanded');
      header.setAttribute('aria-expanded', String(expanded));
    };

    header.addEventListener('click', (e) => {
      if (e.target.closest('.quick-del-btn')) return;
      toggleExpand();
    });

    header.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleExpand();
      }
    });

    advToggleBtn.addEventListener('click', () => {
      const isHidden = advSection.classList.toggle('hidden');
      advToggleText.textContent = isHidden ? 'Show Advanced' : 'Hide Advanced';
    });

    hostOnlyToggle.input.addEventListener('change', () => {
      domainInput.disabled = hostOnlyToggle.input.checked;
    });

    sessionToggle.input.addEventListener('change', () => {
      expInput.disabled = sessionToggle.input.checked;
      if (sessionToggle.input.checked) {
        expInput.value = 'Session';
      } else if (!expInput.value || expInput.value === 'Session') {
        const nextYear = Math.floor(Date.now() / 1000) + 365 * 86400;
        expInput.value = formatExpiration(nextYear, false);
      }
    });

    sameSiteSelect.addEventListener('change', () => {
      if (sameSiteSelect.value === 'no_restriction') {
        secureToggle.input.checked = true;
      }
    });

    copyValBtn.addEventListener('click', async () => {
      await Clipboard.copy(valueInput.value);
      notify(`Copied value of "${nameInput.value}"`, 'success');
    });

    const handleDelete = async () => {
      const entry = loadedCookies.get(id);
      const target = entry ? entry.cookie : cookie;
      try {
        await cookieHandler.removeCookie(
          target.name,
          getUrl(target, getCurrentTabUrl()),
          target.partitionKey,
          target.storeId
        );
        notify(`Deleted "${target.name}"`, 'success');
      } catch (err) {
        console.error(err);
        notify(err.message || String(err), 'error');
      }
    };

    quickDel.addEventListener('click', (e) => {
      e.stopPropagation();
      handleDelete();
    });
    delBtn.addEventListener('click', handleDelete);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveEditedCookie(id, {
        name: nameInput.value,
        value: valueInput.value,
        domain: domainInput.value.trim(),
        path: pathInput.value.trim() || '/',
        expiration: expInput.value,
        sameSite: sameSiteSelect.value,
        hostOnly: hostOnlyToggle.input.checked,
        session: sessionToggle.input.checked,
        secure: secureToggle.input.checked,
        httpOnly: httpOnlyToggle.input.checked,
      });
    });

    const refs = {
      nameSpan,
      extraSpan,
      secureTag,
      httpTag,
      nameInput,
      valueInput,
      domainInput,
      pathInput,
      expInput,
      sameSiteSelect,
      hostOnlyInput: hostOnlyToggle.input,
      sessionInput: sessionToggle.input,
      secureInput: secureToggle.input,
      httpOnlyInput: httpOnlyToggle.input,
    };

    return { card, refs };
  }

  function updateCookieEntryDom(entry, newCookie) {
    entry.cookie = newCookie;
    const r = entry.refs;
    entry.cardEl.dataset.name = newCookie.name || '';
    r.nameSpan.textContent = newCookie.name || '(empty name)';
    r.secureTag.classList.toggle('hidden', !newCookie.secure);
    r.httpTag.classList.toggle('hidden', !newCookie.httpOnly);

    const extraInfo = getExtraInfo(newCookie, optionsHandler.getExtraInfo());
    r.extraSpan.textContent = extraInfo.text;
    r.extraSpan.title = extraInfo.title;
    r.extraSpan.classList.toggle('hidden', !extraInfo.text);

    if (document.activeElement !== r.nameInput) r.nameInput.value = newCookie.name ?? '';
    if (document.activeElement !== r.valueInput) r.valueInput.value = newCookie.value ?? '';
    if (document.activeElement !== r.domainInput) r.domainInput.value = newCookie.domain ?? '';
    if (document.activeElement !== r.pathInput) r.pathInput.value = newCookie.path ?? '/';
    if (document.activeElement !== r.expInput) {
      r.expInput.value = formatExpiration(newCookie.expirationDate, newCookie.session);
    }
    r.sameSiteSelect.value = newCookie.sameSite || 'unspecified';
    r.hostOnlyInput.checked = Boolean(newCookie.hostOnly);
    r.domainInput.disabled = Boolean(newCookie.hostOnly);
    r.sessionInput.checked = Boolean(newCookie.session);
    r.expInput.disabled = Boolean(newCookie.session);
    r.secureInput.checked = Boolean(newCookie.secure);
    r.httpOnlyInput.checked = Boolean(newCookie.httpOnly);

    entry.cardEl.classList.remove('changed-flash');
    void entry.cardEl.offsetWidth;
    entry.cardEl.classList.add('changed-flash');
  }

  async function saveEditedCookie(id, values) {
    const entry = loadedCookies.get(id);
    if (!entry) return;

    const oldCookie = { ...entry.cookie };
    const updated = { ...oldCookie };
    updated.name = values.name;
    updated.value = values.value;
    updated.domain = values.domain;
    updated.path = values.path || '/';
    updated.sameSite = values.sameSite === 'unspecified' ? undefined : values.sameSite;
    updated.hostOnly = values.hostOnly;
    updated.session = values.session;
    updated.secure = values.sameSite === 'no_restriction' ? true : values.secure;
    updated.httpOnly = values.httpOnly;

    if (updated.session) {
      delete updated.expirationDate;
    } else {
      const parsedExp = parseExpirationInput(values.expiration);
      if (parsedExp) {
        updated.expirationDate = parsedExp;
      } else {
        updated.session = true;
        delete updated.expirationDate;
      }
    }

    const identityChanged =
      oldCookie.name !== updated.name ||
      Boolean(oldCookie.hostOnly) !== Boolean(updated.hostOnly) ||
      oldCookie.domain !== updated.domain ||
      oldCookie.path !== updated.path;

    try {
      if (identityChanged) {
        await cookieHandler.removeCookie(
          oldCookie.name,
          getUrl(oldCookie, getCurrentTabUrl()),
          oldCookie.partitionKey,
          oldCookie.storeId
        );
      }
      await cookieHandler.saveCookie(updated, getUrl(updated, getCurrentTabUrl()));
      notify(`Saved "${updated.name}"`, 'success');
      if (identityChanged) {
        await showCookiesForTab();
      }
    } catch (err) {
      console.error(err);
      notify(err.message || String(err), 'error');
    }
  }

  // --- Search Filtering ---
  function applySearchFilter() {
    if (!listUlEl) return;
    const q = searchQuery.trim().toLowerCase();
    let visible = 0;

    for (const entry of loadedCookies.values()) {
      const name = (entry.cookie.name || '').toLowerCase();
      const domain = (entry.cookie.domain || '').toLowerCase();
      const matches = !q || name.includes(q) || domain.includes(q);
      entry.cardEl.classList.toggle('hidden', !matches);
      if (matches) visible++;
    }

    if (searchMatchEl) {
      searchMatchEl.textContent = `${visible}/${loadedCookies.size}`;
      searchMatchEl.classList.toggle('hidden', !q);
    }
    if (searchClearEl) {
      searchClearEl.classList.toggle('hidden', !q);
    }
    if (noResultsEl) {
      noResultsEl.classList.toggle('hidden', visible > 0 || loadedCookies.size === 0);
    }
  }

  // --- Views ---
  function renderStateCard({ iconNode, title, description, actions = [] }) {
    const wrap = el('div', 'view-panel');
    const center = el('div', 'state-wrap');
    const card = el('div', 'state-card');

    const iconBox = el('div', 'state-icon');
    iconBox.appendChild(iconNode);
    card.appendChild(iconBox);
    card.appendChild(el('h2', 'state-title', title));
    card.appendChild(el('p', 'state-desc', description));

    if (actions.length > 0) {
      const row = el('div', 'state-actions');
      for (const action of actions) {
        const btn = el('button', `btn btn-grow ${action.className || ''}`, action.label);
        btn.type = 'button';
        btn.addEventListener('click', action.onClick);
        row.appendChild(btn);
      }
      card.appendChild(row);
    }

    center.appendChild(card);
    wrap.appendChild(center);
    appMain.replaceChildren(wrap);
  }

  function showEmptyState() {
    listUlEl = null;
    searchMatchEl = null;
    searchClearEl = null;
    noResultsEl = null;
    const logo = document.createElement('img');
    logo.src = '../../icons/icon-48.png';
    logo.alt = 'Udvabon Cookie';
    renderStateCard({
      iconNode: logo,
      title: 'No cookies on this page',
      description: 'Click Add to create a cookie, or Import to paste JSON, Header String, or Netscape cookies.',
    });
  }

  function showPermissionImpossible() {
    currentView = 'impossible';
    headerTitle.textContent = 'Udvabon Cookie';
    domainSubtitle.textContent = 'Restricted page';
    setDock('none');
    updateCountBadge();
    renderStateCard({
      iconNode: createIcon(ICONS.lock, 'icon'),
      title: 'Cookies unavailable here',
      description: "Udvabon Cookie can't read or modify cookies on browser internal pages.",
    });
  }

  function showNoPermission(url) {
    currentView = 'permission';
    headerTitle.textContent = 'Udvabon Cookie';
    domainSubtitle.textContent = getDomainFromUrl(url) || url;
    setDock('none');
    updateCountBadge();
    renderStateCard({
      iconNode: createIcon(ICONS.lock, 'icon'),
      title: 'Permission required',
      description: 'Allow Udvabon Cookie to read and edit cookies for this site or all sites.',
      actions: [
        {
          label: 'This Site',
          className: 'btn-primary',
          onClick: async () => {
            const granted = await permissionHandler.requestPermission(url);
            if (granted) showCookiesForTab();
          },
        },
        {
          label: 'All Sites',
          onClick: async () => {
            const granted = await permissionHandler.requestPermission('<all_urls>');
            if (granted) showCookiesForTab();
          },
        },
      ],
    });
  }

  function renderCookieList(cookiesArray) {
    const view = el('div', 'view-panel');

    const searchWrap = el('div', 'search-bar-wrap');
    const searchBox = el('div', 'search-box');
    searchBox.appendChild(createIcon(ICONS.search, 'icon icon-sm search-icon'));

    const searchInput = el('input', 'search-input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Search cookies by name or domain…';
    searchInput.value = searchQuery;

    const searchRight = el('div', 'search-right');
    searchMatchEl = el('span', 'search-match-count hidden');
    searchClearEl = el('button', 'search-clear hidden');
    searchClearEl.type = 'button';
    searchClearEl.title = 'Clear search';
    searchClearEl.appendChild(createIcon(ICONS.close, 'icon icon-sm'));
    searchRight.append(searchMatchEl, searchClearEl);

    searchBox.append(searchInput, searchRight);
    searchWrap.appendChild(searchBox);

    listUlEl = el('ul', 'cookie-list');
    loadedCookies.clear();

    const sorted = [...cookiesArray].sort(sortCookiesByName);
    for (const cookie of sorted) {
      const id = String(hashCode(cookie));
      const { card, refs } = buildCookieCard(id, cookie);
      loadedCookies.set(id, { id, cookie, cardEl: card, refs });
      listUlEl.appendChild(card);
    }

    noResultsEl = el('div', 'no-results hidden', 'No cookies match your search.');

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      applySearchFilter();
    });

    searchClearEl.addEventListener('click', () => {
      searchQuery = '';
      searchInput.value = '';
      applySearchFilter();
      searchInput.focus();
    });

    view.append(searchWrap, listUlEl, noResultsEl);
    appMain.replaceChildren(view);
    applySearchFilter();
  }

  async function showCookiesForTab() {
    hideExportPopover();
    closeMainMenu();

    if (!cookieHandler.currentTab) {
      domainSubtitle.textContent = 'No active tab';
      return;
    }

    const url = cookieHandler.currentTab.url || '';
    if (!permissionHandler.canHavePermissions(url)) {
      showPermissionImpossible();
      return;
    }

    const hasPerm = await permissionHandler.checkPermissions(url);
    if (!hasPerm) {
      showNoPermission(url);
      return;
    }

    currentView = 'list';
    headerTitle.textContent = 'Udvabon Cookie';
    domainSubtitle.textContent = getDomainFromUrl(url) || url;
    setDock('default');

    try {
      const cookies = await cookieHandler.getAllCookies();
      loadedCookies.clear();
      if (!cookies || cookies.length === 0) {
        showEmptyState();
      } else {
        renderCookieList(cookies);
      }
      updateCountBadge();
    } catch (err) {
      console.error('Failed to load cookies:', err);
      notify(err.message || 'Failed to read cookies', 'error');
    }
  }

  function showAddCookieView() {
    hideExportPopover();
    closeMainMenu();
    currentView = 'add';
    headerTitle.textContent = 'Add Cookie';
    setDock('add');
    updateCountBadge();

    const domId = guid();
    const view = el('div', 'view-panel');
    const wrap = el('div', 'page-card-wrap');
    const card = el('form', 'page-card');
    card.id = 'create-cookie-form';

    const nameField = el('div', 'field');
    const nameLabel = el('label', '', 'Name');
    nameLabel.setAttribute('for', `add-name-${domId}`);
    const nameInput = el('input', 'input mono');
    nameInput.type = 'text';
    nameInput.id = `add-name-${domId}`;
    nameInput.name = 'name';
    nameInput.placeholder = 'e.g. session_id';
    nameField.append(nameLabel, nameInput);

    const valueField = el('div', 'field');
    const valueLabel = el('label', '', 'Value');
    valueLabel.setAttribute('for', `add-value-${domId}`);
    const valueInput = el('textarea', 'textarea mono');
    valueInput.id = `add-value-${domId}`;
    valueInput.name = 'value';
    valueInput.rows = 4;
    valueInput.placeholder = 'Cookie value…';
    valueField.append(valueLabel, valueInput);

    const advOpenDefault = optionsHandler.getCookieAdvanced();
    const advBtn = el('button', 'advanced-toggle-link');
    advBtn.type = 'button';
    const advText = el('span', '', advOpenDefault ? 'Hide Advanced Options' : 'Advanced Options');
    advBtn.append(createIcon(ICONS.sliders, 'icon icon-sm'), advText);

    const advSection = el('div', 'advanced-section');
    advSection.classList.toggle('hidden', !advOpenDefault);

    const grid1 = el('div', 'field-grid');
    const domainField = el('div', 'field');
    const domainLabel = el('label', '', 'Domain');
    const domainInput = el('input', 'input mono');
    domainInput.type = 'text';
    domainInput.name = 'domain';
    domainInput.placeholder = getDomainFromUrl(getCurrentTabUrl());
    domainField.append(domainLabel, domainInput);

    const pathField = el('div', 'field');
    const pathLabel = el('label', '', 'Path');
    const pathInput = el('input', 'input mono');
    pathInput.type = 'text';
    pathInput.name = 'path';
    pathInput.value = '/';
    pathField.append(pathLabel, pathInput);
    grid1.append(domainField, pathField);

    const grid2 = el('div', 'field-grid');
    const expField = el('div', 'field');
    const expLabel = el('label', '', 'Expiration');
    const expInput = el('input', 'input mono');
    expInput.type = 'text';
    expInput.name = 'expiration';
    expInput.placeholder = 'YYYY-MM-DD HH:mm:ss';
    expInput.value = 'Session';
    expInput.disabled = true;
    expField.append(expLabel, expInput);

    const ssField = el('div', 'field');
    const ssLabel = el('label', '', 'SameSite');
    const ssSelect = el('select', 'select');
    ssSelect.name = 'sameSite';
    for (const [val, label] of [
      ['unspecified', 'Default'],
      ['no_restriction', 'None (no_restriction)'],
      ['lax', 'Lax'],
      ['strict', 'Strict'],
    ]) {
      const opt = el('option', '', label);
      opt.value = val;
      ssSelect.appendChild(opt);
    }
    ssField.append(ssLabel, ssSelect);
    grid2.append(expField, ssField);

    const flags = el('div', 'flags-grid');
    const hostOnly = buildFlagToggle('Host Only', 'hostOnly', `add-${domId}`, true);
    const session = buildFlagToggle('Session', 'session', `add-${domId}`, true);
    const secure = buildFlagToggle('Secure', 'secure', `add-${domId}`, getCurrentTabUrl().startsWith('https://'));
    const httpOnly = buildFlagToggle('HttpOnly', 'httpOnly', `add-${domId}`, false);
    domainInput.disabled = true;
    flags.append(hostOnly.pill, session.pill, secure.pill, httpOnly.pill);

    advSection.append(grid1, grid2, flags);

    advBtn.addEventListener('click', () => {
      const hidden = advSection.classList.toggle('hidden');
      advText.textContent = hidden ? 'Advanced Options' : 'Hide Advanced Options';
    });

    hostOnly.input.addEventListener('change', () => {
      domainInput.disabled = hostOnly.input.checked;
    });

    session.input.addEventListener('change', () => {
      expInput.disabled = session.input.checked;
      if (session.input.checked) {
        expInput.value = 'Session';
      } else {
        expInput.value = formatExpiration(Math.floor(Date.now() / 1000) + 30 * 86400, false);
      }
    });

    ssSelect.addEventListener('change', () => {
      if (ssSelect.value === 'no_restriction') {
        secure.input.checked = true;
      }
    });

    card.addEventListener('submit', async (e) => {
      e.preventDefault();
      await submitNewCookie({
        name: nameInput.value,
        value: valueInput.value,
        domain: domainInput.value.trim(),
        path: pathInput.value.trim() || '/',
        expiration: expInput.value,
        sameSite: ssSelect.value,
        hostOnly: hostOnly.input.checked,
        session: session.input.checked,
        secure: secure.input.checked,
        httpOnly: httpOnly.input.checked,
      });
    });

    card.append(nameField, valueField, advBtn, advSection);
    wrap.appendChild(card);
    view.appendChild(wrap);
    appMain.replaceChildren(view);
    nameInput.focus();
  }

  async function submitNewCookie(values) {
    const newCookie = {
      name: values.name,
      value: values.value,
      path: values.path || '/',
      hostOnly: values.hostOnly,
      session: values.session,
      secure: values.sameSite === 'no_restriction' ? true : values.secure,
      httpOnly: values.httpOnly,
    };
    if (!values.hostOnly && values.domain) {
      newCookie.domain = values.domain;
    }
    if (values.sameSite && values.sameSite !== 'unspecified') {
      newCookie.sameSite = values.sameSite;
    }
    if (!values.session) {
      const exp = parseExpirationInput(values.expiration);
      if (exp) {
        newCookie.expirationDate = exp;
      }
    }

    try {
      await cookieHandler.saveCookie(newCookie, getCurrentTabUrl());
      notify(`Created "${newCookie.name || '(empty)'}"`, 'success');
      await showCookiesForTab();
    } catch (err) {
      console.error(err);
      notify(err.message || String(err), 'error');
    }
  }

  function showImportView() {
    hideExportPopover();
    closeMainMenu();
    currentView = 'import';
    headerTitle.textContent = 'Import Cookies';
    setDock('import');
    updateCountBadge();

    const view = el('div', 'view-panel');
    const wrap = el('div', 'page-card-wrap');
    const card = el('div', 'page-card');

    const head = el('div', 'page-card-header');
    head.appendChild(el('h2', 'page-card-title', 'Paste Cookies'));

    const pasteBtn = el('button', 'btn');
    pasteBtn.type = 'button';
    pasteBtn.append(createIcon(ICONS.paste, 'icon icon-sm'), el('span', '', 'Paste'));
    head.appendChild(pasteBtn);

    const chips = el('div', 'format-chips');
    for (const label of ['JSON', 'Header String', 'Netscape']) {
      chips.appendChild(el('span', 'format-chip', label));
    }

    const field = el('div', 'field');
    const textarea = el('textarea', 'textarea import-textarea');
    textarea.id = 'import-textarea';
    textarea.placeholder =
      'JSON:\n[{"name":"session","value":"abc123","domain":"example.com"}]\n\n' +
      'Header String:\nsession=abc123; theme=dark\n\n' +
      'Netscape:\n# Netscape HTTP Cookie File\n.example.com\tTRUE\t/\tTRUE\t1893456000\tsession\tabc123';
    field.appendChild(textarea);

    pasteBtn.addEventListener('click', async () => {
      const text = await Clipboard.read();
      if (text) {
        textarea.value = text;
        notify('Pasted from clipboard', 'info');
      } else {
        notify('Clipboard is empty or blocked', 'error');
      }
      textarea.focus();
    });

    card.append(head, chips, field);
    wrap.appendChild(card);
    view.appendChild(wrap);
    appMain.replaceChildren(view);
    textarea.focus();
  }

  async function handleImportSubmit() {
    const textarea = document.getElementById('import-textarea');
    const raw = textarea?.value?.trim() || '';
    if (!raw) {
      notify('Paste cookie data first', 'error');
      return;
    }

    let parsed;
    try {
      parsed = parseCookiesAuto(raw);
    } catch (err) {
      notify(err.message || 'Unrecognized cookie format', 'error');
      return;
    }

    let imported = 0;
    let failed = 0;
    for (const rawCookie of parsed.cookies) {
      const cookie = { ...rawCookie };
      if (cookieHandler.currentTab?.cookieStoreId) {
        cookie.storeId = cookieHandler.currentTab.cookieStoreId;
      }
      if (cookie.sameSite === 'unspecified') {
        delete cookie.sameSite;
      }
      try {
        await cookieHandler.saveCookie(cookie, getCurrentTabUrl());
        imported++;
      } catch (err) {
        failed++;
        console.error('Import cookie failed:', cookie.name, err);
      }
    }

    if (imported === 0 && failed > 0) {
      notify(`Failed to import ${failed} cookie(s)`, 'error');
      return;
    }
    notify(
      failed > 0
        ? `Imported ${imported} (${parsed.format}), ${failed} failed`
        : `Imported ${imported} cookie(s) as ${parsed.format}`,
      failed > 0 ? 'info' : 'success'
    );
    await showCookiesForTab();
  }

  // --- Export ---
  async function exportCookies(format) {
    hideExportPopover();
    const list = [...loadedCookies.values()].map((e) => e.cookie);
    let output = '';
    let label = '';

    if (format === ExportFormats.JSON) {
      output = JsonFormat.format(list);
      label = 'JSON';
    } else if (format === ExportFormats.HeaderString) {
      output = HeaderstringFormat.format(list);
      label = 'Header String';
    } else if (format === ExportFormats.Netscape) {
      output = NetscapeFormat.format(list);
      label = 'Netscape';
    } else {
      return;
    }

    await Clipboard.copy(output);
    notify(`Copied ${list.length} cookie(s) as ${label}`, 'success');

    const btnSpan = document.querySelector('#btn-export span');
    if (btnSpan) {
      btnSpan.textContent = 'Copied!';
      setTimeout(() => {
        btnSpan.textContent = 'Export';
      }, 1400);
    }
  }

  // --- Live Cookie Updates ---
  function onCookiesChanged(changeInfo) {
    if (currentView !== 'list') {
      return;
    }
    if (!changeInfo || !changeInfo.cookie) {
      showCookiesForTab();
      return;
    }
    if (changeInfo.cause === 'overwrite') {
      return;
    }

    const id = String(hashCode(changeInfo.cookie));

    if (changeInfo.removed) {
      const existing = loadedCookies.get(id);
      if (existing) {
        existing.cardEl.remove();
        loadedCookies.delete(id);
        updateCountBadge();
        if (loadedCookies.size === 0) {
          showEmptyState();
        } else {
          applySearchFilter();
        }
      }
      return;
    }

    const existing = loadedCookies.get(id);
    if (existing) {
      updateCookieEntryDom(existing, changeInfo.cookie);
      applySearchFilter();
      return;
    }

    if (!listUlEl) {
      renderCookieList([changeInfo.cookie]);
      updateCountBadge();
      return;
    }

    const { card, refs } = buildCookieCard(id, changeInfo.cookie);
    loadedCookies.set(id, { id, cookie: changeInfo.cookie, cardEl: card, refs });
    listUlEl.appendChild(card);
    updateCountBadge();
    applySearchFilter();
  }

  // --- Wire Controls ---
  themeToggleBtn.addEventListener('click', async () => {
    const currentResolved = document.documentElement.dataset.theme || 'dark';
    const next = currentResolved === 'dark' ? Themes.Light : Themes.Dark;
    await optionsHandler.setTheme(next);
  });

  mainMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideExportPopover();
    const isOpen = mainMenuDropdown.classList.toggle('open');
    mainMenuBtn.setAttribute('aria-expanded', String(isOpen));
  });

  document.addEventListener('click', (e) => {
    if (!mainMenuDropdown.contains(e.target) && !mainMenuBtn.contains(e.target)) {
      closeMainMenu();
    }
    if (
      !exportPopover.classList.contains('hidden') &&
      !exportPopover.contains(e.target) &&
      !document.getElementById('btn-export').contains(e.target)
    ) {
      hideExportPopover();
    }
  });

  advancedToggleAll.addEventListener('change', async () => {
    await optionsHandler.setCookieAdvanced(advancedToggleAll.checked);
    if (currentView === 'list') {
      await showCookiesForTab();
    }
  });

  menuOpenSidepanel.addEventListener('click', async () => {
    closeMainMenu();
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs[0] && chrome.sidePanel?.open) {
        await chrome.sidePanel.open({ windowId: tabs[0].windowId });
        window.close();
      } else {
        notify('Side panel is not supported in this browser version', 'error');
      }
    } catch (err) {
      notify(err.message || 'Could not open side panel', 'error');
    }
  });

  menuAllOptions.addEventListener('click', () => {
    closeMainMenu();
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL('interface/options/options.html'));
    }
  });

  document.getElementById('btn-add').addEventListener('click', showAddCookieView);
  document.getElementById('btn-cancel-add').addEventListener('click', showCookiesForTab);
  document.getElementById('btn-save-add').addEventListener('click', () => {
    const form = document.getElementById('create-cookie-form');
    if (form) form.requestSubmit();
  });

  document.getElementById('btn-import').addEventListener('click', showImportView);
  document.getElementById('btn-cancel-import').addEventListener('click', showCookiesForTab);
  document.getElementById('btn-save-import').addEventListener('click', handleImportSubmit);

  document.getElementById('btn-export').addEventListener('click', () => {
    closeMainMenu();
    const pref = optionsHandler.getExportFormat();
    if (pref === ExportFormats.Ask) {
      toggleExportPopover();
    } else {
      exportCookies(pref);
    }
  });

  document.getElementById('export-json').addEventListener('click', () => exportCookies(ExportFormats.JSON));
  document.getElementById('export-headerstring').addEventListener('click', () => exportCookies(ExportFormats.HeaderString));
  document.getElementById('export-netscape').addEventListener('click', () => exportCookies(ExportFormats.Netscape));

  document.getElementById('btn-delete-all').addEventListener('click', async () => {
    hideExportPopover();
    if (loadedCookies.size === 0) {
      notify('No cookies to delete', 'info');
      return;
    }
    const items = [...loadedCookies.values()].map((e) => e.cookie);
    let errors = 0;
    for (const cookie of items) {
      try {
        await cookieHandler.removeCookie(
          cookie.name,
          getUrl(cookie, getCurrentTabUrl()),
          cookie.partitionKey,
          cookie.storeId
        );
      } catch (err) {
        errors++;
        console.error(err);
      }
    }
    notify(
      errors > 0
        ? `Deleted cookies with ${errors} error(s)`
        : `Deleted all ${items.length} cookie(s) for this site`,
      errors > 0 ? 'error' : 'success'
    );
  });

  // --- Boot ---
  await optionsHandler.loadOptions();
  applyLayoutOptions();

  try {
    versionBadge.textContent = `v${chrome.runtime.getManifest().version}`;
  } catch {
    // ignore
  }

  optionsHandler.on('optionsChanged', (oldOptions) => {
    applyLayoutOptions();
    if (
      currentView === 'list' &&
      (oldOptions.advancedCookies !== optionsHandler.getCookieAdvanced() ||
        oldOptions.extraInfo !== optionsHandler.getExtraInfo())
    ) {
      showCookiesForTab();
    }
  });

  cookieHandler.on('cookiesChanged', onCookiesChanged);
  cookieHandler.on('ready', showCookiesForTab);
  if (cookieHandler.isReady) {
    showCookiesForTab();
  }
});
