# Project audit

**Audit scope:** repository source/configuration and working-tree state, checked before product changes. Generated distributions were already modified in the working tree; those changes were preserved and not overwritten. Audit date: 2026-12-17.

## Product and architecture

This repository is an Iranian legal-information and AI-agent toolkit, not a full-stack web application. The primary source of truth is `plugins/iran-legal-toolkit/skills/`. `tools/` builds/checks generated `portable/`, `dist/`, and browser-facing `docs/data/` outputs. The public site in `docs/` is a Jekyll/GitHub Pages documentation site (Persian, RTL), with a single shared layout and stylesheet. Python 3 scripts provide build, lookup and audit functions. No frontend framework/package manifest or application backend was found in the inspected root.

## Existing capability inventory

| Capability | Audit finding | Evidence / boundary |
|---|---|---|
| Legal knowledge | Present | Topic skills, official/source-attributed law texts and rulings, reference materials. This audit does not independently validate every legal proposition or currency. |
| Legal AI guidance | Present | Skills and portable packages instruct compatible AI agents; this is not a hosted AI service. |
| Law/ruling lookup | Present | `find_article.py`, `find_ruling.py`, and MCP tooling. |
| MCP integration | Present in source | `plugins/iran-legal-toolkit/mcp/server.py` and README; target-client runtime compatibility not tested here. |
| Static browser data | Present | `tools/build_web_data.py` creates `docs/data/` JSON. |
| Website | Present | Jekyll docs pages: index, start, examples, FAQ; shared RTL layout and stylesheet. |
| Browser AI chat | Planned, not implemented | `docs/CHATBOX-PLAN.md` describes providers/RAG and lists chat page/client files as future work. |
| Legal fee calculators | No standalone UI/engine found | Legal fee content and legal examples exist; no dedicated web calculator found. |
| Rich document editor | Not found | Drafting guidance/templates exist; no browser editor or DOCX/PDF editor found. |
| Plugin discovery marketplace | Not found | Download artifacts and install docs exist; no interactive marketplace found. |
| Tests / validation | Present | `tools/check.py`, `tools/audit_citations.py`, evaluation data, and CI workflow. Tests were not assumed to have passed merely from source inspection. |
| CI | Present | `.github/workflows/check.yml` runs Python 3.12 and `python3 -I tools/check.py` on push/PR. |
| Pages deployment | Not confirmed | Jekyll configuration exists; no Pages deployment workflow was found in `.github/workflows/`. Repository Pages settings/live deployment were not accessible for verification. |
| SEO | Basic | Jekyll config contains title, description, language and repository URL. Existing layout has title/description and viewport; sitemap/canonical/OG/structured data were absent from inspected layout/config. |
| Analytics/admin | Not found | No real analytics adapter or protected dashboard found. Static frontend alone cannot securely provide a privileged dashboard. |
| Secrets/backend | None inspected as deployed | No backend/service configuration found. A GitHub Pages-only site cannot safely hold provider secrets or provide server-side auth/rate limits. |

## Working-tree and safety notes

Before this audit, four generated artifacts were already modified: `dist/iran-legal-toolkit-skill-lite.zip`, `dist/iran-legal-toolkit-skill.zip`, `dist/iran-legal-toolkit.plugin`, and `dist/laws.zip`. They are treated as pre-existing user changes and must not be reset or replaced without explicit review. `.agents/` contains locally installed design-skill material; it is locally excluded from Git and is not product source. `graphify-out/` is generated analysis output and is excluded locally.

## Risks and decision boundaries

- Do not describe a planned chat, editor, calculator or marketplace as implemented.
- Do not add model-provider claims, tariffs, statistics or integrations without verifiable service/API evidence.
- An SPA-only rewrite would risk accessibility, crawler visibility and GitHub Pages compatibility; preserve Jekyll and progressively improve semantic/static HTML unless a separately approved migration is justified.
- Persian Writing upstream contains code, scripts, references, a large dictionary, and bundled fonts with distinct licenses. A small documentation-only copy is not equivalent to a working integration; upstream must be inspected and tests run before claiming completion.
- External providers (AI, analytics, Behnevis) require current documentation and often credentials/terms review before implementation.
- All legal text and estimates need source and effective-date discipline; this engineering audit is not legal validation.
