# Reserve: Development Direction and Portfolio Roadmap

## Status

Exploratory development direction and portfolio roadmap.

**Not** an accepted implementation roadmap.  
**Does not** authorise implementation, establish architectural contracts, or replace the living system model, accepted product briefs, or implementation plans.

Related governing artefacts (when present):

- Living system model: `docs/architecture/system-model.md`
- Product briefs: `docs/briefs/`
- Plans and closeouts: `docs/plans/`, `docs/closeouts/`
- Investigations: `docs/investigations/`

Supersedes the earlier exploratory note previously held at `docs/direction/development-direction.md`.

---

## Project purpose

Reserve originated as an employer-informed engineering portfolio project, inspired by the technical requirements and product context of a Senior Software Engineer position at Flicket.

Its purpose is to develop and demonstrate transferable engineering knowledge through a functioning, progressively evolving event reservation system.

Reserve should demonstrate five complementary dimensions of engineering competence:

1. **Product thinking:** Identifying meaningful opportunities to enhance customer experiences and create business value.
2. **Application engineering:** Building reliable application behaviour and transactional business logic.
3. **Infrastructure engineering:** Understanding distributed systems, cloud infrastructure and managed services.
4. **AI engineering:** Designing grounded, reliable AI-assisted capabilities.
5. **Engineering assurance:** Establishing confidence through architectural invariants, automated testing and selective formal verification.

Reserve is a local-first, AWS-oriented reservation system and engineering portfolio project. It prioritises genuine application behaviour, architectural integrity, reproducibility and demonstrable engineering evidence over commercial product completeness.

Reserve is **not** intended to become a commercial ticketing platform or a competitor to Flicket.

---

## Current foundation

The following capabilities are **implemented in the repository** and supported by automated verification and/or accepted closeouts. They form a stable MVP + VIP foundation for incremental development.

### Implemented and verified

- Three-stage ticket booking experience (choose event → booking conditions → outcome), with optional expandable engineering evidence.
- Authoritative PostgreSQL inventory as operational truth.
- Transactional, all-or-nothing reservation allocation (`SELECT … FOR UPDATE`, committed allocation or authoritative rejection).
- Genuine concurrent reservation demand (interactive request + generated competitors as independent HTTP reservation requests).
- Configurable demand and concurrency, with resource-protection limits independent of inventory.
- Support for oversubscribed demand; scarcity resolved by allocation, not by blocking experiments.
- Standard non-preferential booking (shuffle + concurrent admission).
- Optional VIP-first booking through orchestration sequencing (interactive allocation completes before competitors are admitted).
- Persisted experiment conditions and booking policy on experiment runs (historical runs without policy treated as `standard`).
- Inventory reconciliation and engineering evidence derived from executed runs and PostgreSQL state.
- Automated verification of core engineering guarantees (`npm test` against the isolated PostgreSQL test database; `npm run typecheck`).
- Selective formal verification of a finite allocation model (`npm run verify:allocation`).
- Reproducible local application infrastructure: Compose `web`, PostgreSQL and one-shot initialisation, plus the retained host Vite and API development path.
- Distributed application execution: two identical Compose API instances, nginx passive distribution, exclusive PostgreSQL admission, and explicit human restoration.

### Documented intentions (not yet implemented as product capabilities)

Examples that appear in briefs, system-model longer direction, or this roadmap—but are **not** present as verified application features:

- Temporary holds, expiry, simulated payments, messaging workers.
- AWS SDK integrations, service emulation, or CDK-defined AWS infrastructure.
- AI-assisted travel insights or organiser information preview.
- Browser-hosted static portfolio preview app or recorded demo gallery as a shipped product surface.

### Educational process

An educational review of the existing implementation is a separate, ongoing activity and should remain separate from feature development. Educational reviews may inform future decisions but do not automatically initiate implementation work.

---

## Seven areas of development direction

These areas are complementary directions of exploration, not scheduled deliverables. Order, depth and relevance may evolve.

