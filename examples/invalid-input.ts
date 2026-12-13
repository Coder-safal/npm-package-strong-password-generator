import { generatePassword, generateRandomString } from '../src/index.js';
// Invalid or impossible options throw; no weaker or partial value is ever returned.
const attempts: Array<() => string> = [
  () => generatePassword({length: 0}),
  () => generatePassword({uppercase: false, lowercase: false, numbers: false, symbols: false}),
  () => generateRandomString({characters: ''}),
];
for (const attempt of attempts) {
  try {
    attempt();
    throw new Error('Expected invalid options to throw');
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
  }
}
