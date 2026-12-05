'use strict';

function configureSessionSecurity(targetSession) {
  if (!targetSession) {
    throw new TypeError('An Electron session is required.');
  }

  targetSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => callback(false),
  );

  targetSession.setPermissionCheckHandler(() => false);

  if (typeof targetSession.setDevicePermissionHandler === 'function') {
    targetSession.setDevicePermissionHandler(() => false);
  }

  if (typeof targetSession.setDisplayMediaRequestHandler === 'function') {
    targetSession.setDisplayMediaRequestHandler((_request, callback) =>
      callback(null),
    );
  }

  targetSession.on('will-download', (event) => {
    event.preventDefault();
  });
}

module.exports = {
  configureSessionSecurity,
};
