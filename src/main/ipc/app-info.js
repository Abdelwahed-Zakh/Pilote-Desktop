'use strict';

const APP_INFO_CHANNEL = 'app:get-info';

function createAppInfo({ app, config }) {
  return Object.freeze({
    name: app.getName(),
    version: app.getVersion(),
    environment: config.environment,
    platform: process.platform,
    arch: process.arch,
  });
}

function registerAppInfoIpc({ registerHandler, app, config }) {
  registerHandler(APP_INFO_CHANNEL, {
    validateArguments: (args) => args.length === 0,
    handler: () => createAppInfo({ app, config }),
  });
}

module.exports = {
  APP_INFO_CHANNEL,
  createAppInfo,
  registerAppInfoIpc,
};
