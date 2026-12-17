# Implementation plan

## Constraints and principles

Keep the existing legal-toolkit repository and Jekyll/GitHub Pages deployment model; do not replace it with an unrelated application. Preserve all pre-existing working-tree modifications, especially the four modified files under `dist/`. The repository's own guidance (`AGENTS.md`) makes `plugins/iran-legal-toolkit/skills/` the source of truth and requires `python3 tools/check.py` plus `python3 tools/audit_citations.py` after source changes. Product claims must distinguish implemented capability from plans. No secret-bearing backend can be implemented on GitHub Pages alone.

## Phases

1. **Audit (completed):** document current capabilities, gaps, risks and pre-existing changes in `PROJECT_AUDIT.md`.
2. **Architecture and scope (in progress):** record a realistic current and target architecture in `ARCHITECTURE.md`; this plan sequences features by value and operational prerequisites.
3. **Persian Writing integration (prerequisite):** verify upstream stable tag, MIT license and asset licenses; vendor maintainable upstream source with attribution, isolate integration, run original tests and edge-case tests. Do not silently alter legal citations, URLs, numbers or document structure. Completed only after import and validation.
4. **Incremental website UX:** retain Jekyll and static HTML delivery; improve accessible RTL design/navigation and SEO metadata while preserving existing content routes. Any single-page interaction must retain deep links/history and static crawlable fallback.
5. **Feature implementations:** add separately tested modular components in this order: static plugin catalog/downloads from verified artifacts; calculator only from sourced/versioned tariffs; document editing only after editor/export and Persian-writing strategy are evaluated; AI chat only after current provider terms, API availability, key handling, backend, quotas, privacy and geography are reviewed. Do not expose user keys or imply free access absent verification.
6. **Documentation and release:** update English/Persian project docs, changelog and setup docs to match shipped reality; keep existing release history.
7. **SEO, privacy, security and deployment:** add verifiable crawl metadata and sitemap; assess consent/privacy before analytics; add backend services only with deployment/secret infrastructure explicitly chosen. Preserve Pages deployment and verify artifact output.
8. **Quality gate:** run repo checks, citation audit, upstream test suite, focused functional/accessibility/link checks and a production build where applicable. Write `TEST_REPORT.md` with real results and remaining limitations.

## Immediate deliverables

Create audit/architecture/plan documents first. Then make only low-risk improvements that can be validated in the current static architecture (for example, accurate metadata and clear content positioning). Defer features requiring unresolved credentials, external service agreements, legal rates, or server infrastructure rather than faking implementation.
