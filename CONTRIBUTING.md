# Contributing

Thanks for helping improve International Business.

## Development setup

Requirements: Node.js 18 or newer. There are no npm dependencies and no build step.

```bash
git clone <your-fork-url>
cd international-business
npm start              # http://localhost:8030
npm test               # engine rule suite
```

Optional browser tests use Python 3 and Playwright:

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/selfplay.py
```

## Guidelines

- Keep the server authoritative: all rules and validation belong in `server/engine.js`.
- Keep the engine deterministic. Dice and randomness are injected so tests can reproduce games.
- Match the existing style: plain JavaScript, no build step, no runtime dependencies.
- Add or update assertions in `tests/engine-rules.js` for every rule change.
- Update `GAME_SPEC.md` when a rule decision changes.
- Never commit saved games (`data/saves/`), tokens, or other local runtime data.

## Pull requests

1. Fork the repository and create a topic branch.
2. Run `npm test`. For protocol changes, also start the server and run `npm run test:smoke`.
3. Describe the rule or behavior changed and link any relevant specification section.
