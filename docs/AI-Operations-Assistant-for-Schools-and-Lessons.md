# AI Operations Assistant for Schools and Lessons

Technical-Functional Specification and Product Architecture (Tennis Vertical & Multi-Sector)

## 1. Executive Summary and Product Vision

### 1.1 Objective

The project defines the development of a B2B Micro-SaaS platform natively designed with a "WhatsApp-first" approach, aimed at independent coaches, sports academies and clubs (tennis, padel, pilates, yoga, music and language schools). The system automates the entire operational cycle of student management, schedule confirmations, last-minute filling of free courts and rain rescheduling directly through two-way WhatsApp conversations, eliminating the friction of downloading third-party applications.

### 1.2 Value Proposition

The platform solves the structural inefficiencies related to the fragmentation of manual communication:

- Elimination of revenue lost to late cancellations through auction/rapid-notification engines (Slot Recovery).
- Removal of manual coordination overhead (up to 6-10 hours/week per operator).
- Optimization of technical progression through AI-driven dynamic group homogenization.
- Reduced friction for the end user: zero-friction interface accessible through native instant messaging.

## 2. Problem Analysis and Target Customer

### 2.1 Current Pain Points

- No-shows and late cancellations: uncovered time slots communicated with short notice, resulting in an unrecoverable opportunity cost for the instructor or the facility.
- Asymmetric communication friction: The organizational burden constantly falls on the instructor (confirmation requests, make-up session management, payment reminders).
- Inhomogeneous group courses: Technical levels not aligned within the same group, leading to a loss of teaching quality and student churn.
- Chaotic weather emergency management: Outdoor or uncovered facilities forced to send manual communications to dozens of students simultaneously in the event of rain or unplayable courts.

### 2.2 Customer Segmentation (Buyer Persona)

| Segment | Operational Profile | Primary Need | Perceived Economic Value |
| --- | --- | --- | --- |
| Independent Coach / Small Academy | Self-employed professional, manages 30-80 students across 1-2 facilities | Timely recovery of empty slots and an end to endless WhatsApp chats | Direct: immediate recovery of the hourly fee (30-50 €/hour) |
| Sports Club / Facility Manager | Center with 4-15 courts, group lessons, court rental and multiple instructors | Court coordination, weather emergency management and credit/package control | Structural: reduced front-desk workload and optimized court utilization |

### 2.3 Strategy: "Vertical First, Horizontal Later"

The platform adopts a layered architecture to ensure cross-sector scalability:

- Agnostic Core Engine: Time availability engine, quota management, scheduled messaging dispatch, credit management, transactions and webhooks.
- Domain Configuration (Logic Plugins): Business rules specific to each domain, injected at runtime. For Tennis/Padel: weather conditions, surface type, FITP rankings; for Music Schools: instrument type, capacity of soundproofed rooms; for Pilates: equipment capacity (Reformer).

## 3. Functional Requirements

### 3.1 Module 1: Lesson Management and Slot Recovery via WhatsApp

Automatic Reminder Flow: Scheduled dispatch at T-24h (configurable) with an interactive WhatsApp template containing quick-action buttons: [Confirm] and [Cancel].

Slot Recovery Engine:

- When [Cancel] is selected, the system frees the slot and marks the session as vacant.
- Instant database query to identify eligible students on the waiting list (filtered by compatible technical level, attendance history and time preference).
- Asynchronous dispatch of the recovery offer (First-Come, First-Served mode with a cascading timeout).
- Upon confirmation by the first candidate, atomic locking of the slot, notification issued to the coach and automatic crediting of the token/lesson to the original student (according to the established cancellation policies).

### 3.2 Module 2: Intelligent Group Leveling and Student Profiling

Conversational Onboarding: Assessment of the student's level through a guided WhatsApp flow or a mobile micro-form. Structured data collection: years of practice, desired weekly frequency, hand/style preferences, time constraints.

Dynamic Scoring Algorithm: Assignment of a normalized score (e.g. 1.0 - 5.0).

Continuous Calibration (Post-Session Feedback): At the end of each session, the coach receives a quick-choice micro-survey (average duration < 10 seconds) for each student: [Too easy] - [Appropriate] - [Too advanced]. The algorithm progressively recalibrates the level index to optimize the composition of future groups.

### 3.3 Module 3: Resource and Court Management, and Weather Button

Mobile-First Web Booking: Lightweight portal to view and book single or recurring sessions without a store-native account.

"Bad Weather / Unplayable Court" Button:

- The manager activates the alert by setting the critical time window (e.g. 15:00 - 19:00).
- Atomic cancellation of all sessions scheduled within the selected time window.
- Automatic WhatsApp broadcast with a standardized informational message to the affected students.
- Automatic generation of a recovery voucher/credit on the user's profile, excluding the hourly charge.

### 3.4 Module 4: Coach / Administrator Dashboard

Calendar Planner: Unified view by day/week/operator with session status display (Confirmed, Pending, Cancelled, Recovered).

Registry & Credit Wallet: Student list, purchased hour-package balance, attendance rate and cancellation history.

Operational Effectiveness Metric: KPI visible on the dashboard indicating: "Empty slots saved this month" and the related economic value (€).

## 4. Technical Architecture and Recommended Stack

### 4.1 Architectural Principle

The system implements a Modular Monolith architecture based on Clean Architecture principles, designed for separation into isolated microservices for high-intensity channels (e.g. WhatsApp queue broker).

