'use strict';

const { toSafeApiError } = require('../services/api-client');

const ACADEMIC_CHANNELS = Object.freeze({
  getLevels: 'academic:get-levels',
  getStreams: 'academic:get-streams',
  getStreamsByLevel: 'academic:get-streams-by-level',
});

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

async function invokeAndSerialize(operation) {
  try {
    const data = await operation();
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: toSafeApiError(error) };
  }
}

function registerAcademicIpc({ registerHandler, academicService }) {
  if (!academicService) {
    throw new TypeError('An academic service is required.');
  }

  registerHandler(ACADEMIC_CHANNELS.getLevels, {
    validateArguments: (args) => args.length === 0,
    handler: () =>
      invokeAndSerialize(() => academicService.getLevels()),
  });

  registerHandler(ACADEMIC_CHANNELS.getStreams, {
    validateArguments: (args) => args.length === 0,
    handler: () =>
      invokeAndSerialize(() => academicService.getStreams()),
  });

  registerHandler(ACADEMIC_CHANNELS.getStreamsByLevel, {
    validateArguments: (args) =>
      args.length === 1 && isPositiveInteger(args[0]),
    handler: (levelId) =>
      invokeAndSerialize(() => academicService.getStreamsByLevel(levelId)),
  });
}

module.exports = {
  ACADEMIC_CHANNELS,
  registerAcademicIpc,
};
