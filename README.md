# Portraitune Web

User-facing photo review and portfolio interface.

## Development

Read AGENTS.md before making changes.
See docs/ARCHITECTURE.md for repository boundaries.

Requires Node.js 22+, npm, Python 3.12+, uv and the core checkout at the
compatible revision pinned by `.github/workflows/ci.yml`.

```powershell
npm ci
npm run dev
```

In a second terminal, start the `portraitune` core API with `uv run portraitune
serve` from the core checkout. The web server binds to loopback at port 4173;
the core API binds to loopback at port 8765. Photos and run state are kept by
the core outside both repositories. Your browser may ask permission for this
local page to connect to the loopback API; allow it only when you started the
local core yourself.

```powershell
npm run build
npm run test:unit
$env:PORTRAITUNE_CORE_DIR = "C:\path\to\portraitune"
npx playwright install chromium
npm run test:browser
```

The browser suite starts the core's deterministic fixture API, not live
providers. It exercises upload, human review, acceptance, portfolio ordering,
and selection persistence. The evaluation workflow also submits pinned
benchmark options, keeps automated assessments hidden until independent human
labels are saved, supports reviewer-specific resume, and records randomized
blind preferences. These UI tests use mocked responses and are not empirical
human judgments. Paid inference remains disabled.
