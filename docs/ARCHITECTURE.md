# Architecture and product boundaries

## Current architecture

```text
plugins/iran-legal-toolkit/skills/  (authoritative legal and agent guidance)
                 │
                 ├── tools/check.py, audit_citations.py
                 ├── tools/build_portable.py ──> portable/
                 ├── tools/build_dist.py ──────> dist/
                 └── tools/build_web_data.py ──> docs/data/
                                              │
                                      Jekyll static site (docs/)
                                      GitHub Pages (configured externally)

MCP server: plugins/iran-legal-toolkit/mcp/server.py
AI use today: user's chosen external compatible agent; no hosted provider backend found.
```

Generated directories must be rebuilt from source and not edited as authoritative inputs. The static site can serve public files but cannot safely protect secrets, authenticate administrators, enforce private quotas, or conceal provider keys.

## Target architecture (incremental, not yet implemented)

- **Presentation:** Jekyll/static HTML first, with semantic server/prerendered markup, RTL-aware components and accessible controls. Preserve existing URLs and documentation. Interactive modules enhance static content rather than being the only rendering path.
- **Legal-content pipeline:** keep existing skills as the source of truth; version derived data/artifacts and retain provenance, citations, effective dates and reproducible checks.
- **Persian text tools:** isolate upstream Persian Writing under a clearly attributed third-party directory and expose only reviewed, deterministic operations through a wrapper. Protect code blocks, URLs, email, numbers, citations and legal identifiers; show proposed edits before apply. No silent legal-meaning changes.
- **Plugin catalog:** derive compatibility and download entries from actual manifests/releases; validate artifact links and checksums. No renamed/invented artifacts.
- **Calculator:** independent rule registry/engine with source, effective date, formula, inputs, assumptions and verification state. Never infer current official rates from stale documentation.
- **Document editor:** select and pin a maintained editor only after framework/browser/export compatibility review; local draft persistence requires clear privacy behavior. DOCX/PDF import/export remains unclaimed until tested.
- **AI services (future backend required):** provider-neutral adapters behind a server-side API; secrets in backend environment, explicit provider disclosure/consent, rate limits, quotas, logging minimization, normalized errors and supported streaming. Static client keys are prohibited.
- **Analytics/admin:** external analytics abstraction with data minimization; protected reports require server-side authorization. No analytics content may include conversations or legal-document text.

## Four product areas (requested target, not current features)

1. AI chat: provider registry/adapters, model availability, retrieval over verified public legal material, explicit source citations and uncertainty; requires provider/API/terms and backend design.
2. Cost calculator: versioned, legally sourced calculation rules; output includes formula, assumptions and verification date.
3. Document editor: rich-text editing and reviewed Persian-writing transformations; never mutate material legal identifiers silently.
4. Plugin discovery: environment-aware catalog based on actual supported package formats and verified release assets.

These are target modules only. Their availability must be stated accurately until code, tests and deployment exist.
