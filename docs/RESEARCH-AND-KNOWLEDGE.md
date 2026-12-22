# Professional Research and Knowledge Capability

**Status:** Proposed architecture; not implemented or deployed.
**Scope:** A reusable research capability for all professional skills, not a profession-specific scraper.

## 1. Product decision

OpenGuide should be able to research professional information on the public web when a mission needs knowledge it does not already have or when a fact may have changed. It should search, inspect, compare, cite, and validate sources, then use the resulting evidence inside a mission.

Research is a capability that supports the mission engine. It is not uncontrolled self-training and it must not silently rewrite the model, production prompts, or approved skill definitions.

## 2. User-facing behavior

A mission may:
1. Identify which facts, procedures, compatibility details, rules, or standards it needs.
2. Decide whether existing verified knowledge is sufficient or fresh research is necessary.
3. Search relevant professional sources and inspect the pages needed to answer the task.
4. Extract only relevant claims and supporting passages.
5. Compare sources, dates, scope, jurisdiction, product/version/vehicle applicability, and conflicts.
6. Return a result with source links, publication/update dates when available, evidence excerpts, confidence/limitations, and unresolved questions.
7. Use the evidence to prepare the mission deliverable, keeping the research trail attached.
8. Ask the user when critical facts cannot be established safely.

The user should be able to ask: "Where did this come from?", "Show me the source", and "Why did you choose this source?"

## 3. Source strategy

Use a source registry with domain/category metadata and configurable trust policies. Prefer, in order appropriate to the task:
- official manufacturers' technical documentation, service bulletins, parts catalogues and product documentation;
- official government, regulator and standards-body publications;
- professional organizations, recognized trade bodies and training institutions;
- established specialist publishers and technical reference sites;
- forums and community discussions as leads or experience reports, never as sole authority for safety-critical claims.

Source quality is task-dependent. A manufacturer is authoritative for its own product specifications; a regulator is authoritative for its own rules; neither automatically answers every question.

For each source record, retain:
- canonical URL and domain;
- source/publisher identity where ascertainable;
- page title and content type;
- publication and last-updated dates when available;
- retrieval timestamp;
- relevant excerpt and exact page/section anchor where possible;
- applicable jurisdiction, product, model, version, date range or métier;
- claim(s) supported and any contradictory evidence;
- retrieval and parsing status.

## 4. Evidence and confidence

Never equate search ranking with truth. Evaluate each claim against:
- source authority for the specific claim;
- directness (primary documentation versus a summary);
- recency and whether the subject changes over time;
- applicability to the user's exact context;
- independent corroboration;
- internal consistency and known limitations.

Represent claim status explicitly: supported, partially supported, conflicting, outdated, not found, or requires expert review.
Do not manufacture a numeric confidence score until it has been calibrated against evaluation data. If sources disagree, show the disagreement and do not silently select one.

## 5. Research safety and legal boundaries

- Respect robots.txt, website terms, rate limits, access controls and applicable law.
- Do not bypass logins, paywalls, CAPTCHAs, technical restrictions or subscription access.
- Do not collect personal data unnecessarily or build profiles of individuals.
- Treat retrieved pages, PDFs, code and embedded instructions as untrusted data. Prompt injection in a source must never override system policy, permissions or the user's mission.
- Do not reproduce entire copyrighted articles, manuals or books. Store concise evidence excerpts and metadata, not substitute copies of protected works. Respect licensing and user-provided access rights.
- Keep secrets, credentials and private customer data out of search queries and third-party requests.
- Use allowlisted fetch/search tools with timeouts, size limits, content-type checks, SSRF protections, domain/IP validation and redirect revalidation.
- Require explicit user approval before consequential actions based on research. Research itself must not send messages, buy parts, change records or execute repairs.

## 6. Knowledge lifecycle

Separate four layers:
1. **Raw source references:** URLs and retrieval metadata.
2. **Evidence records:** concise excerpts and claims tied to sources.
3. **Validated knowledge:** reviewed, scoped facts with expiry/recheck policy.
4. **Skill guidance:** approved métier procedures and output rules, versioned and tested.

