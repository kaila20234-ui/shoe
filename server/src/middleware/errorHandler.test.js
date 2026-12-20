import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorHandler } from './errorHandler.js';

function responseRecorder() {
  return {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('error handler returns a generic response without leaking stack details', (t) => {
  t.mock.method(console, 'error', () => {});
  const error = new Error('private database connection detail');
  error.stack = 'Error: private database connection detail\n    at secret/path.js:1:2';
  const response = responseRecorder();

  errorHandler(error, {}, response, () => {});

  assert.equal(response.statusCode, 500);
  assert.equal(response.body.error.message, 'An unexpected error occurred');
  assert.equal(JSON.stringify(response.body).includes('private database'), false);
  assert.equal(JSON.stringify(response.body).includes('secret/path'), false);
});

test('error handler converts oversized request bodies to 413', () => {
  const response = responseRecorder();

  errorHandler({ type: 'entity.too.large' }, {}, response, () => {});

  assert.equal(response.statusCode, 413);
  assert.equal(response.body.error.code, 'PAYLOAD_TOO_LARGE');
});
