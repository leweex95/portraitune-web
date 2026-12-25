# Architecture

## Responsibility
Own user-facing interaction and presentation.

## Scope
- Photo ingestion interface.
- Original and enhanced photo comparison.
- Human review and approval.
- Portfolio selection and presentation.

## Boundaries
Consume the versioned local API and canonical contracts from portraitune.
Do not implement provider integrations, image processing,
optimization logic, evaluation algorithms or independent persistence.
The web build is static HTML, CSS and JavaScript; all photo bytes, validation,
optimization state, reviews and portfolio persistence stay in the core.

## Privacy
Do not embed private photographs in builds or repository assets.
Do not expose credentials or private storage paths.

## Principles
Minimal dependencies, reusable components and explicit data contracts.