### 1. Transactional reservation foundation

Preserve and extend the existing transactional reservation system and its engineering guarantees.

Explore: PostgreSQL, relational data modelling, transactions, locking, concurrency, business policies over shared allocation mechanisms, inventory reconciliation, operational honesty, and automated verification.

The foundational capability is established. Subsequent work should preserve and, where appropriate, extend its guarantees.

### 2. Reproducible infrastructure

The local reproducible application environment is implemented: separate frontend, API and PostgreSQL services, retained host development, and local-first execution without external accounts, API credentials or paid services for the default portfolio path.

Further exploration in this area, if pursued later, would remain subject to the established workflow. This document does not extend that completed capability into cloud deployment.

### 3. Distributed application execution

Implemented for the accepted local demonstration: two API instances, shared PostgreSQL authority, nginx passive distribution, independent HTTP reservation requests, exclusive demonstration admission, and explicit human restoration.

Further work in this area, including retries, idempotency, durable recovery, active load balancing, and production failure handling, remains proposed.

### 4. Reservation lifecycle and reliability

Explore temporary inventory holds, expiry, explicit state transitions, simulated payments, idempotency, retries, partial failures, recovery and reconciliation.

Introduce these where they provide meaningful engineering learning rather than commercial product completeness.

### 5. AWS-compatible service integration

Explore AWS SDK integration, messaging, asynchronous workers, dead-letter queues, scheduled operations, event-driven processing, local service emulation, and reliable coordination between database operations and asynchronous work.

Introduce technologies in response to genuine application requirements. Prefer genuine application behaviour with substitutable infrastructure over simulated application outcomes. Evaluate emulator suitability and limitations before adoption.

### 6. AWS infrastructure correspondence

Establish a meaningful relationship between Reserve’s local architecture and potential AWS deployment architecture.

Candidate technologies include:

- Amazon ECS and Fargate
- Amazon RDS for PostgreSQL
- Application Load Balancers
- Amazon SQS
- Amazon EventBridge
- Amazon CloudWatch
- AWS IAM
- AWS Secrets Manager
- Amazon Bedrock, where appropriate
- AWS CDK and infrastructure as code

Explore how components, infrastructure responsibilities and operational guarantees translate between local and cloud environments.

Distinguish clearly between locally functioning behaviour, emulated services, defined infrastructure and verified AWS deployment.

Actual AWS deployment is optional and remains outside the default local-first development boundary. It requires separate consideration of cost, security, external effects and verification.

### 7. Expanded portfolio experience

Make Reserve’s engineering capabilities accessible, understandable and reproducible.

Explore: interactive demonstrations, engineering experiment controls, genuine outcome and performance evidence, architecture diagrams, documented decisions, reproducible experiments, clear repository documentation, browser-accessible previews, recorded demonstrations, and evidence of verification and development progression.

Portfolio presentation must accurately communicate which capabilities are real, mocked, emulated, simulated or externally verified.

---

## Identified future development opportunities

Candidate opportunities only. **Not** accepted implementation contracts. Subject to investigation, architecture, planning and verification through the established workflow.

### A. AWS-oriented infrastructure

Continue the original AWS learning and implementation direction.

Build genuine application and infrastructure mechanisms locally, with meaningful correspondence to potential AWS services. Explore infrastructure substitution through local services, emulation, configuration and integration boundaries.

Develop towards production-oriented architecture while stopping short of requiring AWS accounts, credentials or live deployment for the default experience.

Distinguish architectural correspondence from verified AWS compatibility.

### B. Selective formal verification

A bounded TLC check of the established transactional allocation model is implemented. Further formal-verification work, if pursued, remains exploratory.

Potential later areas include:

- Formal representation of system states and transitions
- Mathematical expression of architectural invariants
- Model checking and counterexample discovery
- Inventory safety, all-or-nothing allocation, concurrent execution guarantees
- Translation of relevant findings into implementation-level regression and integration tests

Retain formal models and verification evidence in the repository where appropriate.