```
                      +-------------------------------+
                      |   WhatsApp Cloud API (Meta)   |
                      +---------------+---------------+
                                      | Webhooks
                                      v
+------------------+       +---------------------+       +--------------------+
|  Dashboard Web   | ----> |  API Gateway / App  | <---> | LLM Agent Service  |
| (React/Next.js)  | <---- | (Node.js / ASP.NET) |       | (Tool Calling)     |
+------------------+       +----------+----------+       +--------------------+
                                      |
                      +---------------+---------------+
                      |                               |
                      v                               v
             +-----------------+             +-----------------+
             |   PostgreSQL    |             |  Redis (Queues  |
             | (ACID / Locks)  |             |  & Schedulers)  |
             +-----------------+             +-----------------+
```

### 4.2 Main Components and Technology Stack

| Layer | Component | Technology Choice | Technical Rationale |
| --- | --- | --- | --- |
| Conversational Channel | WhatsApp Gateway | WhatsApp Business Cloud API (Meta) | Direct official integration, no ban risk, interactive template support |
| Backend Framework | Core Engine | Node.js (TypeScript) / NestJS or .NET 8 | Strong typing, non-blocking I/O scalability, maintainability |
| Relational Database | Data Persistence | PostgreSQL | Strict ACID support, transaction isolation and relational queries |
| Queues and Scheduled Jobs | Caching & Task Runner | Redis + BullMQ (or Hangfire) | Reliable execution of timers (T-24h), weather broadcast queues, rate-limiting |
| AI Orchestration | Intelligent Assistant | LLM engine with deterministic Tool Calling | Natural language understanding isolated from business logic |
| Web Interface | Dashboard & Mobile View | Next.js / Tailwind CSS | Reactive rendering, reduced load times, cross-platform compatibility |

### 4.3 Edge Case, Concurrency and Security Management

Concurrency Prevention (Race Conditions): In rapid-auction slot recovery, the backend applies Pessimistic Locking mechanisms on the lesson record within a serializable PostgreSQL transaction:

- The first user to send the confirmation acquires the exclusive lock, updates the status to BOOKED and closes the transaction.
- Subsequent queued requests detect the occupied session and immediately receive a managed response: "Sorry, the slot has just been assigned. You will remain at the top of the list for the next availability."

WhatsApp Policy Compliance: Strict adoption of registered and pre-approved Templates for proactive outbound messages (outside the standard 24-hour window). Reactive customer-care sessions for free-text messages are opened only following student interaction.

GDPR and Multi-Tenant Security: Logical isolation per individual coach/club (tenant_id on all tables or separate schemas). Explicit consent collected on the first WhatsApp message (opt-in with timestamp storage). Encryption of sensitive data at rest (AES-256) and in transit (TLS 1.3).

### 4.4 Infrastructure Orchestration

The entire infrastructure (database, Redis and related services) should be orchestrated with Docker Compose.

## 5. Business Model, Pricing and Key Metrics (KPI)

### 5.1 B2B Pricing Structure (Subscription SaaS)

| Parameter | Solo Coach Plan | School / Club Plan |
| --- | --- | --- |
| Base Fee | 29 - 39 € / month | 89 - 129 € / month |
| Student Target | Up to 60 active students | Up to 300 active students (including multi-coach accounts) |
| Included Features | T-24h reminders, Slot Recovery, basic leveling | Unlimited court resources, Weather Emergency Button, Staff Roles |
| WhatsApp Volume | Up to 400 conversation messages included | Up to 2,000 conversation messages included |
| Overage | Meta API live cost + 15% markup | Meta API live cost + 10% markup |

### 5.2 Return on Investment (ROI for the Customer)

Average lesson hourly value: 35.00 €/hour.

Estimated loss without the platform: 3-5 lessons/month lost to last-minute cancellations = 105.00 € - 175.00 €/month.

Minimum recovery through the algorithm: By recovering even just 2 out of 5 cancelled sessions, the professional generates an extra net revenue of 70.00 €/month, more than covering the cost of the monthly plan (positive ROI from the first month of adoption).

### 5.3 Validation and Product Performance KPIs

- Slot Recovery Rate: Percentage of empty slots successfully reassigned (> 60% operational target).
- Average Reminder Confirmation Time: Median time elapsed between message dispatch and user confirmation.
- Administrative Time Saved: Total estimated hours of manual management removed from the operator/week.
- Monthly Churn Rate: Retention target < 3.5% on a monthly basis.

## 6. Operational Release Roadmap (12 Weeks)

### 6.1 Time Breakdown of Development Phases

| Week | Phase | Key Activities | Functional Deliverable |
| --- | --- | --- | --- |
| W1 - W2 | Phase 1: Discovery & Validation | Structured interviews with 10 coaches and 3 club managers. Manual concierge test on 1 real coach. | Mapping of cancellation flows, permission matrix and validation of willingness to pay. |
| W3 - W6 | Phase 2: Core MVP Development | Meta Business Manager registration, WhatsApp Webhook setup, Core Monolith API, DB transactions with locking. | Interactive T-24h reminder and basic Slot Recovery logic (cascading dispatch on cancellation). |
| W7 - W9 | Phase 3: Controlled Pilot | Beta rollout to 3 selected professionals. Monitoring of race conditions, WhatsApp response latency testing. | Optimization of filling algorithms, refinement of error messages and mitigation of false positives. |
| W10 - W12 | Phase 4: Advanced Modules & Launch | Implementation of the Weather Emergency module, dynamic student scoring, release of the ROI Metrics Dashboard. | Onboarding of the first 20 paying customers in the Tennis/Padel niche and validation of unit economics. |
