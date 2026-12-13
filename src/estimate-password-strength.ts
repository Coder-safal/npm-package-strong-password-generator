import type { PasswordStrength } from './types.js';
import { MAX_LENGTH, string } from './validation.js';
// A deliberately small list of very common password fragments. Each letter also matches
// its usual character substitutions, so "P@ssw0rd" is treated like "password".
const COMMON_WORDS = ['password', 'passwd', 'qwerty', 'asdf', 'zxcv', 'qazwsx', 'letmein', 'welcome',
    'admin', 'login', 'iloveyou', 'secret', 'monkey', 'master', 'trustno1'];
const SUBSTITUTIONS: Readonly<Record<string, string>> = {
    a: 'a@4', e: 'e3', i: 'i1!', l: 'l1', o: 'o0', s: 's$5', t: 't7',
};
const COMMON_PATTERNS = new RegExp(COMMON_WORDS
    .map(word => Array.from(word, char => SUBSTITUTIONS[char] ? `[${SUBSTITUTIONS[char].replace(/[$]/gu, '\\$&')}]` : char).join(''))
    .join('|'), 'giu');
const PATTERN_BITS = 4;
/** Shortest run of consecutive code points ("abc", "321") treated as a sequence. */
const MIN_SEQUENCE = 3;
/** Shortest repeated substring ("Kq9#" ... "Kq9#") treated as a back-reference. */
const MIN_REPEAT = 4;
/** Earlier occurrences examined per position when looking for a repeated substring. */
const MAX_REPEAT_CANDIDATES = 16;
/** Tolerance for floating-point sums when comparing against the naive estimate. */
const EPSILON = 1e-9;
export function estimatePasswordStrength(password: string): PasswordStrength {
    string(password, 'password', MAX_LENGTH * 2);
    const chars = Array.from(password);
    if (chars.length > MAX_LENGTH)
        throw new RangeError('password exceeds maximum code-point length');
    const points = chars.map(char => char.codePointAt(0) ?? 0);
    const unique = new Set(chars).size;
    let size = 0;
    if (/[a-z]/u.test(password))
        size += 26;
    if (/[A-Z]/u.test(password))
        size += 26;
    if (/[0-9]/u.test(password))
        size += 10;
    if (/[^a-zA-Z0-9]/u.test(password))
        size += 33;
    size = Math.max(size, unique);
    const perChar = Math.log2(Math.max(1, size));
    const n = chars.length;
    const warnings = ['Heuristic only; does not model dictionary attacks, leaks, or cracking time.'];
    const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
    // A character continuing a run of three or more identical characters adds almost nothing.
    const contributions = chars.map((char, i) => i >= 2 && char === chars[i - 1] && char === chars[i - 2] ? 1 : perChar);
    let repetition = contributions.some(value => value < perChar);
    // Replaces the bits of chars[start, end) with a fixed cost when that cost is lower.
    const cap = (start: number, end: number, cost: number): boolean => {
        if (sum(contributions.slice(start, end)) <= cost + EPSILON)
            return false;
        contributions.fill(0, start, end);
        contributions[start] = cost;
        return true;
    };
    // A common word or keyboard pattern is worth a small fixed cost instead of its full length,
    // so it weakens only its own part of the password rather than capping the whole score.
    let patterns = false;
    for (const match of password.matchAll(COMMON_PATTERNS)) {
        const start = Array.from(password.slice(0, match.index)).length;
        patterns = cap(start, start + Array.from(match[0]).length, PATTERN_BITS) || patterns;
    }
    if (patterns)
        warnings.push('Contains a common word or sequence.');
    // An ascending or descending run of consecutive code points ("abcdef", "98765") is worth its
    // first character, its direction and its length.
    let sequences = false;
    for (let start = 0; start < n - 1;) {
        const step = (points[start + 1] ?? 0) - (points[start] ?? 0);
        let end = start + 1;
        if (step === 1 || step === -1)
            while (end < n && (points[end] ?? 0) - (points[end - 1] ?? 0) === step)
                end++;
        if (end - start >= MIN_SEQUENCE) {
            const first = contributions[start] ?? 0;
            sequences = cap(start, end, first + 1 + Math.log2(end - start)) || sequences;
            start = end;
        }
        else
            start++;
    }
    if (sequences)
        warnings.push('Contains a run of sequential characters.');
    // A substring that already appeared earlier ("Kq9#x" ... "Kq9#x") is worth a reference to
    // where it started and how long it is, not its full length again.
    let repeats = false;
    const seen = new Map<string, number[]>();
    for (let i = 0; i + MIN_REPEAT <= n;) {
        const key = chars.slice(i, i + MIN_REPEAT).join('');
        const earlier = seen.get(key) ?? [];
        let best = 0;
        for (const j of earlier.slice(-MAX_REPEAT_CANDIDATES)) {
            let length = 0;
            while (i + length < n && j + length < i && chars[i + length] === chars[j + length])
                length++;
            best = Math.max(best, length);
        }
        const advance = best >= MIN_REPEAT ? best : 1;
        for (let k = i; k < i + advance && k + MIN_REPEAT <= n; k++) {
            const gram = chars.slice(k, k + MIN_REPEAT).join('');
            const list = seen.get(gram);
            if (list)
                list.push(k);
            else
                seen.set(gram, [k]);
        }
        if (best >= MIN_REPEAT)
            repeats = cap(i, i + best, Math.log2(i) + Math.log2(best)) || repeats;
        i += advance;
    }
    if (repeats)
        warnings.push('Contains a repeated substring.');
    let bits = sum(contributions);
    // A string made of a repeated unit ("abcabcabc") is worth the unit plus the repeat count.
    for (let period = 1; period <= n / 2; period++) {
        if (n % period === 0 && chars.every((char, i) => char === chars[i % period])) {
            const periodic = sum(contributions.slice(0, period)) + Math.log2(n / period);
            if (periodic < bits - EPSILON) {
                bits = periodic;
                repetition = true;
            }
            break;
        }
    }
    // Only flag low diversity when far below what uniform random selection would produce,
    // so long secrets from small alphabets (digits, hex) are not penalized. A low-diversity
    // string is then rated as if drawn from only the characters it actually uses.
    const expectedUnique = size * (1 - (1 - 1 / Math.max(1, size)) ** n);
    if (unique <= 1 || unique < expectedUnique / 3) {
        const diverse = unique <= 1 ? unique * perChar : n * Math.log2(unique);
        if (diverse < bits - EPSILON) {
            bits = diverse;
            repetition = true;
        }
    }
    if (repetition)
        warnings.push('High repetition reduces the estimate.');
    if (chars.length < 12)
        warnings.push('Use a longer independently generated secret.');
    bits = Math.max(0, bits);
    return { category: bits < 28 ? 'very-weak' : bits < 50 ? 'weak' : bits < 80 ? 'moderate' : 'strong',
        length: chars.length, uniqueCharacters: unique, estimatedAlphabetSize: size,
        estimatedBits: Math.round(bits * 100) / 100, warnings };
}
