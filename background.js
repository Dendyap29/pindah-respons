import { formUrl } from './import.js';

chrome.action.onClicked.addListener(async (tab) => {
  const destination = formUrl(tab.url);
  const dashboard = new URL(chrome.runtime.getURL('dashboard.html'));
  if (destination && Number.isInteger(tab.id)) {
    dashboard.searchParams.set('tab', tab.id);
    dashboard.searchParams.set('form', destination);
  }
  await chrome.tabs.create({ url: dashboard.href });
});
