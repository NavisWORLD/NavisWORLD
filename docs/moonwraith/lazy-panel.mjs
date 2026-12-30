// Keep the default Talk page light. The Moonwraith scene and its renderer
// are imported only after the Zeref tab is opened.
let panelPromise = null;

function loadMoonwraithPanel() {
  if (!panelPromise) {
    panelPromise = import('./panel.mjs?v=atlas2').catch((error) => {
      panelPromise = null;
      const status = document.getElementById('mw-status');
      if (status) status.textContent = 'Moonwraith view could not load. The Talk page remains available. ' +
        (error && error.message ? error.message : 'Unknown loading error.');
      throw error;
    });
  }
  return panelPromise;
}

const tab = document.getElementById('tab-zeref');
if (tab) {
  const loadWhenSelected = () => {
    if (tab.getAttribute('aria-selected') === 'true') {
      loadMoonwraithPanel().catch(() => {});
    }
  };
  tab.addEventListener('click', loadWhenSelected);
  loadWhenSelected();
}
