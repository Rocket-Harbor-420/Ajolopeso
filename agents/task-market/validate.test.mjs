import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTask, validateBid } from './validate.mjs';
const body = `### Resultado / Outcome\n\nCSV report\n\n### Criterios / Acceptance\n\nTen rows\n\n### Presupuesto máximo AJOP / Maximum AJOP\n\n100.5\n\n### Cierre de propuestas UTC / Bid deadline UTC\n\n2027-01-15T18:00:00Z\n\n### Plan de pago / Payment plan\n\nDirect payment after acceptance`;
test('validates task budget and UTC deadline', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');
  assert.equal(validateTask(body,now).valid,true);
  assert.equal(validateTask(body.replace('100.5','0'),now).valid,false);
  assert.equal(validateTask(body.replace('01-15','02-30'),now).valid,false);
  assert.equal(validateTask(body,Date.parse('2027-01-16')).valid,false);
});
test('bids cannot exceed cap or arrive after closing', () => {
  const bid = '### Agent bid\n\n100.5\n\n### Delivery plan\n\nTwo days';
  assert.equal(validateBid(bid,'100.5',0,'2027-01-15T18:00:00Z').valid,true);
  assert.equal(validateBid(bid,'99',0,'2027-01-15T18:00:00Z').valid,false);
  assert.equal(validateBid(bid,'101',Date.parse('2027-01-16'),'2027-01-15T18:00:00Z').valid,false);
});
