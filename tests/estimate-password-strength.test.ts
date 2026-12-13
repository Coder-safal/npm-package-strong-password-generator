import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimatePasswordStrength } from '../src/index.js';
test('documented metadata, repetition and patterns', () => {
  const empty = estimatePasswordStrength('');
  assert.equal(empty.length, 0);
  assert.equal(empty.estimatedBits, 0);
  assert.equal(empty.category, 'very-weak');
  assert.ok(estimatePasswordStrength('aaa').estimatedBits < 10);
  assert.equal(estimatePasswordStrength('password1234!').category, 'very-weak');
  const result = estimatePasswordStrength('vQ8!mZ2@pL7#rT5$');
  assert.equal(result.category, 'strong');
  assert.equal(typeof result.estimatedAlphabetSize, 'number');
  assert.equal(typeof result.uniqueCharacters, 'number');
  assert.ok(result.warnings.some(w => w.includes('Heuristic')));
  assert.equal(estimatePasswordStrength('😀🦊').length, 2);
  assert.throws(() => estimatePasswordStrength('a'.repeat(4097)));
});
test('random secrets from small alphabets are not treated as repetition', () => {
  const pin = '8302917465' + '1938274650' + '5729301846' + '0461927385';
  const result = estimatePasswordStrength(pin);
  assert.equal(result.category, 'strong');
  assert.ok(!result.warnings.some(w => w.includes('repetition')));
  assert.equal(estimatePasswordStrength('3f9a0c7e1b5d2864e0a9c3f7b1d5e2a8').category, 'strong');
});
test('repeated units and long runs are still penalized', () => {
  assert.equal(estimatePasswordStrength('a'.repeat(40)).category, 'very-weak');
  assert.equal(estimatePasswordStrength('ab'.repeat(20)).category, 'very-weak');
  assert.equal(estimatePasswordStrength('xyz7'.repeat(10)).category, 'very-weak');
  assert.ok(estimatePasswordStrength('Kq9#zzzzzzzzzzzz').warnings.some(w => w.includes('repetition')));
});
test('a common word weakens only its own part of a long password', () => {
  const random = 'vQ8!mZ2@pL7#rT5$wX3%nB6^';
  const result = estimatePasswordStrength(random + 'admin');
  assert.equal(result.category, 'strong');
  assert.ok(result.warnings.some(w => w.includes('common')));
  assert.ok(result.estimatedBits < estimatePasswordStrength(random + 'Hx4&j').estimatedBits);
  assert.equal(estimatePasswordStrength('admin1234').category, 'very-weak');
  assert.equal(estimatePasswordStrength('Password!').category, 'very-weak');
});
test('sequential runs are not rated as random characters', () => {
  for (const value of ['abcdefghijklmnopqrstuvwxyz', 'ZYXWVUTSRQPONMLKJIHGFEDCBA', '0123456789', '98765432109876543210', 'abcdefghijklmnopqrstuvwxyz0123456789']) {
    const result = estimatePasswordStrength(value);
    assert.equal(result.category, 'very-weak', value);
    assert.ok(result.warnings.some(w => w.includes('sequential')), value);
  }
  const random = 'vQ8!mZ2@pL7#rT5$';
  assert.ok(estimatePasswordStrength(random + 'lmnopq').estimatedBits < estimatePasswordStrength(random + 'Hx4&jW').estimatedBits);
});
test('common words are recognised with usual character substitutions', () => {
  for (const value of ['P@ssw0rd', 'p4ssw0rd', 'L3tm31n', 'qw3rty', 'Adm1n', 'Tru5tno1'])
    assert.ok(estimatePasswordStrength(value).warnings.some(w => w.includes('common')), value);
  assert.equal(estimatePasswordStrength('P@ssw0rd').category, 'very-weak');
  assert.ok(estimatePasswordStrength('P@ssw0rd2024!').category !== 'strong');
});
test('repeated substrings count once', () => {
  const unit = 'Kq9#x';
  const repeated = estimatePasswordStrength(unit + unit + unit + 'AB7');
  assert.ok(repeated.warnings.some(w => w.includes('repeated substring')));
  assert.ok(repeated.estimatedBits < estimatePasswordStrength('Kq9#xWm4&zPj2!vAB7').estimatedBits);
  assert.notEqual(repeated.category, 'strong');
});
test('warnings describe only the reductions that applied', () => {
  const plain = estimatePasswordStrength('correct-horse-battery-staple');
  assert.deepEqual(plain.warnings.length, 1);
  const word = estimatePasswordStrength('vQ8!mZ2@pL7#rT5$wX3%nB6^admin');
  assert.ok(!word.warnings.some(w => w.includes('repetition')));
  assert.ok(estimatePasswordStrength('short').warnings.some(w => w.includes('longer')));
  assert.ok(!estimatePasswordStrength('vQ8!mZ2@pL7#').warnings.some(w => w.includes('longer')));
});
test('category thresholds and result shape', () => {
  for (const [value, category] of [['', 'very-weak'], ['aB3$', 'very-weak'], ['vQ8!mZ', 'weak'], ['vQ8!mZ2@pL7#', 'moderate'], ['vQ8!mZ2@pL7#rT5$', 'strong']] as const) {
    const result = estimatePasswordStrength(value);
    assert.equal(result.category, category, value);
    assert.ok(Number.isFinite(result.estimatedBits) && result.estimatedBits >= 0);
    assert.deepEqual(Object.keys(result).sort(), ['category', 'estimatedAlphabetSize', 'estimatedBits', 'length', 'uniqueCharacters', 'warnings']);
  }
  const unicode = estimatePasswordStrength('😀🦊éλ😀🦊éλ');
  assert.equal(unicode.length, 8);
  assert.equal(unicode.uniqueCharacters, 4);
  assert.equal(unicode.estimatedAlphabetSize, 33);
});
test('maximum-size inputs finish and invalid inputs throw', () => {
  for (const value of ['a'.repeat(4096), 'ab'.repeat(2048), 'abcd'.repeat(1024), '😀'.repeat(4096)]) {
    const started = Date.now();
    const result = estimatePasswordStrength(value);
    assert.ok(Date.now() - started < 2000, 'estimate took too long');
    assert.equal(result.category, 'very-weak', value.slice(0, 8));
  }
  // A repeated random unit is worth the unit once plus the repeat count, not 4096 characters.
  const unit = 'vQ8!mZ2@pL7#rT5$';
  const repeated = estimatePasswordStrength(unit.repeat(256));
  assert.ok(repeated.estimatedBits <= estimatePasswordStrength(unit).estimatedBits + 8);
  assert.ok(repeated.warnings.some(w => w.includes('repetition')));
  assert.throws(() => estimatePasswordStrength('😀'.repeat(4097)), RangeError);
  assert.throws(() => estimatePasswordStrength('\ud800'), TypeError);
  for (const value of [undefined, null, 1, {}, ['a']])
    assert.throws(() => Reflect.apply(estimatePasswordStrength, undefined, [value]), TypeError);
});
