'use strict';

const { ApiError } = require('./api-client');

function createInvalidResponse(status = null) {
  return new ApiError({
    kind: 'invalid-response',
    status,
    userMessage: 'La réponse du serveur est invalide.',
  });
}

function extractDataArray(response) {
  if (!response || typeof response !== 'object') {
    throw createInvalidResponse();
  }

  const { body } = response;

  if (
    !body ||
    typeof body !== 'object' ||
    !Array.isArray(body.data)
  ) {
    throw createInvalidResponse(response.status);
  }

  return body.data;
}

function assertPositiveInteger(levelId) {
  if (!Number.isSafeInteger(levelId) || levelId <= 0) {
    throw new ApiError({
      kind: 'invalid-request',
      userMessage: 'Identifiant de niveau invalide.',
    });
  }
}

function createAcademicService({ apiClient }) {
  if (!apiClient || typeof apiClient.get !== 'function') {
    throw new TypeError('An API client is required.');
  }

  return Object.freeze({
    async getLevels() {
      const response = await apiClient.get('levels');
      return extractDataArray(response);
    },

    async getStreams() {
      const response = await apiClient.get('streams');
      return extractDataArray(response);
    },

    async getStreamsByLevel(levelId) {
      assertPositiveInteger(levelId);

      const response = await apiClient.get(`levels/${levelId}/streams`);
      return extractDataArray(response);
    },
  });
}

module.exports = {
  createAcademicService,
  extractDataArray,
  assertPositiveInteger,
};
