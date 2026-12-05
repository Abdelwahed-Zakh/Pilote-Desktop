const bridge = window.pilote;

function setText(elementId, value) {
  const element = document.getElementById(elementId);

  if (element && value !== undefined && value !== null) {
    element.textContent = String(value);
  }
}

function setEnvironment(environment) {
  setText('env-name', environment);

  const envBadge = document.getElementById('env-badge');

  if (envBadge && environment === 'local') {
    envBadge.classList.add('is-local');
  }
}

async function loadApplicationInfo() {
  if (!bridge || !bridge.app || typeof bridge.app.getInfo !== 'function') {
    setEnvironment('indisponible');
    return;
  }

  try {
    const info = await bridge.app.getInfo();
    setEnvironment(info.environment);
    setText('app-version', info.version);
  } catch {
    setEnvironment('indisponible');
  }
}

if (bridge && bridge.runtime) {
  setText('runtime-electron', bridge.runtime.electron);
  setText('runtime-chrome', bridge.runtime.chrome);
}

loadApplicationInfo();
