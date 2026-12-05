const bridge = window.pilote;

function setText(elementId, value) {
  const element = document.getElementById(elementId);

  if (element) {
    element.textContent = value;
  }
}

if (bridge) {
  setText('env-name', bridge.environment.name);
  setText('app-version', bridge.app.version);
  setText('runtime-electron', bridge.runtime.electron);
  setText('runtime-chrome', bridge.runtime.chrome);

  const envBadge = document.getElementById('env-badge');

  if (envBadge && bridge.environment.isLocal) {
    envBadge.classList.add('is-local');
  }
} else {
  setText('env-name', 'indisponible');
}
