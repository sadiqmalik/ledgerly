const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mod = import('../../src/utils/calc.mjs');

describe('calculator', () => {
  it('does basic arithmetic with precedence and brackets', async () => {
    const { calculate } = await mod;
    assert.equal(calculate('2+3×4'), 14);
    assert.equal(calculate('(2+3)×4'), 20);
    assert.equal(calculate('10÷4'), 2.5);
    assert.equal(calculate('0.1+0.2'), 0.3);
    assert.equal(calculate('5−8'), -3);
  });
  it('treats % like a phone calculator', async () => {
    const { calculate } = await mod;
    assert.equal(calculate('200+10%'), 220);
    assert.equal(calculate('200−10%'), 180);
    assert.equal(calculate('200×10%'), 20);
    assert.equal(calculate('50%'), 0.5);
  });
  it('rejects bad input and division by zero', async () => {
    const { calculate } = await mod;
    for (const bad of ['', '2+', '(2', '1÷0']) assert.throws(() => calculate(bad));
  });
});