Clearly distinguish properties verified within a mathematical model from guarantees established through actual implementation testing.

Consider extending formal verification to future consequential capabilities (lifecycle transitions, idempotency, distributed coordination) without attempting to formally verify the entire application.

Purpose: thoughtful engineering assurance, not exhaustive formalisation.

### C. AI-assisted travel insights

#### Product intent

Enhance the standard event booking journey by recognising that securing tickets is not necessarily the end of the customer’s experience. Customers may subsequently consider transportation, accommodation and conditions around the event.

Explore how a small amount of optional information can enable useful personalised assistance following a successful reservation.

This capability should demonstrate **product thinking** as well as **AI engineering**.

#### Proposed experience

Optional field on the booking conditions stage:

**Where are you travelling from?**

After a successful booking, visitors who provide this information could receive personalised travel insights, including:

- Estimated travel duration by car
- Estimated flight duration where applicable
- Weather forecasts around the event date, where available
- Average accommodation prices based on available vacancies near or within the event city

Event metadata, search assumptions and external information requirements remain subject to investigation.

#### Engineering intent

Follow Reserve’s local-first, production-oriented philosophy: build genuine application behaviour up to the external service boundary, including where appropriate:

- Server-side validation
- Enrichment orchestration
- Background job processing
- External provider interfaces
- Structured information retrieval
- Deterministic calculations
- AI prompt construction
- Structured AI response validation
- Enrichment lifecycle and state
- Timeouts, retries and partial failure handling
- Data provenance and freshness
- Cost and resource protection considerations

AI should interpret and communicate **grounded** information rather than invent current travel conditions, forecasts or accommodation prices.

External travel data providers and AI model responses should be substituted through controlled mock adapters in the default portfolio environment. Provider-specific adapters based on documented API contracts may be explored without live credentials.

Do **not** require Google API keys, live AI credentials, paid API subscriptions or external accounts to experience Reserve.

Mock providers should support representative success and controlled failure scenarios.

Travel insight generation must remain independent of reservation success. Enrichment failure must never invalidate a successful booking.

This capability may provide a meaningful use case for AWS-compatible messaging, background workers and AI service integration.

#### Wider commercial potential (context only)

In a real event commerce platform, personalised travel insights could create opportunities for contextually relevant sponsorship and partnerships (airlines, accommodation, parking/rental, local hospitality).

Sponsorship, advertising and commercial partnership systems are **explicitly outside** Reserve’s implementation scope. Retain as product-thinking context only.

### D. Event organiser information and integration preview

#### Product intent

Explore how information generated during a customer booking could provide value to an event organiser or event management platform, demonstrating structured information for downstream business systems.

#### Proposed experience

After a successful booking, an optional expandable section could let visitors inspect information that could be made available to an event organiser, in two modes:

1. Accessible overview of booking information and relevant customer insights
2. JSON view of the same structured information for potential system consumption

Potential fields include event and reservation identifiers, authoritative reservation status, ticket quantities, booking policy, optional travel origin, relevant derived or AI-assisted insights where appropriate, and provenance/availability.

Exact content remains subject to investigation, privacy considerations and accepted data contracts.

#### Engineering intent

Where appropriate, implement genuine server-side information assembly rather than hardcoded JSON or raw frontend state exposure.

Explore: typed data contracts, transformation, schema validation/versioning, data minimisation, privacy-appropriate sharing, provenance, interoperability, and potential API or event-driven integration boundaries.

Distinguish authoritative reservation information from customer-provided information, derived insights, AI-assisted enrichment and mocked provider data.

Overview and JSON views should reflect the same structured information.

Do **not** implement an organiser dashboard, external event management platform, or actual external transmission as part of this capability.

#### Wider business potential (context only)

At scale, appropriately collected and aggregated booking information could support audience geography analysis, event planning, transport arrangements, marketing and partnerships. Context only—not additional implementation requirements.

Treat as an optional portfolio enhancement, particularly if time permits following AI travel insights work.

