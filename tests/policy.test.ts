import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generatePassword, generatePassphrase, generateRandomString, estimatePasswordStrength } from '../src/index.js';
import { AMBIGUOUS, LOWERCASE, NUMBERS, SYMBOLS, UPPERCASE } from '../src/character-sets.js';
const GROUPS = {uppercase: UPPERCASE, lowercase: LOWERCASE, numbers: NUMBERS, symbols: SYMBOLS} as const;
type Group = keyof typeof GROUPS;
const NAMES = Object.keys(GROUPS) as Group[];
const subsets = (): Group[][] => Array.from({length: 15}, (_, mask) => NAMES.filter((_, i) => (mask + 1) & (1 << i)));
test('every group combination and required count satisfies its policy', () => {
  for (const enabled of subsets()) {
    const switches = Object.fromEntries(NAMES.map(name => [name, enabled.includes(name)]));
    const allowed = enabled.map(name => GROUPS[name]).join('');
    for (let required = 1; required <= enabled.length; required++) {
      for (const length of [required, required + 1, 16]) {
        for (let trial = 0; trial < 20; trial++) {
          const value = generatePassword({...switches, length, requiredCharacterGroups: required});
          assert.equal(value.length, length);
          assert.ok(Array.from(value).every(char => allowed.includes(char)));
          const present = enabled.filter(name => Array.from(value).some(char => GROUPS[name].includes(char)));
          assert.ok(present.length >= required, `${enabled.join('+')} required ${required}: ${present.length}`);
        }
      }
      assert.throws(() => generatePassword({...switches, length: required - 1 || 0, requiredCharacterGroups: required}));
    }
  }
});
test('required groups hold even when every random choice is the first or last option', () => {
  for (const choice of ['0', 'max - 1']) {
    const script = `
      import assert from 'node:assert/strict';
      import {createRequire, syncBuiltinESMExports} from 'node:module';
      const crypto = createRequire(import.meta.url)('node:crypto');
      crypto.randomInt = max => { assert.ok(Number.isSafeInteger(max) && max > 0); return ${choice}; };
      syncBuiltinESMExports();
      const {generatePassword} = await import('./dist/esm/index.js');
      const groups = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789', '!@#$%^&*()-_=+[]{};:,.?/~'];
      for (const length of [4, 5, 24]) {
        const value = generatePassword({length});
        assert.equal(value.length, length);
        for (const group of groups) assert.ok([...value].some(c => group.includes(c)), value);
      }
    `;
    execFileSync(process.execPath, ['--input-type=module', '-e', script]);
  }
});
test('random bounds match collection sizes and the shuffle is Fisher-Yates', () => {
  const script = `
    import assert from 'node:assert/strict';
    import {createRequire, syncBuiltinESMExports} from 'node:module';
    const crypto = createRequire(import.meta.url)('node:crypto');
    const real = crypto.randomInt;
    const calls = [];
    crypto.randomInt = (...args) => { assert.equal(args.length, 1); calls.push(args[0]); return real(args[0]); };
    syncBuiltinESMExports();
    const {generatePassword, generatePassphrase, generateRandomString} = await import('./dist/esm/index.js');
    const {shuffle} = await import('./dist/esm/random.js');
    generateRandomString({length: 5, characters: 'aabbc'});
    assert.deepEqual(calls.splice(0), [3, 3, 3, 3, 3]);
    generatePassphrase({words: 3, wordList: ['one', 'two', 'two', 'six'], numericSuffix: true, symbolSuffix: true});
    assert.deepEqual(calls.splice(0), [3, 3, 3, 10, 25]);
    shuffle([1, 2, 3, 4, 5]);
    assert.deepEqual(calls.splice(0), [5, 4, 3, 2]);
    generatePassword({length: 6, characters: 'xyzxyz'});
    // A one-group shuffle draws nothing; one required pick, five fills, then a six-element shuffle.
    assert.deepEqual(calls.splice(0), [3, 3, 3, 3, 3, 3, 6, 5, 4, 3, 2]);
    generatePassword({length: 4});
    // Shuffle four groups, one pick from each group (in shuffled order), then shuffle four positions.
    const used = calls.splice(0);
    assert.deepEqual(used.slice(0, 3), [4, 3, 2]);
    assert.deepEqual(used.slice(3, 7).sort((a, b) => a - b), [10, 25, 26, 26]);
    assert.deepEqual(used.slice(7), [4, 3, 2]);
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script]);
});
test('duplicate characters and words never weight selection', () => {
  const script = `
    import assert from 'node:assert/strict';
    import {createRequire, syncBuiltinESMExports} from 'node:module';
    const crypto = createRequire(import.meta.url)('node:crypto');
    let next = 0;
    crypto.randomInt = max => next++ % max;
    syncBuiltinESMExports();
    const {generateRandomString, generatePassphrase} = await import('./dist/esm/index.js');
    assert.equal(generateRandomString({length: 6, characters: 'aaaab'}), 'ababab');
    next = 0;
    assert.equal(generatePassphrase({words: 4, wordList: ['red', 'red', 'red', 'blue']}), 'red-blue-red-blue');
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script]);
});
test('exclusions apply to every group and custom alphabets', () => {
  for (let trial = 0; trial < 50; trial++) {
    const value = generatePassword({length: 64, excludeAmbiguous: true, excludeCharacters: 'ABC!'});
    assert.ok(Array.from(value).every(char => !(AMBIGUOUS + 'ABC!').includes(char)));
  }
  assert.equal(generatePassword({characters: 'ab', excludeCharacters: 'a', length: 5}), 'bbbbb');
  assert.throws(() => generatePassword({uppercase: false, lowercase: false, symbols: false, excludeCharacters: NUMBERS}), RangeError);
  assert.throws(() => generatePassword({characters: 'ab', excludeCharacters: 'ab'}), RangeError);
});
test('passphrase formatting, bounds and list handling', () => {
  assert.equal(generatePassphrase({words: 1, wordList: ['solo']}), 'solo');
  assert.equal(generatePassphrase({words: 3, separator: '', wordList: ['ab']}), 'ababab');
  assert.equal(generatePassphrase({words: 128, wordList: ['w']}).split('-').length, 128);
  assert.equal(generatePassphrase({words: 2, wordList: ['ok'], numericSuffix: true}).length, 'ok-ok'.length + 1);
  assert.equal(generatePassphrase({words: 2, wordList: ['Tea', 'tea'], capitalize: true}), 'Tea-Tea');
  const list = Object.freeze(['cedar', 'river']);
  generatePassphrase({wordList: list, capitalize: true});
  assert.deepEqual(list, ['cedar', 'river']);
  for (const separator of [1, null, ['-'], '\udc00']) assert.throws(() => generatePassphrase({separator} as never));
  for (const wordList of ['cedar river', {length: 1, 0: 'cedar'}, new Set(['cedar'])]) assert.throws(() => generatePassphrase({wordList} as never));
});
test('random string bounds and defaults', () => {
  assert.equal(generateRandomString({characters: 'q', length: 1}), 'q');
  assert.equal(generateRandomString({characters: 'q', length: 4096}).length, 4096);
  assert.equal(Array.from(generateRandomString({characters: '😀', length: 4096})).length, 4096);
  assert.equal(generateRandomString({characters: 'ab'}).length, 32);
  assert.throws(() => Reflect.apply(generateRandomString, undefined, []), TypeError);
  assert.throws(() => Reflect.apply(generateRandomString, undefined, [{length: 8}]), TypeError);
});
test('generated secrets are rated strong by the estimator (sanity check, not proof)', () => {
  for (let trial = 0; trial < 200; trial++) {
    assert.equal(estimatePasswordStrength(generatePassword()).category, 'strong');
    assert.equal(estimatePasswordStrength(generatePassphrase()).category, 'strong');
  }
  assert.notEqual(estimatePasswordStrength(generateRandomString({length: 256, characters: '01'})).category, 'very-weak');
});
