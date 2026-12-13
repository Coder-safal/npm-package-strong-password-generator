import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePassword, generatePassphrase, generateRandomString, estimatePasswordStrength } from '../src/index.js';
test('untyped callers cannot silently weaken policies', () => {
  const password: (o: unknown) => string = o => Reflect.apply(generatePassword, undefined, [o]) as string;
  const passphrase: (o: unknown) => string = o => Reflect.apply(generatePassphrase, undefined, [o]) as string;
  for (const value of [null, 1, [], 'x', {length: null}, {length: undefined}, {length: '24'}, {symbols: 'false'}, {unknown: true}, {[Symbol()]: true}, {get length() {return 24;}}])
    assert.throws(() => password(value));
  for (const length of [NaN, Infinity, -Infinity, 0, -1, 1.1, 4097]) assert.throws(() => password({length}));
  for (const value of [{capitalize: 1}, {numericSuffix: 'true'}, {wordList: [1]}, {wordList: new Array(2)}, {words: null}])
    assert.throws(() => passphrase(value));
  assert.throws(() => Reflect.apply(generateRandomString, undefined, [{}]));
  assert.throws(() => Reflect.apply(estimatePasswordStrength, undefined, [12]));
});
test('inherited properties cannot change a policy', () => {
  const polluted: Record<string, unknown> = {length: 4, symbols: false, uppercase: false, characters: 'a', wordList: ['x'], words: 1, separator: ''};
  const proto = Object.prototype as Record<string, unknown>;
  try {
    for (const [key, value] of Object.entries(polluted)) proto[key] = value;
    const password = generatePassword();
    assert.equal(password.length, 24);
    assert.match(password, /[A-Z]/u);
    assert.match(password, /[^A-Za-z0-9]/u);
    const phrase = generatePassphrase();
    assert.equal(phrase.split('-').length, 10);
    assert.ok(!phrase.split('-').includes('x'));
    assert.equal(generateRandomString({characters: 'ab', length: 8}).length, 8);
  } finally {
    for (const key of Object.keys(polluted)) delete proto[key];
  }
});
test('option values are read exactly once and word list holes are rejected', () => {
  let reads = 0;
  const target = {length: 12};
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(object, key) {
      reads++;
      return Reflect.getOwnPropertyDescriptor(object, key);
    },
    get() { throw new Error('values must come from descriptors'); },
  });
  assert.equal(generatePassword(proxy).length, 12);
  assert.equal(reads, 1);
  const sparse = ['alpha', 'beta'];
  delete sparse[0];
  const proto = Array.prototype as unknown as Record<number, unknown>;
  try {
    proto[0] = 'inherited';
    assert.throws(() => generatePassphrase({wordList: sparse}), /empty slots/u);
  } finally {
    delete proto[0];
  }
});
test('errors name the offending option without echoing values', () => {
  assert.throws(() => Reflect.apply(generatePassword, undefined, [{lenght: 12}]), /Unknown option: lenght/u);
  assert.throws(() => Reflect.apply(generatePassword, undefined, [{length: null}]), /length must not be undefined or null/u);
  assert.throws(() => Reflect.apply(generatePassword, undefined, [{[Symbol('x')]: 1}]), /Symbol option keys/u);
});
