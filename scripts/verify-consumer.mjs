import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pack, packageManager, runPackageManager } from './package-manager.mjs';
const folder = mkdtempSync(join(tmpdir(), 'strong-password-consumer-'));
try {
  const packed = pack(['--pack-destination', folder]);
  writeFileSync(join(folder, 'package.json'), '{"private":true}');
  const archive = resolve(folder, packed.filename);
  const args = packageManager === 'pnpm'
    ? ['add', '--ignore-scripts', '--store-dir', join(folder, 'store'), archive]
    : ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', join(folder, 'cache'), archive];
  runPackageManager(args, {cwd: folder});
  for (const format of ['module', 'commonjs']) {
    const load = format === 'module'
      ? "import * as api from '@coder-safal/strong-password';"
      : "const api = require('@coder-safal/strong-password');";
    execFileSync(process.execPath, [`--input-type=${format}`, '-e', `${load}
      if(api.generatePassword().length !== 24) throw new Error('Password failed');
      if(api.generatePassphrase().split('-').length !== 10) throw new Error('Passphrase failed');
      if(api.generateRandomString({characters:'x',length:3}) !== 'xxx') throw new Error('Random string failed');
      if(api.estimatePasswordStrength('').estimatedBits !== 0) throw new Error('Estimator failed');
    `], {cwd: folder});
  }
  // Internal modules must not be reachable through the package exports.
  for (const format of ['module', 'commonjs']) {
    const load = format === 'module'
      ? "await import('@coder-safal/strong-password/dist/esm/random.js')"
      : "require('@coder-safal/strong-password/dist/cjs/random.js')";
    execFileSync(process.execPath, [`--input-type=${format}`, '-e', `
      try { ${load}; } catch (error) { if (error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') process.exit(0); throw error; }
      throw new Error('Internal module is exposed');
    `], {cwd: folder});
  }
  // The shipped declarations must type-check for both ESM and CommonJS TypeScript consumers.
  const typescript = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const snippet = `import { generatePassword, generatePassphrase, generateRandomString, estimatePasswordStrength,
  type PasswordOptions, type PassphraseOptions, type RandomStringOptions, type PasswordStrength, type StrengthCategory } from '@coder-safal/strong-password';
const policy: PasswordOptions = {length: 32, excludeAmbiguous: true, requiredCharacterGroups: 4};
const phrase: PassphraseOptions = {words: 8, separator: '.', wordList: ['a', 'b']};
const token: RandomStringOptions = {characters: 'abc'};
const result: PasswordStrength = estimatePasswordStrength(generatePassword(policy));
const category: StrengthCategory = result.category;
const values: string[] = [generatePassphrase(phrase), generateRandomString(token), category];
void values;
// @ts-expect-error characters is required for random strings
generateRandomString({length: 4});
`;
  for (const extension of ['mts', 'cts']) {
    const file = join(folder, `consumer.${extension}`);
    writeFileSync(file, snippet);
    execFileSync(process.execPath, [typescript, '--noEmit', '--strict', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--target', 'ES2022', file], {cwd: folder, stdio: 'inherit'});
  }
  console.log(`Packed package installed with ${packageManager} and verified in an isolated ESM/CommonJS JavaScript and TypeScript consumer.`);
} finally {
  rmSync(folder, {recursive: true, force: true});
}
