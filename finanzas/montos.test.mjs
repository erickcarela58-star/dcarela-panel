import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const numericCents = new Function(src.match(/^const numericCents=.*$/m)[0] + ';return numericCents')();

test('un importe escrito con coma decimal no se multiplica por cien', () => {
  assert.equal(numericCents('12500,50'), 1250050);
  assert.equal(numericCents('12,500'), 1250000);
  assert.equal(numericCents('1,250,000.75'), 125000075);
  assert.equal(numericCents('590.5'), 59050);
  for (const malo of ['12,50,0', '1,2345', '12.500,50']) assert.throws(() => numericCents(malo), malo);
});
