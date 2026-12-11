# Contributing to GW2 Insight

GW2 Insight favors explicit, reviewable code over compressed code. A future maintainer should be
able to understand a function's inputs, decisions, failure cases, and side effects without first
reverse-engineering its formatting.

## Readability guidelines

- Use domain names such as `profile`, `snapshot`, `recipe`, `stock`, and `recommendation` instead
  of single-letter names outside a small callback or mathematical expression.
- Keep game rules in pure functions when practical. Keep database, network, and cookie access at
  clear boundaries around those functions.
- Prefer an early return for invalid or unavailable data. Do not silently turn missing ArenaNet
  data into an empty collection or a completed result.
- Break nested conditions into named intermediate values when the name explains a product rule.
- Document why a non-obvious invariant exists. Do not narrate syntax that is already clear from
  the code.
- Keep SQL close to the function that owns the operation and format multi-clause statements as
  template literals when that makes their shape easier to review.
- Tests should describe the behavior being protected and keep fixtures readable enough to expose
  which input caused the result.

## Before opening a change

```bash
npm run format
npm run format:check
npm test
npm run build
```

`npm run format` applies the repository's shared formatting rules to maintained source and
documentation. Generated builds, runtime data, public assets, and source-backed catalog JSON are
excluded.

For the division of responsibility between the human maintainer and AI-assisted development tools,
see [AI_DISCLOSURES.md](AI_DISCLOSURES.md).