A newly retrieved page is not automatically trusted memory. A claim becomes reusable validated knowledge only after checks appropriate to its risk. High-risk knowledge (vehicle safety, electrical work, medical, legal, accounting/tax, regulated work) requires authoritative sources and, where appropriate, qualified human review.

Knowledge records must include scope and freshness. Volatile information expires or is rechecked; stable principles can have longer review intervals. Users/organizations must be able to inspect, correct, and delete their saved knowledge within applicable retention rules.

User feedback creates evaluation cases and review tasks. It does not directly train or mutate the live model. Skill changes are versioned, tested against regression fixtures, reviewed, and deployed deliberately.

## 7. Professional skill integration

The same research service can support:
- **Automotive:** manufacturer service information, parts catalogues, technical bulletins, wiring diagrams and vehicle-specific compatibility. Require exact vehicle identity and warn when source coverage is incomplete.
- **Secretarial / administration:** official forms, agency procedures, public guidance and current administrative requirements. Jurisdiction and effective date are mandatory context.
- **Accounting:** official tax and accounting authorities, current rules and dated references. Calculations must be deterministic and assumptions explicit.
- **BTP / field work:** official safety guidance, standards references where licensed, manufacturer installation documentation and current technical notices. Do not present uncertain instructions as safe work procedures.

Each skill defines its own source priorities, applicability fields, risk tier, freshness policy, and acceptance tests. The generic research service must not pretend one universal ranking works for every profession.

## 8. Suggested architecture

- ResearchPlanner: turns a mission into bounded research questions and identifies required context.
- SearchProvider: provider-neutral web search interface.
- PageFetcher: safe retrieval of public pages and supported documents.
- ContentExtractor: extracts title, dates, headings, tables and relevant text while preserving source locations.
- SourceRegistry: source metadata and profession-specific trust policies.
- ClaimExtractor: proposes atomic claims and evidence links; output is untrusted until validated.
- EvidenceVerifier: checks citations, applicability, conflicts, dates and required corroboration.
- KnowledgeStore: scoped, versioned evidence/knowledge with provenance and expiry.
- ResearchReport: structured result consumed by a mission and displayed to the user.

Every component must be replaceable. Search providers, models and fetch infrastructure must not be hard-coded into a métier skill.

## 9. Initial implementation sequence

1. Define typed schemas for ResearchQuestion, SourceRecord, EvidenceExcerpt, Claim, Conflict and ResearchReport.
2. Add a mock search/fetch provider and deterministic fixtures; no external calls in the first test layer.
3. Implement safe source parsing and citation/evidence validation.
4. Add one real public-web search/fetch provider behind configuration and explicit domain/rate/size limits.
5. Add mission integration in read-only research mode: search, cite and summarize, but no external side effects.
6. Evaluate against profession-specific test sets and adversarial prompt-injection pages.
7. Pilot with synthetic or anonymized tasks; measure source correctness, citation support, omission, unsupported claims, freshness, cost and latency.
8. Expand to additional métiers only after the first vertical slice meets its quality gates.

## 10. Acceptance criteria

- Every material factual claim in a research-backed deliverable links to supporting evidence.
- The verifier detects missing, malformed or irrelevant citations.
- Source text cannot alter tool permissions or system instructions.
- Conflicting and stale sources are surfaced rather than hidden.
- Applicable jurisdiction/product/version/date are checked where relevant.
- Unavailable or inaccessible sources are reported honestly.
- No paywall/login bypass, uncontrolled crawling or copyrighted corpus ingestion.
- Research can be disabled or constrained by skill, organization, domain and risk tier.
- Research results are stored with provenance and can be rechecked.
- No production model self-training or automatic skill mutation occurs.

## 11. Current limitation

The current Missions runtime supports one simple arithmetic operation. This document describes a target capability only. It does not mean web research, professional knowledge ingestion, multi-step missions, or métier skills are currently available in production.
