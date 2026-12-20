import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clearGuestComplaintToken,
  getGuestComplaintToken,
  setGuestComplaintToken,
} from './guestComplaintTokens.js';

test('guest complaint tokens remain in tab memory and can be cleared', () => {
  setGuestComplaintToken('CS-20261114-10203', 'private-access-token');
  assert.equal(getGuestComplaintToken('CS-20261114-10203'), 'private-access-token');
  assert.equal(getGuestComplaintToken('CS-20261114-99999'), '');
  clearGuestComplaintToken('CS-20261114-10203');
  assert.equal(getGuestComplaintToken('CS-20261114-10203'), '');
});