---

## Shared engineering philosophy

Across AWS infrastructure, AI integration and potential downstream system integration:

**Build the real engineering mechanism. Substitute the external service, not the application behaviour.**

Reserve should aim for production-oriented architectural thinking and implementation practices while remaining locally reproducible.

Clearly distinguish:

- Implemented application behaviour
- Mocked external service behaviour
- Emulated infrastructure
- Simulated business operations
- Defined but unverified external integrations
- Verified production capabilities

Do not imply that a mocked or locally emulated integration has been verified against a live external service.

Introduce complexity in response to identifiable engineering or product problems rather than accumulating technologies for portfolio appearance.

Cross-cutting principles:

- Preserve authoritative application and database behaviour.
- Prefer incremental capability evolution.
- Preserve existing guarantees unless consciously revised.
- Verify engineering claims through appropriate evidence.
- Distinguish application behaviour from infrastructure substitution.
- Maintain a local-first, reproducible development environment.
- Avoid unnecessary commercial product complexity.
- Treat educational understanding as a primary project outcome.

---

## Portfolio narrative

| Capability | Primary competency |
|---|---|
| Transactional reservations | Data integrity and transactional correctness |
| Concurrent demand | Concurrency and resource contention |
| VIP booking | Business policy and orchestration |
| Reproducible infrastructure | Containerisation and environment management |
| Distributed execution | Shared authority and distributed systems |
| AWS infrastructure | Cloud engineering and infrastructure design |
| Formal verification | Engineering assurance and system safety |
| AI travel insights | Product thinking and AI engineering |
| Organiser information preview | Data architecture and system interoperability |
| Engineering evidence | Verification and operational honesty |

These capabilities should form a coherent portfolio story within a single application rather than a collection of unrelated technology demonstrations.

---

## Indicative progression

The current educational review takes priority before further capability development.

A potential subsequent progression is:

1. Selective formal verification of the established reservation system. Implemented.
2. Reproducible application infrastructure. Implemented.
3. Distributed application execution. Implemented. AWS-oriented infrastructure remains proposed.
4. AI-assisted travel insights, potentially driving asynchronous service integration.
5. Optional event organiser information and integration preview.
6. Further reservation lifecycle, reliability and production engineering exploration.
7. Expanded portfolio accessibility and presentation.

This sequence is **indicative only**. Dependencies, educational priorities, feasibility, time and further employer requirements may change the order.

Do **not** treat this sequence as an accepted implementation roadmap.

---

## Development and educational workflow

Continue the established agentic engineering workflow:

**Understand → Classify → Decide → Execute → Prove → Learn.**

Each capability remains subject to appropriate investigation, architectural decisions, planning, implementation and verification.

Retain the single-feature development approach:

- Begin from a stable main branch.
- Allow the agentic workflow to create focused feature branches.
- Complete automated proof and human verification.
- Integrate completed work through GitHub pull requests.
- Establish an updated stable main before beginning the next capability.

Maintain educational learning as a separate, ongoing activity using the actual repository as teaching material.

The educational objective is to understand the mechanisms, reasoning, trade-offs and verification behind the application—not simply to complete development work.

The areas and opportunities in this document do not authorise implementation, establish a fixed sequence, or require every listed technology. Architecture, feasibility, scope, implementation and verification remain subject to the established workflow.

---

## Document boundaries

This document must not:

- Authorise implementation.
- Establish new architectural contracts.
- Replace the living system model.
- Replace accepted product briefs or implementation plans.
- Imply that candidate capabilities already exist.
- Commit to particular providers or technologies before investigation.
- Require implementation of every listed opportunity.

Keep this file as a durable reference for future development decisions without introducing unnecessary process overhead.

---

## Guiding objective

A functioning distributed reservation system, supported by meaningful AWS-oriented infrastructure exploration, grounded AI and data-integration experiments where justified, and accessible engineering evidence—developed and understood through agentic engineering practice and complementary educational review.
