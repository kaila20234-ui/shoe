import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Transaction } from '../../models/index.js';
import { exportCsv } from './owner.controller.js';

function makeResponse() {
  return {
    headers: {},
    output: '',
    setHeader(name, value) {
      this.headers[name] = value;
    },
    write(chunk) {
      this.output += chunk;
    },
    end() {
      this.ended = true;
    },
  };
}

test('exportCsv neutralizes formula-leading fields while preserving CSV quoting', async (t) => {
  const transaction = {
    createdAt: new Date('2026-01-02T03:04:05.000Z'),
    reference: '=HYPERLINK("https://example.test","open")',
    orderNumber: '\t@SUM(1,1)',
    customerName: 'Customer, "Name"',
    method: '+cmd|/C calc',
    status: 'paid',
    amount: 12500,
  };
  t.mock.method(Transaction, 'find', () => ({
    sort() {
      return {
        cursor() {
          return (async function* () {
            yield transaction;
          }());
        },
      };
    },
  }));
  const response = makeResponse();

  await exportCsv({ query: {} }, response);

  assert.equal(response.ended, true);
  assert.equal(response.headers['Content-Type'], 'text/csv; charset=utf-8');
  assert.equal(response.headers['Content-Disposition'], 'attachment; filename="transactions.csv"');
  assert.equal(
    response.output,
    'Date,Reference,OrderNumber,Customer,Method,Status,Amount(NGN)\r\n' +
      '"2026-01-02T03:04:05.000Z","\'=HYPERLINK(""https://example.test"",""open"")","\'\t@SUM(1,1)","Customer, ""Name""","\'+cmd|/C calc","paid","125.00"\r\n',
  );
});
