# Validation report — static site and Persian Writing subset

| Check | Observed outcome |
|---|---|
| python3 -I tools/check.py | Passed in a temporary copy of tracked and non-ignored untracked working files before adding this report. This isolates rebuilds from local archives. Earlier in-place runs failed on local Graphify and design-skill output and initial vendor files. No scanner rules were weakened. |
| python3 -I tools/audit_citations.py | 1,170 checked, zero missing. Does not establish legal accuracy or currency. |
| python3 -m unittest discover -s plugins/persian-writing/upstream/tests | 22 passed, 2 DOCX tests skipped because python-docx was unavailable. The original full archive also reported 22 passed and 2 skipped. |
| python3 -m unittest discover -s plugins/persian-writing/tests | 2 passed: read-only lint invocation and editorial idempotence with protected examples. |
| git diff --check | Passed for tracked changes. |
| Four pre-existing distribution differences | Compared archive entry names, external attributes and decompressed contents against HEAD. All matched; binary files remain modified. |

The standalone vendor subset uses a small test vocabulary for one dictionary-dependent test. A separate run with the original external dictionary also passed with two skips. The production dictionary, fonts and install manifests are not bundled. Default and minimal cleanup removed links in exploratory testing. Use protected editorial mode for review only; it can still change digits and is not a legal identifier preservation guarantee.

Jekyll was not installed. No rendered-site, mobile browser, live deployment, provider, tariff, or document export verification was performed. The four requested web modules are not implemented by this change.
