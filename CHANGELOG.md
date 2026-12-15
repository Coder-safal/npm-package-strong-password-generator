# Changelog

## Unreleased

- Shorten the README package-name note.

## 0.2.0 — 2026-12-15

- Security: read options only from their own data properties, once each. Previously a polluted `Object.prototype` (for example `length` or `symbols`) could silently weaken generated passwords and passphrases. Passphrase word lists with empty slots are now rejected instead of reading through to `Array.prototype`.
- Fix `estimatePasswordStrength` rating long sequential runs such as `abcdefghijklmnopqrstuvwxyz` as strong; ascending and descending runs of consecutive code points are now counted as first character, direction and length.
- Fix `estimatePasswordStrength` missing common words written with usual substitutions (`P@ssw0rd`), and extend its short common-fragment list.
- Fix `estimatePasswordStrength` counting repeated substrings at full value; a repeat of four or more code points now counts as a short back-reference.
- Fix `estimatePasswordStrength` rating long low-diversity random strings (for example random binary) near zero bits; they are now rated over the characters they use.
- Fix `estimatePasswordStrength` adding the "High repetition" warning for every reduction and for floating-point rounding; each warning now describes a reduction that applied.
- Name the offending option in validation errors.
- Mark the package `sideEffects: false` and add keywords.
- Add a GitHub Actions workflow, exhaustive group-policy tests, random-bound tests and typed consumer checks of the packed tarball.

## 0.1.1 — 2026-11-14

- Fix `estimatePasswordStrength` underrating long random secrets from small alphabets (digits, hex); repetition is now detected from long runs, repeated units and far-below-random diversity.
- Fix `estimatePasswordStrength` capping any password containing a common word or sequence at 20 bits; a match now only reduces the bits of its own characters.
- Relax the Node.js engine requirement from `>=22.23.3` to `>=22.0.0`.

## 0.1.0 — 2026-10-27

- Add cryptographic passwords, random strings, and passphrases.
- Add strict configuration validation, Unicode code-point alphabets, exclusions and required groups.
- Add a documented heuristic strength estimator and dual ESM/CommonJS builds.
