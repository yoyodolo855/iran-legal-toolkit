# Persian Writing integration

This directory vendors a subset of `ali2000hos/persian-writing` tag **v1.4.0** (archive prefix `28d61f4`). Fonts, the frequency dictionary and upstream plugin manifests are omitted. This is not a standalone installable plugin. Set `PERSIAN_WORDS` to a local copy of the upstream dictionary for dictionary-based lint and spelling features. The bidi mark is escaped in Python source; tests use synthetic identifiers and a small test-only vocabulary when no external dictionary is configured. It provides Persian style/orthography guidance plus deterministic CLI utilities; it is not an AI rewriting service or an automatically applied legal-text correction engine.

- **Upstream:** https://github.com/ali2000hos/persian-writing
- **Pinned release:** https://github.com/ali2000hos/persian-writing/releases/tag/v1.4.0
- **Upstream source:** [`upstream/`](upstream/)
- **Entry guide:** [`upstream/SKILL.md`](upstream/SKILL.md)
- **License:** MIT for upstream software/docs; see [`upstream/LICENSE`](upstream/LICENSE). Bundled fonts have separate SIL OFL terms, and the word dictionary has its own provenance; do not treat those assets as covered by MIT.

## Usage

Read upstream `SKILL.md` and applicable references before Persian writing or RTL document work. For deterministic checks, call scripts from the vendored directory, for example:

```sh
python3 plugins/persian-writing/upstream/scripts/fa_lint.py --check path/to/persian-text.md
python3 plugins/persian-writing/upstream/scripts/persian_cleanup.py --help
```

`persian_cleanup.py --edit --in draft.md` prints suggestions to stdout unless `--out` is supplied. Avoid the default and minimal cleanup pipelines on legal text: they remove links. Even editorial mode can convert digits. Review a copy/diff first, particularly for legal documents. Do not silently normalize names, figures, statutory/article references, citations, URLs, emails, quotations, or contractual terms. The cleanup utility is not a substitute for legal review or semantic proofreading.

## Updating upstream

Review release notes, source changes, license/asset terms, and tests before updating. Keep upstream files identifiable and locally unmodified where feasible; repository-specific integration belongs outside `upstream/`. After update, run the upstream tests plus repository checks and focused preservation fixtures.
