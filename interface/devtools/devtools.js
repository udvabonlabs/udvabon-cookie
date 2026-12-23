import { OptionsHandler } from '../../lib/optionsHandler.js';

(async function () {
  const optionsHandler = new OptionsHandler();
  let panelCreated = false;

  await optionsHandler.loadOptions();
  optionsHandler.on('optionsChanged', maybeCreatePanel);
  maybeCreatePanel();

  function maybeCreatePanel() {
    if (panelCreated || !optionsHandler.getDevtoolsEnabled()) {
      return;
    }
    panelCreated = true;
    chrome.devtools.panels.create(
      'Udvabon Cookie',
      'icons/icon-32.png',
      'interface/devtools/cookie-list.html',
      () => {}
    );
  }
})();
