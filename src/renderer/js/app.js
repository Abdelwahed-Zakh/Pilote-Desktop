const bridge = window.pilote;

const API_STATUS_LABELS = Object.freeze({
  idle: 'Non testée',
  loading: 'Connexion…',
  success: 'Connectée',
  error: 'Échec',
});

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

function formatEntityName(entity, fallback) {
  if (!entity || typeof entity !== 'object') {
    return fallback;
  }

  const name =
    typeof entity.name === 'string' && entity.name.trim().length > 0
      ? entity.name.trim()
      : fallback;
  const code =
    typeof entity.code === 'string' && entity.code.trim().length > 0
      ? entity.code.trim()
      : null;

  return code ? `${name} (${code})` : name;
}

function getApiErrorMessage(result) {
  if (
    result &&
    result.error &&
    typeof result.error.message === 'string' &&
    result.error.message.length > 0
  ) {
    return result.error.message;
  }

  return 'La connexion a échoué. Veuillez réessayer.';
}

function setApiStatus(state) {
  const status = document.getElementById('api-status');

  if (!status) {
    return;
  }

  status.dataset.state = state;
  status.textContent = API_STATUS_LABELS[state] || API_STATUS_LABELS.idle;
}

function setApiMessage(message) {
  setText('api-message', message);
}

function renderStreams(levelId, list, button) {
  if (!bridge || !bridge.academic) {
    return;
  }

  button.addEventListener('click', async () => {
    if (typeof bridge.academic.getStreamsByLevel !== 'function') {
      return;
    }

    button.disabled = true;
    button.textContent = 'Chargement…';

    try {
      const result = await bridge.academic.getStreamsByLevel(levelId);

      if (!result || result.ok !== true) {
        setApiStatus('error');
        setApiMessage(getApiErrorMessage(result));
        list.hidden = true;
        return;
      }

      const streams = Array.isArray(result.data) ? result.data : [];
      list.replaceChildren();

      if (streams.length === 0) {
        const emptyItem = document.createElement('li');
        emptyItem.textContent = 'Aucune filière.';
        list.append(emptyItem);
      } else {
        for (const stream of streams) {
          const item = document.createElement('li');
          item.textContent = formatEntityName(stream, 'Filière');
          list.append(item);
        }
      }

      list.hidden = false;
      button.textContent = 'Actualiser les filières';
    } catch {
      setApiStatus('error');
      setApiMessage('Impossible de récupérer les filières.');
    } finally {
      button.disabled = false;

      if (button.textContent === 'Chargement…') {
        button.textContent = 'Afficher les filières';
      }
    }
  });
}

function createLevelItem(level) {
  const item = document.createElement('li');
  item.className = 'api__level';

  const row = document.createElement('div');
  row.className = 'api__level-row';

  const name = document.createElement('span');
  name.className = 'api__level-name';
  name.textContent = formatEntityName(level, 'Niveau');

  const streams = level && Array.isArray(level.streams) ? level.streams : null;
  const count = document.createElement('span');
  count.className = 'api__level-count';
  count.textContent = streams
    ? `${streams.length} filière(s)`
    : 'Filières non incluses';

  row.append(name, count);
  item.append(row);

  if (level && Number.isSafeInteger(level.id) && level.id > 0) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'api__link';
    button.textContent = 'Afficher les filières';

    const list = document.createElement('ul');
    list.className = 'api__streams';
    list.hidden = true;

    renderStreams(level.id, list, button);
    item.append(button, list);
  }

  return item;
}

function renderLevels(levels) {
  const list = document.getElementById('api-level-list');
  const count = document.getElementById('api-level-count');

  if (!list || !count) {
    return;
  }

  list.replaceChildren();
  count.textContent = String(levels.length);

  if (levels.length === 0) {
    const emptyItem = document.createElement('li');
    emptyItem.className = 'api__empty';
    emptyItem.textContent = 'Aucun niveau disponible.';
    list.append(emptyItem);
    return;
  }

  for (const level of levels) {
    list.append(createLevelItem(level));
  }
}

async function testApiConnection() {
  const button = document.getElementById('api-test');
  const results = document.getElementById('api-results');

  if (!bridge || !bridge.academic || typeof bridge.academic.getLevels !== 'function') {
    setApiStatus('error');
    setApiMessage('Le service académique est indisponible.');
    return;
  }

  if (!button || !results) {
    return;
  }

  button.disabled = true;
  button.textContent = 'Test en cours…';
  results.hidden = true;
  setApiStatus('loading');
  setApiMessage('Connexion au serveur en cours…');

  try {
    const result = await bridge.academic.getLevels();

    if (!result || result.ok !== true) {
      setApiStatus('error');
      setApiMessage(getApiErrorMessage(result));
      button.textContent = 'Réessayer';
      return;
    }

    const levels = Array.isArray(result.data) ? result.data : [];
    renderLevels(levels);
    results.hidden = false;
    setApiStatus('success');
    setApiMessage(`Connexion réussie. ${levels.length} niveau(x) reçu(s).`);
    button.textContent = 'Retester la connexion';
  } catch {
    setApiStatus('error');
    setApiMessage('La connexion a échoué. Veuillez réessayer.');
    button.textContent = 'Réessayer';
  } finally {
    button.disabled = false;
  }
}

if (bridge && bridge.runtime) {
  setText('runtime-electron', bridge.runtime.electron);
  setText('runtime-chrome', bridge.runtime.chrome);
}

const apiTestButton = document.getElementById('api-test');

if (apiTestButton) {
  apiTestButton.addEventListener('click', () => {
    void testApiConnection();
  });
}

loadApplicationInfo();
