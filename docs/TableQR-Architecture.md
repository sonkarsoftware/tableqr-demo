# TableQR — backend architecture

Java 21 · Spring Boot 3 · PostgreSQL 16 · one codebase · one database · many restaurants.

> **Scope: TableQR, and nothing else.** Any other product the company builds
> gets its own repository, its own database and its own architecture document.
> The only place another product is mentioned here is section 12, because the URL
> convention has to be settled once for all of them.

This document exists to answer one question: **how do I make it impossible for one
restaurant to see or change another restaurant's data?** Everything else here follows
from that.

## Contents

**Part I · Isolation** — one restaurant can never reach another's data
1. [The rule](#1-the-rule) · 2. [The tenant model](#2-the-tenant-model) ·
3. [Five layers of defence](#3-five-layers-of-defence) ·
4. [Layer 1 — the schema](#4-layer-1--the-schema) ·
5. [Layer 2 — row-level security](#5-layer-2--row-level-security-the-safety-net) ·
6. [Layer 3 — where the tenant comes from](#6-layer-3--where-restaurant_id-comes-from) ·
7. [Layers 4 and 5 — rules and tests](#7-layer-4-and-5--application-rules-and-the-test-that-proves-them) ·
8. [The chain exception](#8-the-exception-a-chain-that-may-look-across-its-own-outlets)

**Part II · People** — who gets in, and what they have paid for
9. [Who signs in, and how](#9-who-signs-in-and-how) ·
10. [Your own role](#10-your-own-role-the-platform-engineer) ·
11. [Features per restaurant](#11-features-you-can-switch-on-per-restaurant)

**Part III · Room to grow** — decide now, build later
12. [Names, domains and URLs](#12-names-domains-and-urls) ·
13. [Another country, without a rewrite](#13-another-country-without-a-rewrite) ·
14. [Performance](#14-performance-and-how-the-guest-experiences-it) ·
15. [Configuration](#15-configuration--every-difference-lives-in-the-database)

**Part IV · Building it** — the implementation itself
16. [The real problems it must survive](#16-the-real-problems-this-has-to-survive) ·
17. [The database, table by table](#17-the-database-table-by-table) ·
18. [The Java side, and CO / VO / DTO](#18-the-java-side--layers-and-the-co--vo--dto-rule) ·
19. [Errors](#19-errors--one-shape-one-handler-a-code-you-can-act-on) ·
20. [The frontend](#20-the-frontend) ·
21. [Running it](#21-running-it--hot-reload-health-monitoring-and-the-audit-trail)

**Part V · Around the edges**
22. [Talking to other systems](#22-talking-to-other-systems-later) ·
23. [What the shared database buys you](#23-what-the-shared-database-buys-you-operationally) ·
24. [Order of work](#24-order-of-work) ·
25. [Checklist for every endpoint](#25-checklist-for-every-new-endpoint)

Most of Part III is **decide now, build later**. What those sections cost you
today is a column and a habit; what they cost retrofitted is every screen and
every report.

---

## The system in one page

### How to read every diagram in this document

One set of colours and one set of shapes, used the same way everywhere. If a
box is amber it is storage, in this diagram and in all the others.

| Colour | Means | Example |
|---|---|---|
| 🟩 **green** | the guest — no account, nothing to sign in to | the phone at the table |
| 🟦 **blue** | the restaurant's own people and screens | counter, kitchen, manager |
| 🟪 **purple** | you — the platform engineer, every action audited | the ops console |
| ⬜ **grey** | the application: your own Java code | controller, service, repository |
| 🟨 **amber** | stored data | PostgreSQL, object storage |
| 🟥 **red** | a point where isolation or access is **enforced** | RLS, tenant context, a feature gate |
| ⬛ **dashed** | not built yet, or a system you do not own | SMS provider, payment provider |

| Shape | Means |
|---|---|
| `( rounded )` | a screen somebody looks at |
| `[ rectangle ]` | a process, a component, a step your code runs |
| `{{ hexagon }}` | a check that can refuse the request |
| `{ diamond }` | a decision with more than one way out |
| `[( cylinder )]` | stored data |
| `[/ slanted /]` | something arriving or leaving — a request, a file, a message |

In the status machines of section 17 the same colours mean: 🟦 the thing is still in
play, 🟩 it ended the way it should, 🟥 it ended badly and a reason was recorded.

### The whole system

```mermaid
flowchart TB
    G(["Guest's phone<br/>no account, no app"])
    S(["Restaurant screens<br/>counter · kitchen · admin"])
    P(["Your console<br/>ops.tableqr.in"])

    CAD["Caddy<br/>TLS · static files · rate limit"]

    subgraph JAR["TableQR — one Spring Boot jar, every restaurant in it"]
      direction TB
      TEN{{"TenantContext · section 6<br/>restaurant_id read from the session,<br/>never from the request"}}
      WEB["web · Controller<br/>CO in, VO out · section 18"]
      SVC["service · business rules<br/>status machines · section 17"]
      REP["data · Repository<br/>every method ends AndRestaurantId · section 7"]
      CROSS["cross-cutting: settings, features,<br/>errors, audit, outbox<br/>sections 11, 15, 19, 21 and 22"]
    end

    DB[("PostgreSQL 16<br/>Row-Level Security<br/>per restaurant · section 5")]
    OBJ[("Object storage + CDN<br/>dish photos, three widths · section 14")]
    EXT["SMS · UPI · printer<br/>each behind an interface · section 13"]

    G -->|"HTTPS · JSON · /api/v1"| CAD
    S -->|"HTTPS · JSON · /api/v1"| CAD
    P -->|"HTTPS · JSON · /api/v1"| CAD
    CAD --> TEN
    TEN --> WEB
    WEB --> SVC
    SVC --> REP
    REP --> DB
    CROSS -.-> SVC
    SVC --> OBJ
    SVC -.-> EXT

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class G guest
    class S staff
    class P plat
    class CAD,WEB,SVC,REP,CROSS app
    class DB,OBJ data
    class TEN guard
    class EXT ext
```

The one thing to take from that picture: **every arrow into the database passes
through `TenantContext` first.** There is no second way in.

### One guest order, from scan to settled

1. The guest scans the card → `tqr.in/t/<22 random chars>` → the token resolves
   to one restaurant and one table (section 6). No account, no app, no sign-in.
2. The server opens a `visit` for that table, or joins the one already open, and
   sets a guest cookie bound to that visit (section 17).
3. The menu is served with an ETag against `restaurant.menu_version`, so the
   second look costs nothing (section 14).
4. The guest sends a **round** — a batch of items — with an idempotency key. The
   price is taken from the menu, never from the request (section 18).
5. The kitchen board picks it up within three seconds, the cook accepts it, marks
   it ready; the counter serves it (section 17's status machine).
6. The counter issues the bill — lines snapshotted at the price ordered, tax as
   rules, payments as rows — and settles it. The visit closes (section 17).
7. Everything that mattered wrote an `audit_log` row and a `domain_event` row in
   the same transaction (sections 21 and 22).

The same seven steps, as they actually happen between the parties:

```mermaid
sequenceDiagram
    autonumber
    actor G as Guest phone
    participant API as TableQR
    participant DB as PostgreSQL
    participant K as Kitchen board
    participant C as Counter

    rect rgb(220, 252, 231)
    Note over G,DB: Arrive — no app, no account, no sign-in
    G->>API: GET /t/8f3kQp2mXr7bN4vLw9ZcTa
    API->>DB: dining_table WHERE qr_token = ?
    DB-->>API: restaurant_id and table_id — the tenant is now fixed
    API->>DB: open a visit, or join the one already open
    API-->>G: visit cookie, and the menu with an ETag
    end

    rect rgb(241, 245, 249)
    Note over G,DB: Order — a round is a batch of items
    G->>API: POST /api/v1/visits/{id}/rounds — with an idempotency key
    API->>API: price read from the menu, never from the request
    API->>DB: round + round_line, stamped with restaurant_id
    API-->>G: the round, with what is unavailable marked
    end

    rect rgb(219, 234, 254)
    Note over K,C: Cook — the board polls every 3 seconds
    K->>API: GET /api/v1/kitchen/board
    API-->>K: the open rounds, oldest first
    K->>API: accept, then ready
    C->>API: served
    end

    rect rgb(254, 243, 199)
    Note over C,DB: Settle — the money part
    C->>API: POST /api/v1/bills — lines, tax rules, round-off
    API->>DB: bill + bill_line + bill_tax_line, prices as ordered
    C->>API: payments — cash, UPI, or both
    API->>DB: visit CLOSED, audit_log and domain_event written
    API-->>C: the invoice
    end
```

### The ten decisions this document makes

| Decision | The choice | Because | Section |
|---|---|---|---|
| How clients are kept apart | one database, `restaurant_id` on every row, PostgreSQL RLS | one codebase, one deploy, and the database refuses a leak rather than trusting the code | 1–8 |
| Where the tenant comes from | the server's own session record, never the request | this is how almost every multi-tenant leak happens | 6 |
| Who may cross restaurants | a chain owner, read-only, within one organisation; and you, audited | the list widens, the policy never switches off | 8, 10 |
| How people sign in | username + password + a one-time code; the guest never signs in at all | a shared PIN cannot tell an audit log who | 9 |
| How clients differ | rows: features, settings, translations — never a branch | one bug fix, one deploy, twenty clients | 11, 15 |
| How the backend is shaped | Controller → Service → Repository, CO in, VO out, DTO between | you can tell what a class is from its name | 18 |
| How failures are read | one response shape, a named error code, a traceId on every line | eight characters on the phone tell you the cause | 19 |
| How the frontend is built | plain HTML/CSS/JS, no build step; Bootstrap on staff screens only | the guest is on 3G and deciding whether this is worth it | 20 |
| How it is run | one jar, one VPS, docker-compose, Caddy, Prometheus | twenty restaurants do not need more, and more is what breaks | 21 |
| What is written down forever | every money action, every setting change, every platform action | "who gave that discount" is a question you must answer | 21 |

### Where it runs

One VPS, one `docker-compose` — Caddy, the jar, PostgreSQL,
Prometheus and Grafana. One instance with a pool of 10–20 connections carries
twenty restaurants comfortably (section 14). Scale is not the problem this architecture
is solving; **isolation, auditability and one codebase are.**

---

## Glossary

The words used in this document mean one thing each. Where the restaurant uses a
different word, that is a translation, not a rename (section 15).

| Word | Means |
|---|---|
| **Organisation** | the company that owns one or more restaurants. The customer |
| **Restaurant** | **the tenant.** Every row of business data belongs to exactly one |
| **Visit** | one party, one sitting, at one table. Opens on a scan, closes on settlement |
| **Round** | one batch of items sent to the kitchen together. A visit has several |
| **Line** | one dish within a round, with the price as it was when ordered |
| **Bill** | an issued invoice against a visit. A visit may have several — a split bill |
| **Business date** | the trading day, with a configurable cut-off, so a 2am close lands on the right day |
| **Tenant context** | the server-side record of which restaurant this request is acting on |
| **CO / VO / DTO** | command object (in), view object (out), data transfer object (between services) |
| **Platform engineer** | you. The one account that can reach every restaurant, audited |
| **Feature** | something a client pays for. On or off |
| **Setting** | how an existing feature behaves for one client. A value or a choice |

---

**PART I · ISOLATION** — one restaurant can never reach another's data

---

## 1. The rule

> Every row of business data belongs to exactly one restaurant.
> The restaurant is decided by the server from who is signed in — **never** from
> anything the browser sends.

If you only remember one line from this document, remember that second sentence.
Almost every multi-tenant data leak in the world is an application that accepted
`restaurant_id` from the client.

---

## 2. The tenant model

Three levels, because you need a controlled exception for a chain:

```mermaid
flowchart TB
    ORG["organisation<br/>Sonkar Kitchen Group<br/>the owner, the brand, the customer"]
    R1["restaurant — Bhadohi<br/>THE TENANT"]
    R2["restaurant — Varanasi<br/>THE TENANT"]
    D1[("tables · dishes · visits<br/>rounds · bills · users<br/>every row carries restaurant_id")]
    D2[("tables · dishes · visits<br/>rounds · bills · users<br/>every row carries restaurant_id")]
    OWN(["The chain's owner<br/>scope = ORGANISATION<br/>reads both, writes to one · section 8"])

    ORG --> R1
    ORG --> R2
    R1 --> D1
    R2 --> D2
    OWN -.->|"read only"| R1
    OWN -.->|"read only"| R2

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class ORG app
    class R1,R2 guard
    class D1,D2 data
    class OWN staff
```

- **`restaurant` is the tenant.** Not the organisation. Every data table carries
  `restaurant_id`, never `organisation_id`.
- **Most clients are an organisation with exactly one restaurant.** That costs you
  nothing and means a chain needs no new code later — just a second row.
- A chain owner who wants to see all his outlets at once is handled in section 8. It is a
  *widening of what he may read*, never a switching-off of the rule.

---

## 3. Five layers of defence

You do not get isolation from one clever trick. You get it by making the same
mistake impossible in five independent places, so that one of them failing is
not a breach.

| # | Layer | Stops |
|---|---|---|
| 1 | Schema: `restaurant_id` on every table, composite foreign keys | Attaching restaurant A's order line to restaurant B's order |
| 2 | PostgreSQL Row-Level Security | A query that forgot its `WHERE` clause |
| 3 | Tenant context from the session only | A client sending someone else's id |
| 4 | Repository signatures that require the tenant | A developer writing `findById` |
| 5 | An automated cross-tenant test suite | All of the above quietly regressing |

Layers 2 and 5 are the ones that actually save you. Do not skip them.

What that looks like when restaurant B tries to switch off a dish belonging to
restaurant A — every red gate below refuses it on its own:

```mermaid
flowchart LR
    REQ[/"PATCH /api/v1/dishes/:id<br/>signed in as restaurant B,<br/>id belongs to restaurant A"/]
    L3{{"Layer 3 · section 6<br/>tenant comes from the session,<br/>never from the request"}}
    L4{{"Layer 4 · section 7<br/>findByIdAndRestaurantId<br/>no bare findById exists"}}
    L1{{"Layer 1 · section 4<br/>composite foreign key<br/>dish_id + restaurant_id"}}
    L2{{"Layer 2 · section 5<br/>RLS: USING + WITH CHECK<br/>fails closed when unset"}}
    OK["The row changes"]
    NO["404 — and as far as B<br/>is concerned the row<br/>never existed"]
    L5["Layer 5 · section 7 — the cross-tenant suite walks every route on every build"]

    REQ --> L3
    L3 --> L4
    L4 --> L1
    L1 --> L2
    L2 --> OK
    L3 -.->|refuses| NO
    L4 -.->|refuses| NO
    L1 -.->|refuses| NO
    L2 -.->|refuses| NO
    L5 -.->|"proves the four above, every build"| L2

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class REQ app
    class L3,L4,L1,L2 guard
    class OK data
    class NO staff
    class L5 app
```

---

## 4. Layer 1 — the schema

### Rules

1. **Every business table has `restaurant_id uuid NOT NULL`.** Including child
   tables like `round_line`, even though you could reach the restaurant through
   its parent. This is deliberate duplication — it is what makes layers 2 and 4
   possible on every table.
2. **Every unique constraint is scoped to the restaurant.** Table number 3 exists
   in every restaurant. `UNIQUE (restaurant_id, number)`, never `UNIQUE (number)`.
3. **Child rows are tied to their parent *and* the tenant by one composite foreign
   key.** This is the important one — it makes a mismatched write fail in the
   database, not in your code.
4. **Money is an integer in paise** (`price_minor bigint`). Never `float` or `double`.
5. **Primary keys are UUIDs**, so an id is never guessable and never collides
   when you merge or export data.

### The composite foreign key trick

```sql
CREATE TABLE round (
  id             uuid PRIMARY KEY,
  restaurant_id  uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  visit_id       uuid NOT NULL,
  no             int  NOT NULL,
  status         text NOT NULL,
  placed_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, restaurant_id)                      -- ← enables the FK below
);

CREATE TABLE round_line (
  id             uuid PRIMARY KEY,
  restaurant_id  uuid NOT NULL,
  round_id       uuid NOT NULL,
  dish_id        uuid NOT NULL,
  qty            int  NOT NULL CHECK (qty > 0),
  unit_price_minor bigint NOT NULL,
  status         text NOT NULL,

  -- the round must belong to the SAME restaurant as this line
  FOREIGN KEY (round_id, restaurant_id)
      REFERENCES round (id, restaurant_id) ON DELETE CASCADE,

  -- so must the dish
  FOREIGN KEY (dish_id, restaurant_id)
      REFERENCES dish (id, restaurant_id)
);
```

Those two tables are cut down to show the pattern — section 17 defines them in full,
and section 17 is the one to build from. What matters here is the shape.

Now, if a bug ever tries to add a line from restaurant B's menu onto restaurant
A's order, **PostgreSQL refuses the insert**. Not a 500 you have to notice in a
log — the write simply cannot happen. Apply this pattern to every parent/child
pair: `visit → round → round_line`, `menu_category → dish → dish_photo`,
`visit → bill`.

### Core tables

```sql
CREATE TABLE organisation (
  id          uuid PRIMARY KEY,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE restaurant (
  id               uuid PRIMARY KEY,
  organisation_id  uuid NOT NULL REFERENCES organisation(id),
  plan_id          uuid REFERENCES plan(id),              -- section 11
  slug             text NOT NULL UNIQUE,                  -- used in URLs
  custom_domain    text UNIQUE,                           -- 'order.spicegarden.in', section 12
  name             text NOT NULL,
  address          text,
  gstin            text,                                  -- snapshotted onto every bill

  -- how to READ this restaurant's data. Columns, not settings — see the note below.
  currency              char(3)  NOT NULL DEFAULT 'INR',
  currency_minor_digits smallint NOT NULL DEFAULT 2,      -- JPY 0, INR 2, KWD 3
  timezone              text     NOT NULL DEFAULT 'Asia/Kolkata',   -- IANA name
  locale_default        text     NOT NULL DEFAULT 'en-IN',
  locale_available      text[]   NOT NULL DEFAULT '{en-IN}',

  menu_version     bigint  NOT NULL DEFAULT 1,            -- bumped on any menu write, section 14
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  version          int NOT NULL DEFAULT 0
);
-- There is no tax_percent column. Tax is rules as rows — see tax_rule in section 17.

CREATE TABLE app_user (
  id             uuid PRIMARY KEY,
  restaurant_id  uuid REFERENCES restaurant(id) ON DELETE CASCADE,  -- NULL only for PLATFORM
  username       citext NOT NULL UNIQUE,
  password_hash  text NOT NULL,              -- Argon2id. Never the password itself.
  full_name      text NOT NULL,
  phone          text,                       -- E.164: +919876543210
  phone_verified_at timestamptz,
  role           text NOT NULL CHECK (role IN
                      ('KITCHEN','COUNTER','MANAGER','OWNER','PLATFORM')),
  scope          text NOT NULL DEFAULT 'RESTAURANT' CHECK (scope IN
                      ('RESTAURANT','ORGANISATION','PLATFORM')),
  mfa_method     text NOT NULL DEFAULT 'SMS' CHECK (mfa_method IN ('SMS','TOTP')),
  totp_secret_enc text,                      -- encrypted at rest, TOTP users only
  active         boolean NOT NULL DEFAULT true,
  locked_until   timestamptz,
  last_login_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  version        int NOT NULL DEFAULT 0,

  -- a platform account belongs to no restaurant; everybody else must have one
  CHECK ((role = 'PLATFORM') = (restaurant_id IS NULL)),
  CHECK (role <> 'PLATFORM' OR mfa_method = 'TOTP'),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE dining_table (
  id             uuid PRIMARY KEY,
  restaurant_id  uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  number         int  NOT NULL,
  zone           text,                       -- 'Terrace', 'AC hall'
  qr_token       text NOT NULL UNIQUE,       -- 22 random chars, globally unique
  qr_rotated_at  timestamptz,                -- a reprinted card is a new token
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, number),
  UNIQUE (id, restaurant_id)
);
```

`dish`, `menu_category`, `visit`, `bill`, `audit_log` all follow the same shape,
and section 17 defines every one of them in full. Sign-in, one-time codes and sessions
are in section 9; feature switches are in section 11.

> **Column, or setting?** A value needed to *interpret stored data* — currency,
> its minor digits, timezone, locale — is a **column on `restaurant`**, because a
> bill has to snapshot it and a report has to join on it. A value that only
> *changes behaviour* — session length, whether a one-time code is required,
> which bill numbering to use — is a **setting** (section 15). There is no free-form
> `settings` JSONB column, and nothing lives in both places.

> **A quiet consequence worth noticing.** Because a `PLATFORM` user's
> `restaurant_id` is NULL, and `NULL = ANY(...)` is never true, that row is
> invisible to every restaurant under the policy in section 5. Your own account does
> not appear in any client's user list — not hidden by a filter you have to
> remember, but absent.

---

## 5. Layer 2 — Row-Level Security (the safety net)

This is PostgreSQL enforcing the rule for you. Even a query with no `WHERE`
clause at all returns only the current restaurant's rows. **This is what makes
the guarantee real rather than a promise about your own discipline.**

### Two database roles

| Role | Used by | RLS |
|---|---|---|
| `tableqr_owner` | Flyway migrations only | owns the tables |
| `tableqr_app` | the running application | **subject to RLS, no `BYPASSRLS`** |

The application must never connect as the owner. That single mistake disables
everything below.

### The policy

```sql
-- reads the tenant(s) the current transaction is allowed to touch
CREATE FUNCTION current_restaurant_ids() RETURNS uuid[]
LANGUAGE sql STABLE AS $$
  SELECT string_to_array(current_setting('app.restaurant_ids', true), ',')::uuid[];
$$;

ALTER TABLE dish ENABLE ROW LEVEL SECURITY;
ALTER TABLE dish FORCE  ROW LEVEL SECURITY;   -- applies to the owner too

CREATE POLICY dish_tenant ON dish
  USING      (restaurant_id = ANY (current_restaurant_ids()))   -- what you can SEE
  WITH CHECK (restaurant_id = ANY (current_restaurant_ids()));  -- what you can WRITE
```

Both clauses matter:

- `USING` filters every `SELECT`, `UPDATE` and `DELETE`. You cannot read or
  modify another restaurant's row — it does not exist as far as your session
  is concerned.
- `WITH CHECK` validates every `INSERT` and the *new* values of an `UPDATE`.
  You cannot create a row belonging to someone else, and you cannot move one of
  your rows to another restaurant.

**It fails closed.** If `app.restaurant_ids` is never set, `current_setting(...)`
returns NULL, `= ANY(NULL)` is NULL, and every table looks empty. A bug that
forgets to set the tenant breaks loudly and safely, rather than leaking quietly.

Repeat the three statements for every tenant table. Keep them in one Flyway
migration so a new table without a policy is obvious in review.

### Setting the tenant per transaction

`SET LOCAL` lasts exactly one transaction, so a pooled connection can never carry
one restaurant's context into the next request. Use `set_config(..., true)`
because, unlike `SET LOCAL`, it accepts a bind parameter:

```java
@Component
@RequiredArgsConstructor
public class TenantConnectionPreparer {

    private final EntityManager em;

    /** Call at the start of every transaction, before any other statement. */
    public void apply(Set<UUID> allowed) {
        if (allowed.isEmpty()) throw new IllegalStateException("no tenant in context");
        String csv = allowed.stream().map(UUID::toString).collect(joining(","));
        em.createNativeQuery("SELECT set_config('app.restaurant_ids', :ids, true)")
          .setParameter("ids", csv)
          .getSingleResult();
    }
}
```

Wire it in **one** place — a `DataSource` wrapper, or an aspect ordered to run
inside the transaction advice. Whichever you choose, the proof that it works is
the test suite in section 7, not the code review. Write the test first.

### The four reads that happen before a tenant exists

Everything above assumes you already know which restaurant you are. Four reads
cannot assume that, because they are what *establishes* it:

| Read | When | Keyed by |
|---|---|---|
| `dining_table` by `qr_token` | the guest's very first request | 22 random characters |
| `app_user` by `username` | sign-in, step 1 | a username |
| `login_challenge` by id | sign-in, step 2 | an id only the server ever gave out |
| `user_session` by the cookie's hash | every authenticated request | 32 random bytes |

Three of them need a policy of their own. `login_challenge` does not: it carries
no `restaurant_id`, so it never had a tenant policy to be refused by, and it is
reachable only by an id the server itself issued moments earlier.

Leave the ordinary policy in charge of the other three and they return
**nothing** — `app.restaurant_ids` is not set yet, the policy fails closed, and
so nobody can sign in and no guest can scan a card. **This is the one place
where the rule in section 1 has to be bootstrapped, and it has to be done
deliberately.**

Switching RLS off for those tables is the wrong answer: `app_user` and
`user_session` are exactly where a cross-tenant bug would do the most damage.
Add a **second policy** instead, narrow and explicit:

```sql
CREATE POLICY app_user_bootstrap ON app_user
  FOR SELECT                                    -- SELECT only. Never a write.
  USING (current_setting('app.bootstrap', true) = 'login');
```

Policies are OR-ed together, so this widens reading and nothing else. The tenant
policy is untouched, `tableqr_app` still has no `BYPASSRLS`, and every write on
the table still goes through `WITH CHECK`.

Four rules, and they are what stop this becoming the hole in the middle:

1. **One method per bootstrap read, and the flag is set inside that method.**
   `set_config('app.bootstrap', 'login', true)` is transaction-scoped exactly
   like the tenant, so it cannot survive into the next request on a pooled
   connection.
2. **A bootstrap transaction reads one row and ends.** It resolves
   `restaurant_id` and that single row — then the real work happens in a normal
   transaction with `app.restaurant_ids` set. Never write business data in a
   transaction that has the bootstrap flag set.
3. **A different flag value per lookup** — `'login'`, `'session'`,
   `'qr-token'` — so each policy opens exactly one table. One lookup's flag is
   not a master key, and a test says so.
4. **An ArchUnit test**: only `common/tenant` and `auth/` may mention
   `app.bootstrap` at all. Anywhere else, the build fails.

Then one test, in the suite of section 7: with the bootstrap flag set to each of
its four values in turn, a `SELECT` on `dish`, `visit` and `bill` still returns
zero rows. **The flag opens four tables, not the database.**

---

## 6. Layer 3 — where `restaurant_id` comes from

Never the request. Only the server's own session record.

### Staff

Username and password, then a one-time code — the full flow is section 9. What matters
here is the last step of it:

1. The username identifies the `app_user` row. That row holds `restaurant_id`.
2. After both factors pass, the server creates a session holding `userId`,
   `restaurantId`, `role` and `scope`, read from that row.
3. The browser gets an opaque cookie: 32 random bytes and nothing else. No ids,
   no restaurant, no role — nothing a client could edit.

So the restaurant is fixed at sign-in, from a database row, by the server. There
is no request in the system that can change it afterwards.

> The demo's four-digit PIN screen does not survive into the product. A PIN is
> 10,000 guesses, it gets written on the wall beside the counter, and it is the
> same PIN for everyone on the shift — so the audit log can never say *who*.

### Guests

The QR card encodes an opaque table token, not a readable id:

```
https://tqr.in/t/8f3kQp2mXr7bN4vLw9ZcTa
```

1. Look up `dining_table WHERE qr_token = ?` → gives you `restaurant_id` *and*
   `table_id` in one step.
2. Open or resume a `visit` for that table, and set a guest cookie bound to that
   visit id, server-side.
3. Every later guest request takes its `restaurant_id` from the visit record
   behind that cookie.

A guest therefore cannot enumerate anything: the token is random, and changing
the URL just gives them a different (valid) restaurant's menu — which is the
same as walking into that restaurant.

### The tenant context

```java
public record TenantContext(
        UUID      restaurantId,     // the one restaurant being acted on
        Set<UUID> allowedIds,       // normally { restaurantId }; see section 8
        UUID      actorId,
        Role      role,
        Scope     scope) {}
```

Populated by one Spring filter from the session, held in a request-scoped bean.
**No controller, service or repository ever constructs one.**

---

## 7. Layer 4 and 5 — application rules and the test that proves them

### Repository rules

```java
public interface DishRepository extends Repository<Dish, UUID> {

    Optional<Dish> findByIdAndRestaurantId(UUID id, UUID restaurantId);

    List<Dish> findByRestaurantIdAndArchivedAtIsNull(UUID restaurantId);

    // NEVER declare:  Optional<Dish> findById(UUID id);
}
```

- **No tenant repository exposes a method without `restaurantId` in its name.**
  Add an ArchUnit test that fails the build if one appears. RLS already protects
  you; this keeps the intent visible in the code.
- **Every write is load-verify-modify-save**, using the id *and* the tenant:

```java
public void setAvailability(UUID dishId, boolean available) {
    Dish dish = dishes.findByIdAndRestaurantId(dishId, tenant.restaurantId())
                      .orElseThrow(NotFound::new);
    dish.setAvailable(available);
}
```

- **Cross-tenant requests return 404, never 403.** A 403 confirms that the row
  exists somewhere, which is itself a leak.
- **No command object ever contains `restaurantId`.** Anything arriving from a
  browser is a CO (section 18), and a CO carrying a tenant id is a bug, not a feature.

### The test suite that is not optional

```java
@Test
void restaurantB_cannot_touch_restaurantA_data() {
    var a = fixtures.restaurantWithMenuAndOpenOrder();
    var b = fixtures.restaurant();

    asStaffOf(b).get("/api/v1/dishes/" + a.dishId()).expect(404);
    asStaffOf(b).patch("/api/v1/dishes/" + a.dishId(), offBody()).expect(404);
    asStaffOf(b).post("/api/v1/rounds/" + a.roundId() + "/serve").expect(404);
    asStaffOf(b).get("/api/v1/bills?from=2020-01-01").expectNoneOf(a.billIds());

    assertThat(countRowsVisibleTo(b)).isEqualTo(onlyBsRows());
}
```

Run it against **every** endpoint. The cheapest way to keep it honest is a
parameterised test that walks the route table, so a new endpoint added without
a tenant check fails the build on the day it is written.

Add one test that proves the net below as well:

```java
@Test
void raw_query_without_where_clause_sees_only_one_restaurant() {
    withTenant(b.id(), () -> {
        var all = em.createNativeQuery("SELECT restaurant_id FROM dish").getResultList();
        assertThat(all).containsOnly(b.id());   // RLS, not the WHERE clause
    });
}
```

---

## 8. The exception: a chain that may look across its own outlets

Your case: one owner, several places, and he wants a single view. This is the
only bypass, and it is narrow by design.

### How it works

- `app_user.scope = 'ORGANISATION'` marks an owner account.
- At sign-in, the allowed set widens:

```java
Set<UUID> allowed = (user.scope() == ORGANISATION)
        ? restaurants.findIdsByOrganisationIdAndActiveTrue(restaurant.organisationId())
        : Set.of(restaurant.id());
```

- `app.restaurant_ids` is set to that whole list, so RLS now permits exactly
  those outlets and nothing else. **The policy is never disabled** — the list it
  checks against is simply longer.

### Three limits that keep it safe

1. **Reads only.** Organisation scope widens `GET`. Every mutating endpoint
   asserts `tenant.allowedIds().size() == 1`. To change something at an outlet,
   the owner switches into that outlet, which narrows the context back to one id.
2. **Only inside one organisation.** The allowed set is always derived from
   `organisation_id`, never from a list the client supplies.
3. **Audited.** Every organisation-scoped request writes an `audit_log` row:
   who, when, which outlets, which endpoint. If a client ever asks "who looked
   at my sales", you can answer.

```java
@PreAuthorize("@tenant.singleRestaurant()")   // on every POST/PATCH/DELETE
public void cancelRound(UUID roundId) { ... }
```

> **Derived, not stored, and that is the point.** It is tempting to add a
> `user_restaurant` membership table so somebody can be given access to any set
> of outlets. It is more flexible, and it is a much larger thing to get wrong:
> every row in it is a grant, and one bad row is a breach. Deriving the allowed
> set from `organisation_id` cannot be wrong, because there is no row to get
> wrong. Only add the membership table the day a real person genuinely works for
> two unrelated clients — and if you do, it becomes the *only* source of the
> allowed set, never an addition to it.

Two restaurants that are not in the same organisation have **no** mechanism,
flag or configuration that lets one see the other. There is no admin switch for
it, because there is no code path for it.

---

**PART II · PEOPLE** — who gets in, and what they have paid for

---

## 9. Who signs in, and how

| Caller | Gets in with | Second factor |
|---|---|---|
| **Guest** | nothing at all — the QR code on the table | none |
| **Kitchen, counter, manager, owner** | username + password | a 6-digit code on their phone |
| **You** (section 10) | username + password | TOTP from your authenticator app |

The guest never has an account, so there is nothing of theirs to steal, nothing
to reset, and nothing to explain to them. Everyone who works at the restaurant
has a named account — not a shared one — because the audit log is worthless if
it can only say "the counter".

### The two tables sign-in needs

```sql
CREATE TABLE login_challenge (            -- one row per half-finished sign-in
  id           uuid PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  purpose      text NOT NULL CHECK (purpose IN ('LOGIN','STEP_UP','PHONE_CHANGE')),
  code_hash    text NOT NULL,             -- HMAC-SHA256(code, server pepper)
  expires_at   timestamptz NOT NULL,      -- now() + 5 minutes
  attempts     int  NOT NULL DEFAULT 0,
  sends        int  NOT NULL DEFAULT 1,
  consumed_at  timestamptz,
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_session (
  id               uuid PRIMARY KEY,
  token_hash       text NOT NULL UNIQUE,  -- SHA-256 of the cookie value, not the value
  user_id          uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  restaurant_id    uuid,                  -- resolved at sign-in. Never from a request.
  role             text NOT NULL,
  scope            text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  absolute_expiry  timestamptz NOT NULL,
  revoked_at       timestamptz,
  ip               inet,
  user_agent       text
);
```

Store the **hash** of the cookie in `token_hash`, never the cookie itself. Then
a stolen database dump is not also a box of working sessions. The row keeps a
`uuid` primary key like every other table, so `id` means the same thing
everywhere in the schema (section 17).

### The flow

```
POST /api/v1/auth/login    { "username": "spicegarden.ramesh", "password": "..." }
  → 200 { "challengeId": "...", "sentTo": "+91 98••••3214", "expiresInSec": 300 }
  → NO cookie yet. A half-finished sign-in is not a session.

POST /api/v1/auth/verify   { "challengeId": "...", "code": "418203" }
  → 200 + Set-Cookie: sid=<32 random bytes>; HttpOnly; Secure; SameSite=Lax
  → body carries the user's name, role and the feature list from section 11
```

```mermaid
sequenceDiagram
    autonumber
    actor U as Staff member
    participant API as TableQR
    participant DB as PostgreSQL
    participant SMS as SMS or TOTP

    U->>API: POST /auth/login — username + password
    API->>DB: app_user by username
    alt password wrong, user unknown, or locked
        API-->>U: the same answer, the same timing, every time
    else password correct
        API->>DB: login_challenge — code hashed with a pepper, 5 minutes
        API->>SMS: send the 6-digit code
        API-->>U: challengeId — no cookie yet
        U->>API: POST /auth/verify — challengeId + code
        alt code wrong, 5th attempt, or expired
            API-->>U: challenge killed, start again from the password
        else code correct
            API->>DB: user_session — token_hash, plus restaurant_id
            API-->>U: Set-Cookie sid, and the resolved feature list section 11
        end
    end
```

Twelve rules, each of which exists because of a real way this goes wrong:

1. **Argon2id for passwords** (Spring Security's `DelegatingPasswordEncoder`,
   prefix `{argon2}`). Never your own hashing, never plain SHA.
2. **Step 1 answers identically** for an unknown username, a wrong password and
   a locked account — same body, same status, same timing. Compare against a
   dummy hash when the user does not exist, so the clock does not give it away.
   Otherwise your login page becomes a way to enumerate your clients' staff.
3. **The challenge is the only thing that survives step 1.** It holds the user
   id server-side. The browser never sends a user id, and never learns one.
4. **The code is 6 digits from `SecureRandom`**, stored as an HMAC with a pepper
   from the environment (not the database), compared in constant time, valid 5
   minutes, usable once.
5. **Five wrong codes kills the challenge.** Start again from the password.
6. **Resend has a 60-second cooldown and a limit of 3 per challenge.** Every SMS
   costs you money, and an unlimited resend button is a way to spend it.
7. **Five wrong passwords in 15 minutes locks the account** (`locked_until`),
   and the lock is visible to the manager and to you, with the attempt count.
8. **Rate-limit by IP and by username separately.** One bad actor on a shared
   mobile network must not be able to lock out a whole restaurant.
9. **One `OtpSender` interface, several implementations.** `LogOtpSender` writes
   the code to the log for local work; the real one goes to MSG91, Gupshup or
   Twilio. In India the SMS template has to be registered on DLT before anything
   will deliver — start that paperwork early, and never let it block development.
10. **TOTP is the better second factor where you can use it.** It costs nothing
    per sign-in, works with no signal in a basement kitchen, and cannot be
    SIM-swapped. Make it an option for staff and mandatory for yourself.
11. **A password change revokes every session for that user.** One
    `UPDATE user_session SET revoked_at = now() WHERE user_id = ?`.
12. **Keep the last five password hashes**, so a forced change cannot be
    answered with the same password again:

```sql
CREATE TABLE user_password_history (
  id          uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  password_hash text NOT NULL,            -- Argon2id, exactly as the live one
  changed_at  timestamptz NOT NULL DEFAULT now()
);
```

Keep five and delete the sixth. An unbounded history is a growing pile of
crackable hashes for passwords people reuse elsewhere — the point is to stop
reuse, not to archive it.

### The second factor is configurable per restaurant

Whether a one-time code is demanded at all, and how it is delivered, are
settings, not code (section 15):

```
auth.mfa.required             BOOL   default true
auth.mfa.channel              ENUM   SMS | TOTP | BOTH
auth.mfa.trusted_device_days  INT    default 0  (0 = ask every single time)
```

With `auth.mfa.required = false` the verify step is skipped and sign-in is one
request — same endpoints, same sessions, one row of difference, no release.

Two limits on that, both in code rather than in a setting, because a switch that
can turn off its own protection is not a protection:

- It can be relaxed for `COUNTER` and `KITCHEN`. It can **never** be relaxed for
  `MANAGER`, `OWNER` or `PLATFORM` — the roles that can see money and change
  people. Your own account is always TOTP.
- Only you can change it (`security_sensitive`, `PLATFORM`-only, step-up code
  and a typed reason — sections 10 and 15), and the console shows at a glance which
  clients are running below the default.

### Sessions, and the kitchen tablet problem

- Counter and manager: idle timeout 12 hours, absolute expiry 7 days.
- Kitchen: the tablet on the wall is a fixed device and nobody wants to sign in
  with an OTP at 11am during a rush. Give `KITCHEN` a long idle timeout, bind
  the session to that device, and put a **"sign out this device"** button on the
  manager's screen. The right answer to an unattended tablet is revocation you
  control, not a timeout that punishes the cook.
- The manager sees every active session for their restaurant — device, last
  seen, and a revoke button. The staff member who lost a phone is then a
  30-second problem.

### Verifying the phone number

`phone_verified_at` is set only by a code that was sent to that number, entered
by the person holding it. Changing a number needs the current password, a code
to the **old** number if one is verified, and a code to the new one.

A manager may set a staff member's number, but it arrives unverified, and an
unverified number cannot receive login codes. So a stolen manager session cannot
quietly point somebody else's second factor at itself.

---

## 10. Your own role: the platform engineer

You need an account that can reach everything, and the whole of sections 1 to 8 says
nothing may reach everything. Both are true. Here is how they live together.

### What to call it

Use `PLATFORM` as the stored value and **"Platform Engineer"** on screen.

- `SUPERADMIN` reads like the thing an attacker is trying to become, and means
  nothing to a client who sees it in an audit trail.
- `DEVELOPER` stops being accurate the day you hire a second one, or the day a
  client's own IT person asks what it is.
- `OWNER` is already taken — it is what a chain's proprietor is called.

"Platform Engineer" says what is true: this person looks after the platform, not
any one restaurant. **The account is personal and named** — `platform.shivam`,
not a shared `admin` — so the audit log names a human being. If you take on a
partner tomorrow, they get their own.

### It widens the allowed set. It never switches the rule off.

```java
Set<UUID> allowed = switch (user.scope()) {
    case RESTAURANT   -> Set.of(user.restaurantId());
    case ORGANISATION -> restaurants.findIdsByOrganisationIdAndActiveTrue(orgId);
    case PLATFORM     -> restaurants.findAllActiveIds();     // every restaurant
};
```

```mermaid
flowchart LR
    SI[/"sign-in resolves app_user.scope"/]
    D{"which scope?"}
    S1["RESTAURANT<br/>one id — almost everybody"]
    S2["ORGANISATION<br/>every outlet of one chain<br/>read only · section 8"]
    S3["PLATFORM<br/>every active restaurant<br/>you, audited · section 10"]
    SET{{"set_config('app.restaurant_ids', …)<br/>one transaction only"}}
    POL{{"the RLS policy, unchanged<br/>restaurant_id = ANY(ids)"}}
    DB[("PostgreSQL")]

    SI --> D
    D -->|"staff, manager"| S1
    D -->|"chain owner"| S2
    D -->|"you"| S3
    S1 --> SET
    S2 --> SET
    S3 --> SET
    SET --> POL --> DB

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class SI,S1 app
    class S2 staff
    class S3 plat
    class D app
    class SET,POL guard
    class DB data
```

**Nothing in that picture turns the policy off — only the list it checks
against gets longer.** That is the same line as the chain exception in section 8, with
a longer list. The RLS policy is untouched, `tableqr_app` still has no `BYPASSRLS`, and there is still
no code path anywhere that disables a policy. A bug in your console therefore
cannot do more than your role is allowed to do — which is the point.

> At 10–20 restaurants an explicit array of ids is the right answer. Past a few
> hundred, replace the array with a flag the policy also accepts
> (`current_setting('app.platform', true) = 'on'`) — but still inside the policy.
> **Never** reach for `BYPASSRLS` to make something work.

### Six rules for the console

1. **A separate front door.** `ops.tableqr.in` — its own host (section 12), not linked
   from any restaurant screen and not reachable from one.
   `@PreAuthorize("hasRole('PLATFORM')")` on the whole package, with an ArchUnit
   test that fails the build if a controller there is missing it.
2. **TOTP always, and step up again for destructive work.** Deleting, importing
   and changing a feature ask for a fresh code (`purpose = 'STEP_UP'`, good for
   5 minutes). Signing in at 10am should not still authorise a delete at 6pm.
3. **Every write needs a typed reason.** The form will not submit without it,
   and it goes into `audit_log` next to the before and after values. Two minutes
   of irritation today against "why did this row change in March" next year.
4. **Writes go through the normal service layer** wherever one exists, so
   validation and the status machine still run. Raw table editing exists, but it
   is flagged as raw in the audit log — it is the exception, not the tool.
5. **Writes are single-restaurant, exactly like the chain owner.** You pick a
   restaurant at the top of the console, the context narrows to one id, and only
   then can you write. Reading across all of them is useful; writing to all of
   them at once is how twenty clients break in one click.
6. **No client ever learns the role exists.** The row is invisible under RLS
   (section 4), the role is absent from the staff screen's dropdown, and no API
   response ever contains it.

### The data console, in the order worth building it

| What | Shape | When |
|---|---|---|
| Browse any table, filtered to one restaurant | read-only grid, paged, searchable | **First.** Cheap, and it saves you opening `psql` during dinner service |
| Edit one row | form, before/after into `audit_log` | After the first client is live |
| Insert or delete one row | same, plus step-up and a reason | With the above |
| Bulk load from XLSX or JSON | upload → **dry run** → apply | Last, when hand-typing has become the bottleneck |

Rules for the bulk load, since it is the one that can do real damage:

- **The restaurant is chosen in the UI, never read from the file.** If the
  spreadsheet has a `restaurant_id` column, ignore it. The server stamps the
  tenant from your context, like every other write in the system.
- **Dry run first, always.** Show exactly what will be inserted, what will be
  updated, what will be skipped and why, line by line, before anything is written.
- **One transaction.** Either the whole file lands or none of it does.
- **Keep the uploaded file and the result**, so a bad import can be explained a
  month later rather than guessed at.
- Apache POI for XLSX, Jackson for JSON, and the **same validator** behind both —
  the file format must never change what is allowed.

And an honest note: you already have `psql`. Build the read-only browser early
because it genuinely saves you time; build the editing screens when you are
tired of writing `UPDATE` by hand, not before. Everything in this table is
phase-two work, and the architecture does not wait for it.

---

## 11. Features you can switch on per restaurant

Restaurant B pays for reports. Restaurant A does not. Same `main`, same jar,
same database — one row of difference.

Two ideas, kept apart on purpose:

- A **feature** is on or off, it is usually something a client pays for, and
  changing it is a billing event: `REPORTS`, `WHATSAPP_BILL`, `KITCHEN_PRINTER`,
  `HINDI_MENU`, `HAPPY_HOUR`, `FEEDBACK`, `UPI_PAYMENT`, `MULTI_BRANCH`.
- A **setting** is a value or a choice: tax profile, service charge, session
  length, whether a one-time code is required at sign-in. Settings are declared
  in `setting_def` and overridden per restaurant — section 15. Currency,
  timezone and locale are **not** settings; they are columns on `restaurant`,
  for the reason given in section 4.

### Three small tables

```sql
CREATE TABLE feature (                 -- the catalogue: one row per feature you have built
  code            text PRIMARY KEY,    -- 'WHATSAPP_BILL'
  name            text NOT NULL,       -- shown in your console and on an invoice
  description     text,
  default_enabled boolean NOT NULL DEFAULT false,
  billable        boolean NOT NULL DEFAULT true,
  released        boolean NOT NULL DEFAULT false
);

CREATE TABLE plan (                    -- Basic / Standard / Premium
  id   uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL
);

CREATE TABLE plan_feature (
  plan_id      uuid NOT NULL REFERENCES plan(id) ON DELETE CASCADE,
  feature_code text NOT NULL REFERENCES feature(code),
  PRIMARY KEY (plan_id, feature_code)
);

CREATE TABLE restaurant_feature (      -- the per-client override. This is the one that matters.
  restaurant_id uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  feature_code  text NOT NULL REFERENCES feature(code),
  enabled       boolean NOT NULL,
  valid_from    timestamptz NOT NULL DEFAULT now(),
  valid_until   timestamptz,           -- a free trial: on until this date, then off by itself
  note          text,                  -- 'paid for it on 12 Dec'
  set_by        uuid REFERENCES app_user(id),
  set_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, feature_code)
);
```

`restaurant.plan_id` (section 4) points at one of these, so a new client is one
plan instead of thirty toggles. **Create `plan` before `restaurant` in the
migration**, or the foreign key has nothing to point at — the one place in this
schema where the file order matters.

### How a feature resolves — first match wins

1. A `restaurant_feature` row that is in date → use its `enabled`.
2. The restaurant's plan includes the feature → on.
3. Otherwise `feature.default_enabled`.

```mermaid
flowchart TB
    Q[/"is WHATSAPP_BILL on for this restaurant?"/]
    D1{"a restaurant_feature row,<br/>and today is within<br/>valid_from … valid_until?"}
    D2{"does the restaurant's plan<br/>include the feature?"}
    D3{"feature.default_enabled?"}
    ON["ON"]
    OFF["OFF"]
    CACHE[("resolved map,<br/>cached per request,<br/>evicted on write")]

    Q --> D1
    D1 -->|yes| ON
    D1 -->|no| D2
    D2 -->|yes| ON
    D2 -->|no| D3
    D3 -->|yes| ON
    D3 -->|no| OFF
    ON --> CACHE
    OFF --> CACHE

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class Q,D1,D2,D3 app
    class ON guest
    class OFF ext
    class CACHE data
```

Settings resolve by exactly the same shape — restaurant override, then
organisation, then the declared default (section 15).

```java
if (features.isOn(tenant.restaurantId(), Feature.WHATSAPP_BILL)) { ... }
```

**One method decides this, and nothing else in the codebase does.** Cache the
resolved map per request — it changes a few times a year — and evict it when a
row is written.

### Enforced in three places, and you need all three

1. **The API refuses.** `@RequiresFeature(REPORTS)` on the controller method,
   checked by one interceptor against the tenant context, returning 404 when it
   is off. *This is the only one of the three that is security.*
2. **The UI never draws it.** The sign-in response carries the resolved list —
   `"features": ["REPORTS", "HINDI_MENU"]` — and the frontend hides what is not
   there. A hidden button is not protection; it is manners. The client who
   cannot see a button does not ring you to ask why it failed.
3. **The data survives being switched off.** Off means hidden, never deleted.
   The client who drops reports in June and pays again in August gets his whole
   history back. If "off" ever deletes anything, you have built a trap.

### Your switchboard

One screen: pick a restaurant, see every feature as a row — the resolved value,
**where it came from** (override, plan or default), the note, who set it and
when, and a toggle. One click writes a `restaurant_feature` row and an
`audit_log` row. It is a `PLATFORM` action with step-up and a reason (section 10),
because switching a feature is really a change to what someone is paying for.

### How a new feature gets built

- Ship the `feature` row in the **same migration** as the code that uses it,
  with `released = false` and `default_enabled = false`. The feature reaches
  every server, switched on for nobody.
- Turn it on for the one client who asked. Watch it for a fortnight.
- Once it is proven, either flip `default_enabled` or add it to a plan.
- **Never branch for it.** A flag you forgot to delete costs you one `if`. A
  branch you forgot to merge costs you a weekend.
- Delete dead flags. A flag that has been on for everyone for a year is not a
  flag any more; remove the check in the same release as the `feature` row.
- Add "feature off → 404" to the parameterised endpoint walk in section 7, so a new
  endpoint that forgets `@RequiresFeature` fails the build the day it is written.

---

**PART III · ROOM TO GROW** — decide now, build later

---

## 12. Names, domains and URLs

The address on a table card is the hardest thing in this document to change
later. Decide it once, now.

### The convention

| What | Address | Notes |
|---|---|---|
| The company | `sonkarsoftware.com` | who you are. **Never** the app. |
| A product's own home | `tableqr.in` | what you sell. One product, one domain. |
| The app | `app.tableqr.in` | where owners and staff sign in |
| The API | `api.tableqr.in` | versioned paths underneath |
| A guest's QR link | `tqr.in/t/8f3kQp2mXr7bN4vLw9ZcTa` | printed, scanned in dim light |
| Your console | `ops.tableqr.in` | separate host, separate front door (section 10) |
| A client's own domain, later | `order.spicegarden.in` | their brand, your platform. Chargeable. |
| The next product | `<product>.in`, same shape | the convention never changes |

**Why not `app.sonkarsoftware.com`**, which is what this document said until now:
it welds the product to the company. The day TableQR is a product with ten
clients — or the day somebody offers to buy it — the URL printed on every table
card in every restaurant is the wrong one. Products get their own domains. The
company keeps its own, for the company.

### If you do not want a domain per product yet

The zero-cost version of exactly the same convention is one wildcard under the
company domain:

```
tableqr.sonkarsoftware.com          the app
api.tableqr.sonkarsoftware.com      the API
<nextproduct>.sonkarsoftware.com    the next one
```

One `*.sonkarsoftware.com` certificate covers all of it. This is a perfectly
good place to start — the shape does not change when you move, only the suffix.
**Keep every host in configuration, never in code**, and the move later is a DNS
record and a redirect rather than a search through the source.

### Keep the guest URL short — this is not cosmetic

That URL sits under a QR code on a laminated card. Every extra character is more
QR modules, a denser pattern, and a worse scan on a cheap phone in a dim room. A
short domain plus a 22-character token is the entire budget. Do not add
`/restaurant/`, a slug, or a campaign parameter to it.

A second, short domain purely for QR links — `tqr.in/t/<token>`, 302 to the app —
is worth its few hundred rupees a year. Same token, same lookup, far better scan.

**Buy the domain and get the certificate working before a single card is
printed.** Reprinting forty table cards teaches that lesson exactly once.

### A client's own domain, designed today, built later

`restaurant.custom_domain` is already in the schema (section 4) — one nullable,
unique column, carried from the first migration precisely so that this is never
a migration you have to think about later:

```
custom_domain    text UNIQUE      -- 'order.spicegarden.in'
```

The client points a CNAME at you; Caddy issues the certificate by itself. A
column that costs nothing today, and a good upsell whenever you want it.

> **The host is branding. It is never the security boundary.** A request arriving
> at `order.spicegarden.in` may *default* to that restaurant's menu and colours,
> but the tenant still comes from the session or the QR token, exactly as in section 6.
> A client who edits their own DNS must not reach anyone else's data. Put it in
> the test suite: same request, wrong `Host` header, still 404.

### Spelling

One spelling, everywhere, forever: `tableqr` in package names, repositories,
database names, config keys and hosts; `TableQR` in anything a human reads.
Mixed spellings are how you end up with two config keys that both half-work.

---

## 13. Another country, without a rewrite

Today every client is in India. The point of this section is that the day one
is not, nothing here has to be rewritten. Almost all of it is a column and a
habit now; all of it is every screen and every report later.

| Thing | Wrong, and extremely common | Right from day one |
|---|---|---|
| **Money** | `price` in rupees, `₹` in the template | `price_minor bigint` + `currency char(3)`, and the currency's own minor-unit digits — JPY has 0, INR 2, KWD 3. Formatted in **one** place, from the locale. |
| **Time** | `timestamp`, server clock | `timestamptz` everywhere (UTC stored) + `restaurant.timezone` as an IANA name + a configurable **business-day cut-off**, because a bar closing at 2am wants those sales on the previous day |
| **Language** | "we will add Hindi later" | `locale_default` and `locale_available` on the restaurant, a `dish_translation` table for menu content, resource bundles for UI text, `Accept-Language` plus a guest toggle. Logical CSS properties, so Arabic is a stylesheet and not a rebuild. |
| **Tax** | one `tax_percent` column | tax **rules as rows**: name, percent, included or added, compounding, what it applies to. India needs the CGST/SGST/IGST split and HSN codes on the invoice; the Gulf needs VAT; the US needs per-state rates. A single percent column cannot express any of those. |
| **Invoices** | one numbering scheme | numbering, mandatory fields and retention periods differ by country — that is a strategy bean (section 15), chosen by a setting |
| **Phone** | `+91` assumed, 10 digits | E.164 stored, country code required, and `OtpSender` **chosen by country**: MSG91 behind DLT for India, Twilio or similar elsewhere (section 9) |
| **Payment** | a Razorpay call inside the order service | a `PaymentProvider` interface — Razorpay/UPI in India, Stripe elsewhere. A provider's SDK never appears in business logic. |
| **Address** | a postcode regex | free text plus a country. Validate nothing you cannot validate everywhere. |

### Data residency is the one with real teeth

A European or British client may be legally unable to let their data sit in
Mumbai. The answer is **not** a different codebase. It is the same jar deployed
per region, each with its own database:

```
in.tableqr.in   →  ap-south-1 (Mumbai)   →  database IN
eu.tableqr.in   →  eu-west-1  (Ireland)  →  database EU
```

A restaurant lives in exactly one region, permanently. All that costs you today:

- **Never assume one database holds every restaurant.** No report, job or admin
  query may be written as "all restaurants everywhere" — including yours in section 10.
- Keep a tiny **global directory**: slug or custom domain → region, so a sign-in
  can be sent to the right place. A config file is enough until it is not.
- UUID keys and the export endpoint (section 23) already mean a restaurant can be moved
  between regions without an id ever colliding.

Nothing above slows you down this year, and all of it is what makes the first
overseas client an ordinary week's work.

---

## 14. Performance, and how the guest experiences it

Write the numbers down first. "It feels slow" cannot be fixed; "p95 is 340ms"
can.

| Budget | Target | Why that number |
|---|---|---|
| Guest menu, first open, mid-range phone on 4G | **under 2s** | roughly what a hungry guest at a table will give you |
| Guest menu, opened again | under 500ms | cached and version-stamped; no database work at all |
| Any API call, p95 | under 200ms | so the counter screen never feels like it is thinking |
| New round appearing on the kitchen board | under 3s | the cook has to trust the screen more than the shout |
| Menu page weight, photos included | under 500KB | some guests are on 3G and paying by the megabyte |

How each is actually met:

- **The menu is read thousands of times and written weekly.** Put a
  `menu_version` on `restaurant`, bump it on any menu write, and serve the menu
  with a strong `ETag`. A returning guest gets a 304 and touches no table. This
  one thing removes more load than everything else here combined.
- **Photos never come out of the database or the Java process.** Resize on
  upload into three widths, store WebP, serve from object storage behind a CDN.
  A dish photo straight off the owner's phone is 4MB; the guest needs 40KB.
- **Index for the tenant.** Every index on a tenant table leads with
  `restaurant_id`, because every query — and every RLS predicate from section 5 —
  starts there. Add a partial index on live orders (`WHERE status IN ('PLACED','ACCEPTED')`)
  so the kitchen board stays fast once a year of history is behind it.
- **Poll before you stream.** A 3-second poll with an ETag is a few lines and is
  genuinely good enough for twenty restaurants. Move the kitchen and counter to
  SSE when you can *measure* that it matters — one connection per screen, never
  one per order.
- **N+1 is the performance bug you will actually hit**, and the only one.
  `@EntityGraph` or fetch joins, plus a test that counts queries for the menu and
  the kitchen board and fails when the count changes.
- **Keyset pagination** for bills and history — `WHERE (created_at, id) < (?, ?)`
  — not `OFFSET`. Page 200 of an offset query reads the first 199 again.
- **One instance, a pool of 10–20 connections**, carries twenty restaurants
  comfortably. Measure before adding a second anything.

### Four things that look like user experience and are really architecture

- **A double tap must not place two orders.** The guest's phone sends an
  idempotency key with each round; the server stores it against the visit and
  replays the first result. One column, one unique constraint, and it is the
  whole difference between a system people trust and an embarrassing one.
- **A weak signal must not lose an order.** The cart lives in the phone's local
  storage until the server accepts it, and submission retries. The guest sees
  "sending…", never a blank screen and never a silent loss.
- **Nothing to install, nothing to sign in to.** The guest path is the one place
  where each extra step costs real orders. No app, no account, no OTP, no
  "allow notifications". That is a deliberate architectural choice (section 9), not an
  omission.
- **It will be read in a dim room by someone who left their glasses at home.**
  16px minimum body text, large tap targets, real contrast. This is not
  compliance; it is the median customer.

---

## 15. Configuration — every difference lives in the database

The goal: **change how the system behaves for one restaurant by writing one row,
with no code change, no branch and no deploy.** Everything in this section
exists to make that true, and to stop it becoming a junk drawer on the way.

### Five kinds of difference, one mechanism each

| Kind | Example | Where it lives | Changed by |
|---|---|---|---|
| **Identity** | name, address, logo, colour | `restaurant` columns | manager |
| **Content** | menu, dishes, prices, photos, tables, staff | ordinary rows | manager |
| **Feature** — on or off, usually billable | `REPORTS`, `WHATSAPP_BILL` | `restaurant_feature` (section 11) | you |
| **Setting** — a value or a choice | OTP on or off, session length, tax profile, bill numbering | `setting_def` + `restaurant_setting` | you, some by the manager |
| **Wording** — this client's own words | "cover" instead of "guest", "KOT" instead of "round" | a locale of their own (section 13) | you |

That last row is worth a sentence, because the obvious answer to it is wrong.
Clients do ask to rename things on their screens, and the tempting fix is a
table of label overrides and a lookup in every template. You already have the
machinery: **a client's preferred wording is just a locale with one restaurant's
words in it.** `en-IN-spicegarden` resolves through the same translation path as
Hindi, is cached the same way, and adds no new mechanism to maintain.

Features and settings are deliberately separate: a feature is something a client
*pays for* and switching it is a billing event; a setting is how an existing
feature behaves for them.

### The settings registry

"Configurable from the database" only works if the database also knows what a
valid value is. So every knob is declared before it can be set:

```sql
CREATE TABLE setting_def (          -- the catalogue of every setting that exists
  key            text PRIMARY KEY,  -- 'auth.mfa.required'
  type           text NOT NULL CHECK (type IN
                   ('BOOL','INT','DECIMAL','TEXT','ENUM','JSON','DURATION')),
  default_value  jsonb NOT NULL,
  allowed        jsonb,             -- the enum's values, or a min/max
  editable_by    text NOT NULL CHECK (editable_by IN ('PLATFORM','OWNER','MANAGER')),
  security_sensitive boolean NOT NULL DEFAULT false,
  label          text NOT NULL,     -- 'Require a one-time code at sign-in'
  description    text NOT NULL,     -- shown beside the field in your console
  group_name     text NOT NULL,     -- 'Sign-in', 'Billing', 'Kitchen'
  display_order  int  NOT NULL DEFAULT 0,
  added_in       text NOT NULL,     -- the migration that introduced it
  retired_at     timestamptz        -- deprecated, not deleted. See below
);

CREATE TABLE restaurant_setting (   -- the per-restaurant override
  restaurant_id  uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  key            text NOT NULL REFERENCES setting_def(key),
  value          jsonb NOT NULL,
  set_by         uuid REFERENCES app_user(id),
  set_at         timestamptz NOT NULL DEFAULT now(),
  reason         text,
  PRIMARY KEY (restaurant_id, key)
);
```

`group_name` and `display_order` look like decoration and are not: a settings
screen reaches sixty keys faster than you expect, and a flat alphabetical list
of sixty is a screen nobody uses. Group them from the first one.

`retired_at` is the better version of "delete dead settings". A retired key
stops appearing in the console and stops being readable from code, but the rows
that used to set it still explain themselves when you are reading an audit trail
from two years ago.

An `organisation_setting` with the same shape is worth adding the day a chain
asks for "the same everywhere" — it slots in as the middle step below.

**Resolution, first match wins:** restaurant override → organisation default →
`setting_def.default_value`. One accessor, typed:

```java
boolean  mfa  = settings.bool(tenant.restaurantId(), Key.AUTH_MFA_REQUIRED);
Duration idle = settings.duration(tenant.restaurantId(), Key.SESSION_IDLE_COUNTER);
TaxProfile tp = settings.enumOf(tenant.restaurantId(), Key.TAX_PROFILE, TaxProfile.class);
```

Seven rules that keep this healthy:

1. **A key exists in `setting_def` or it does not exist.** Writing an unknown key
   fails. This single rule is what stops the table rotting into a junk drawer.
2. **Validate on write against `type` and `allowed`.** A typo must fail in your
   console at 11am, not in a kitchen at 8pm.
3. **Typed accessors only.** Never `getString("tax")` parsed at the call site.
4. **Resolve once per request** into one small immutable object. Never read a
   setting inside a loop.
5. **Cache it, and evict on write** — settings change a few times a year and are
   read on every request.
6. **Defaults ship in the migration, not in Java.** A new setting arrives as a
   `setting_def` row in the same migration as the code that reads it, so every
   environment has it and nobody has to remember to insert it.
7. **Every change writes an audit row**: key, old value, new value, who, when,
   why. A changed setting is the single most common answer to "it worked
   yesterday".

### What is actually configurable

```
auth.mfa.required             BOOL      true          PLATFORM · security
auth.mfa.channel              ENUM      SMS|TOTP|BOTH PLATFORM · security
auth.mfa.trusted_device_days  INT       0             (0 = ask every time)
auth.password.min_length      INT       10            PLATFORM · security
auth.lockout.attempts         INT       5             PLATFORM · security
session.idle.counter          DURATION  12h
session.idle.kitchen          DURATION  7d
order.idempotency.window      DURATION  10m
order.round.max_items         INT       50
kitchen.auto_accept           BOOL      false         MANAGER
menu.photo.max_mb             INT       5
bill.numbering                ENUM      SEQUENTIAL|DATEWISE      (names a bean)
bill.round_off                ENUM      NONE|NEAREST_RUPEE       MANAGER
tax.profile                   ENUM      IN_GST|AE_VAT|NONE       (picks tax_rule rows, section 17)
bill.service_charge_percent   DECIMAL   0                        MANAGER
order.require_table_open      BOOL      false                    MANAGER  (section 16)
order.discount_max_percent    INT       20            PLATFORM · security
business_day.cutoff           TEXT      04:00                    (section 13)
notify.otp.sender             ENUM      MSG91|TWILIO|LOG         (names a bean)
payment.provider              ENUM      RAZORPAY|STRIPE|NONE     (names a bean)
```

`currency`, `timezone` and the locales are deliberately **not** in this list —
they are columns on `restaurant` (section 4), for the reason given there.

### A setting can name an implementation

This is how "no code change" and "no surprises" live together:

```java
public interface BillNumbering { String next(Restaurant r); }

@Component("billNumbering.SEQUENTIAL") class Sequential implements BillNumbering { }
@Component("billNumbering.DATEWISE")   class DateWise   implements BillNumbering { }
```

The setting's value names the bean. Both implementations live in `main`, both
are tested, and a client's choice is one row. The same pattern carries
`notify.otp.sender` and `payment.provider`. **No permanent branches, ever.**

> **Never store code in a setting.** Not a SQL fragment to fetch the allowed
> values, not an expression to evaluate, not a template with logic in it. The
> moment a configuration row contains something executable you have a code path
> that no test covers, no review reads, no stack trace points at, and no
> injection check protects. Allowed values are rows in a column; behaviour is a
> bean name that resolves to a class you wrote.

> **The honest limit.** A setting can only choose between behaviours that are
> already built. "Configurable from the database" does not mean new behaviour
> without a release — it means behaviour you have already written and tested can
> be turned on for one client without touching `main`, without a branch and
> without a deploy. *That* is the thing worth having. Anything beyond it is a
> plugin system, and a plugin system is how a small team loses a year.

### The settings your clients must not be able to weaken

Some of these knobs are security. Three protections:

1. **`security_sensitive = true` keys are `PLATFORM`-only** (section 10): step-up code,
   a typed reason, and they never appear on a manager's screen. One console
   screen lists every restaurant currently sitting below your own baseline, so
   a weakened client is visible rather than forgotten.
2. **A floor that configuration cannot cross, written in code and not in a
   setting.** `auth.mfa.required` may be switched off for a restaurant's
   `COUNTER` and `KITCHEN` accounts if the client insists — **never** for
   `MANAGER`, `OWNER` or `PLATFORM`. A setting that can disable its own
   protection is not a protection. The same applies to the audit log and to the
   RLS policies in section 5: they have no setting at all.
3. **Switching MFA off is a conversation, not a toggle.** Record the reason in
   the `reason` field and in writing with the client. If their counter staff are
   later phished, that row is the difference between an incident and an argument.

And the practical reason this one has to be configurable at all: SMS costs money
per sign-in. Fifteen staff signing in twice a day is nine hundred messages a
month. That is exactly why `auth.mfa.channel` exists — and why **TOTP, which is
free and works with no signal, should be what you offer first** (section 9).

---

**PART IV · BUILDING IT** — the implementation itself

---

## 16. The real problems this has to survive

Nothing below is hypothetical. Each line is something that happens in a working
restaurant, usually on a Saturday at nine o'clock, and the right-hand column is
where this design answers it. **If a change you are about to make would break a
row in this table, it is the wrong change.**

### At the table

| What happens | The answer |
|---|---|
| A new party sits down and sees the last party's cart | The **visit** is the unit, not the table. Settling closes the visit; the next scan opens a fresh one. Nothing is ever keyed on the table alone (section 17) |
| Four people, four phones, one table | One visit, many devices. Each joins through the same table token and adds to the same rounds — never a second parallel bill (`visit_device`) |
| The guest taps send twice, or the signal drops mid-send | An idempotency key per round, unique within the visit. The second attempt returns the first result instead of a second order |
| A dish runs out while the guest is choosing | The round is still accepted; that line comes back `UNAVAILABLE` and the guest is told at once. Never silently drop an item |
| "Cancel what I just sent" | Free while the round is `PLACED`. Once the kitchen has accepted it, only staff can cancel, with a reason, audited (section 21) |
| The guest carried the table card to another table | Staff move the visit to another table. Audited |
| Somebody scans from the street and sends a joke order | `order.require_table_open` (section 15): the counter opens the table before ordering is possible. Off in a quiet room, on for a footpath-facing one |
| **A fraudster pastes their own QR sticker over yours** | Real, and increasingly common. Three answers: the link **never takes payment** — paying is a separate step inside the app on your own domain; the domain is printed in readable text under the code so a guest can see where they are; and staff check the cards when they open. The token itself is random, so it cannot be guessed, only physically replaced (section 12) |
| An old phone, a flat battery, no data | The counter places the round for the table. This is a **first-class path, not a workaround** — a real share of your guests will never use the QR at all |
| The guest walks out without paying | Nothing auto-closes. A visit stays open until a human settles it |

### In the kitchen

| What happens | The answer |
|---|---|
| The tablet dies, or the wifi drops | Orders live on the server, never in the tablet. The board rebuilds on reload, the counter sees the same board, and a printer is an option (section 15) |
| Two cooks mark the same dish ready at the same moment | Forward-only, idempotent status transitions with a `version` column. The second one is a no-op, not an error |
| The board fills and an old ticket is missed | Oldest first, age shown on every ticket, over-time tickets marked |
| The restaurant's own internet fails | The guest's phone is on mobile data and keeps working — **nothing depends on the restaurant's LAN.** Only the kitchen tablet needs their wifi, which is exactly why the printer and the counter view exist |

### Money

| What happens | The answer |
|---|---|
| "Split the bill" — by item, by head, or just in two | Designed in from the start: a visit may have several bills, and a `round_line` can be billed exactly once (section 17). Retrofitting this is a rewrite |
| A staff member voids served items and pockets the cash | The classic restaurant fraud. Every void and discount carries a mandatory reason, is audited, and lands on a daily report the owner actually reads (section 21) |
| A manager gives a friend 50% off | Discounts are role-limited and capped by a setting (section 15), and every one records who approved it and why |
| Cash and UPI on the same bill | A bill has many `payment` rows. Part payment is normal, not an edge case |
| A price changes mid-meal | The price is copied onto the round line at the moment of ordering. A bill is never recomputed from today's menu |
| "Where did last Tuesday's four thousand go?" | A day close that reconciles, on a business date with a configurable cut-off, so a 2am closing lands on the right day (section 13) |
| The bill has to be a legal invoice | GSTIN, invoice number and date, CGST and SGST shown separately — see the tax note at the end of section 17 |

### The business

| What happens | The answer |
|---|---|
| A cook leaves on bad terms | Named accounts only, disabled in one click, every session revoked (section 9) |
| "Who deleted the paneer tikka?" | The audit log answers it, and you can show the client (section 21) |
| A client tries it for two months and leaves | The export endpoint. Their data is theirs (section 23) |
| One client wants something nobody else wants | A feature or a setting, never a branch (sections 11 and 15) |
| Two clients ring you at 8pm on the same evening | One codebase, one deploy. You fix it once (section 1) |

---

## 17. The database, table by table

Every table here carries `restaurant_id`, an RLS policy (section 5) and the composite
foreign keys of section 4. The DDL below leaves the policy statements out only to stay
readable — **the migration does not.**

### The schema at a glance

Five groups. Follow the arrows from `restaurant` and you can reach every row in
the system; there is no way in that starts anywhere else.

```mermaid
flowchart TB
    ORG["organisation"]
    RES["restaurant<br/>THE TENANT"]

    subgraph MENU["The menu — written weekly, read thousands of times"]
      MC["menu_category"]
      DISH["dish"]
      VAR["dish_variant<br/>half · full"]
      AG["addon_group"]
      ADD["addon"]
      PHO["dish_photo"]
      TR["dish_translation"]
    end

    subgraph ORDER["The ordering path — the hot path"]
      TBL["dining_table<br/>+ qr_token"]
      VIS["visit<br/>one party, one sitting"]
      VD["visit_device"]
      RND["round<br/>one batch to the kitchen"]
      RL["round_line<br/>price copied at order time"]
      RLA["round_line_addon"]
    end

    subgraph MONEY["Money — the part an auditor reads"]
      TAX["tax_rule<br/>a rate change is a new row"]
      BILL["bill"]
      BL["bill_line"]
      BTL["bill_tax_line"]
      ADJ["bill_adjustment<br/>reason required"]
      PAY["payment<br/>cash + UPI on one bill"]
    end

    subgraph TRUST["Trust — who did what"]
      USR["app_user"]
      SES["user_session"]
      CHAL["login_challenge"]
      AUD["audit_log<br/>append only"]
      EVT["domain_event<br/>the outbox · section 22"]
    end

    subgraph CONF["Configuration — how this client differs"]
      PLAN["plan · plan_feature"]
      FEAT["feature · restaurant_feature"]
      SDEF["setting_def · restaurant_setting"]
    end

    ORG -->|"1 : n"| RES
    RES --> MC
    MC -->|"1 : n"| DISH
    DISH --> VAR
    DISH --> PHO
    DISH --> TR
    DISH --> AG
    AG -->|"1 : n"| ADD
    RES --> TBL
    TBL -->|"one OPEN visit at a time"| VIS
    VIS --> VD
    VIS -->|"1 : n"| RND
    RND -->|"1 : n"| RL
    RL --> RLA
    DISH -.->|"price copied, never joined"| RL
    RES --> TAX
    VIS -->|"1 : n — a split bill"| BILL
    BILL --> BL
    BILL --> BTL
    BILL --> ADJ
    BILL --> PAY
    RL -->|"billed exactly once"| BL
    TAX -.-> BTL
    RES --> USR
    USR --> SES
    USR --> CHAL
    RES --> AUD
    RES --> EVT
    RES --> PLAN
    RES --> FEAT
    RES --> SDEF

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class ORG,RES guard
    class MC,DISH,VAR,AG,ADD,PHO,TR app
    class TBL,VIS,VD,RND,RL,RLA guest
    class TAX,BILL,BL,BTL,ADJ,PAY data
    class USR,SES,CHAL,AUD,EVT staff
    class PLAN,FEAT,SDEF plat
```

### Conventions, applied without exception

| Rule | Why |
|---|---|
| `id uuid PRIMARY KEY`, generated in the application | Never guessable, never collides, safe to export and move (section 13) |
| Singular `snake_case` table names; `_id`, `_at`, `_minor` suffixes | You can read a query out loud and know what everything is |
| `UNIQUE (id, restaurant_id)` on every tenant table | The anchor for the composite foreign keys in section 4 |
| Money is `bigint` named `*_minor` | Paise. Never `float`, never `double`, never rupees |
| Enums are `text` + a `CHECK`, never a PostgreSQL `enum` type | Adding a value is one line in a migration instead of a type rewrite |
| `created_at`, `updated_at` on everything; `created_by`, `updated_by` where a human did it | Half of support is "when did this change" |
| `version int` on any row two people can edit at once | Optimistic locking. JPA's `@Version`, and the second writer is told, not silently overwritten |
| `archived_at` instead of `DELETE` for menu data | A bill from March still points at a dish you removed in June. Deleting it would break history |
| Every `CHECK` you can express, expressed | A constraint is a bug that can never ship |
| **One name, one type, for one concept** — across every table | `created_by` must not be `int` here and `varchar` there, and "last changed" must not be `updated_at` in some tables and `modified_at` in others |
| **Booleans are `boolean`** | Not `char(1)` holding `'Y'`/`'N'`. A flag that can hold `'y'`, `'N'`, `' '` or `NULL` has four states and a bug in every one of them |
| **A status column is one width with one `CHECK`** | A free-text `varchar(100)` status accumulates `'Cancelled'`, `'CANCELLED'` and `'cancel'` within a year |
| **`restaurant_id` is `NOT NULL` and the first column of an index** | A nullable tenant column means a row that belongs to nobody; an unindexed one means every tenant query scans the table |

### Already defined elsewhere

| Tables | Section |
|---|---|
| `organisation`, `restaurant`, `dining_table` | section 4 |
| `app_user`, `login_challenge`, `user_session`, `user_password_history` | section 9 |
| `feature`, `plan`, `plan_feature`, `restaurant_feature` | section 11 |
| `setting_def`, `restaurant_setting` | section 15 |
| `domain_event` | section 22 |

### The menu

```sql
CREATE TABLE menu_category (
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  name          text NOT NULL,
  sort_order    int  NOT NULL DEFAULT 0,
  archived_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  version       int  NOT NULL DEFAULT 0,
  UNIQUE (restaurant_id, name),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE dish (
  id                uuid PRIMARY KEY,
  restaurant_id     uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  category_id       uuid NOT NULL,
  name              text NOT NULL,
  description       text,
  price_minor       bigint NOT NULL CHECK (price_minor >= 0),
  food_type         text NOT NULL CHECK (food_type IN ('VEG','NON_VEG','EGG')),
  spice_level       int CHECK (spice_level BETWEEN 0 AND 3),
  prep_minutes      int CHECK (prep_minutes > 0),
  available         boolean NOT NULL DEFAULT true,
  unavailable_until timestamptz,          -- "back tomorrow", without anyone remembering
  hsn_code          text,                 -- for the GST invoice
  sort_order        int NOT NULL DEFAULT 0,
  archived_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  version           int NOT NULL DEFAULT 0,
  FOREIGN KEY (category_id, restaurant_id)
      REFERENCES menu_category (id, restaurant_id),
  UNIQUE (restaurant_id, category_id, name),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE dish_variant (                -- Half / Full, 250ml / 500ml
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  dish_id       uuid NOT NULL,
  name          text NOT NULL,
  price_minor   bigint NOT NULL CHECK (price_minor >= 0),
  sort_order    int NOT NULL DEFAULT 0,
  archived_at   timestamptz,
  FOREIGN KEY (dish_id, restaurant_id)
      REFERENCES dish (id, restaurant_id) ON DELETE CASCADE,
  UNIQUE (dish_id, name),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE addon_group (                 -- 'Extras', 'Choose a gravy'
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  name          text NOT NULL,
  min_select    int NOT NULL DEFAULT 0,
  max_select    int NOT NULL DEFAULT 1,
  CHECK (max_select >= min_select),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE addon (
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  group_id      uuid NOT NULL,
  name          text NOT NULL,
  price_minor   bigint NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  available     boolean NOT NULL DEFAULT true,
  FOREIGN KEY (group_id, restaurant_id)
      REFERENCES addon_group (id, restaurant_id) ON DELETE CASCADE,
  UNIQUE (id, restaurant_id)
);

CREATE TABLE dish_addon_group (
  restaurant_id uuid NOT NULL,
  dish_id       uuid NOT NULL,
  group_id      uuid NOT NULL,
  PRIMARY KEY (dish_id, group_id),
  FOREIGN KEY (dish_id, restaurant_id)  REFERENCES dish (id, restaurant_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, restaurant_id) REFERENCES addon_group (id, restaurant_id) ON DELETE CASCADE
);

CREATE TABLE dish_photo (
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  dish_id       uuid NOT NULL,
  storage_key   text NOT NULL,            -- object storage path. Never the bytes (section 14)
  width         int NOT NULL,
  height        int NOT NULL,
  bytes         int NOT NULL,
  sort_order    int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (dish_id, restaurant_id)
      REFERENCES dish (id, restaurant_id) ON DELETE CASCADE,
  UNIQUE (id, restaurant_id)
);

CREATE TABLE dish_translation (            -- section 13
  restaurant_id uuid NOT NULL,
  dish_id       uuid NOT NULL,
  locale        text NOT NULL,            -- 'hi-IN'
  name          text NOT NULL,
  description   text,
  PRIMARY KEY (dish_id, locale),
  FOREIGN KEY (dish_id, restaurant_id)
      REFERENCES dish (id, restaurant_id) ON DELETE CASCADE
);
```

Three decisions worth defending:

- **`dish.price_minor` is the "from" price when variants exist.** The menu shows
  it; the order always carries a variant id and the variant's own price.
- **`food_type` is `NOT NULL`.** On an Indian menu the veg / non-veg mark is the
  single most-looked-at thing on the page. It is not optional and it is not a tag.
- **`unavailable_until`** saves the conversation that otherwise happens every
  morning: "somebody forgot to switch the paneer back on."

### The ordering path

```sql
CREATE TABLE visit (                       -- one party, one sitting
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  table_id      uuid NOT NULL,
  code          text NOT NULL,             -- 'V-0412', short enough to say out loud
  status        text NOT NULL CHECK (status IN ('OPEN','BILLED','CLOSED','ABANDONED')),
  guest_count   int CHECK (guest_count > 0),
  opened_by     uuid,                      -- NULL when a guest opened it by scanning
  opened_at     timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz,
  business_date date NOT NULL,             -- computed with the cut-off from section 13
  version       int NOT NULL DEFAULT 0,
  FOREIGN KEY (table_id, restaurant_id)
      REFERENCES dining_table (id, restaurant_id),
  UNIQUE (restaurant_id, code),
  UNIQUE (id, restaurant_id)
);

-- One open visit per table. Enforced by PostgreSQL, not by hoping.
CREATE UNIQUE INDEX visit_one_open_per_table
    ON visit (restaurant_id, table_id) WHERE status = 'OPEN';

CREATE TABLE visit_device (                -- the phones at the table
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  visit_id      uuid NOT NULL,
  label         text,                      -- 'Phone 2'. Never a name, never a number
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (visit_id, restaurant_id)
      REFERENCES visit (id, restaurant_id) ON DELETE CASCADE,
  UNIQUE (id, restaurant_id)
);

CREATE TABLE round (                       -- one batch sent to the kitchen
  id               uuid PRIMARY KEY,
  restaurant_id    uuid NOT NULL,
  visit_id         uuid NOT NULL,
  no               int  NOT NULL,          -- 1, 2, 3 within the visit
  status           text NOT NULL CHECK (status IN
                     ('PLACED','ACCEPTED','READY','SERVED','CANCELLED')),
  placed_by_device uuid,                   -- one of these two is always NULL
  placed_by_user   uuid,
  idempotency_key  text NOT NULL,
  note             text,                   -- 'less spicy'
  placed_at        timestamptz NOT NULL DEFAULT now(),
  accepted_at      timestamptz,
  ready_at         timestamptz,
  served_at        timestamptz,
  cancelled_at     timestamptz,
  cancelled_by     uuid,
  cancel_reason    text,
  version          int NOT NULL DEFAULT 0,
  FOREIGN KEY (visit_id, restaurant_id)
      REFERENCES visit (id, restaurant_id) ON DELETE CASCADE,
  UNIQUE (visit_id, no),
  UNIQUE (visit_id, idempotency_key),      -- the double-tap guard, in the database
  UNIQUE (id, restaurant_id),
  CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL),
  CHECK (num_nonnulls(placed_by_device, placed_by_user) = 1)   -- a guest OR a staff member
);

CREATE TABLE round_line (
  id               uuid PRIMARY KEY,
  restaurant_id    uuid NOT NULL,
  round_id         uuid NOT NULL,
  dish_id          uuid NOT NULL,
  variant_id       uuid,
  name_snapshot    text NOT NULL,          -- exactly what the guest saw
  qty              int  NOT NULL CHECK (qty > 0),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  status           text NOT NULL CHECK (status IN
                     ('ORDERED','COOKING','READY','SERVED','UNAVAILABLE','CANCELLED')),
  note             text,
  FOREIGN KEY (round_id, restaurant_id)   REFERENCES round (id, restaurant_id) ON DELETE CASCADE,
  FOREIGN KEY (dish_id, restaurant_id)    REFERENCES dish (id, restaurant_id),
  FOREIGN KEY (variant_id, restaurant_id) REFERENCES dish_variant (id, restaurant_id),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE round_line_addon (
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  line_id       uuid NOT NULL,
  addon_id      uuid NOT NULL,
  name_snapshot text NOT NULL,
  price_minor   bigint NOT NULL,
  FOREIGN KEY (line_id, restaurant_id)  REFERENCES round_line (id, restaurant_id) ON DELETE CASCADE,
  FOREIGN KEY (addon_id, restaurant_id) REFERENCES addon (id, restaurant_id),
  UNIQUE (id, restaurant_id)
);
```

`name_snapshot` and `unit_price_minor` on the line are the whole reason a bill
from March still prints correctly in June. **A bill is never recomputed from the
current menu** — if you ever find yourself joining a bill to `dish` to get a
price, something has gone wrong.

### Money

```sql
CREATE TABLE tax_rule (          -- the tax profile of section 15, as rows rather than a percent
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  name          text NOT NULL,             -- 'CGST', 'SGST', 'VAT'
  percent       numeric(5,2) NOT NULL CHECK (percent >= 0),
  mode          text NOT NULL CHECK (mode IN ('ADDED','INCLUDED')),
  applies_to    text NOT NULL CHECK (applies_to IN
                    ('ALL','FOOD','DRINK','SERVICE_CHARGE')),
  compound_on   uuid,                      -- NULL = on the line subtotal;
                                           -- else on another rule's amount
  effective_from date NOT NULL,
  effective_to   date,                     -- a rate change is a NEW ROW, never an edit
  sort_order    int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (compound_on, restaurant_id) REFERENCES tax_rule (id, restaurant_id),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE bill (
  id              uuid PRIMARY KEY,
  restaurant_id   uuid NOT NULL,
  visit_id        uuid NOT NULL,           -- several bills per visit = a split bill
  invoice_no      text NOT NULL,           -- the legal invoice number
  status          text NOT NULL CHECK (status IN ('DRAFT','ISSUED','SETTLED','VOID')),
  subtotal_minor  bigint NOT NULL,
  discount_minor  bigint NOT NULL DEFAULT 0,
  tax_minor       bigint NOT NULL,
  round_off_minor bigint NOT NULL DEFAULT 0,
  total_minor     bigint NOT NULL,
  currency        char(3) NOT NULL,
  business_date   date NOT NULL,
  gstin_snapshot  text,                    -- the restaurant's GSTIN as it was that day
  issued_at       timestamptz, issued_by  uuid,
  settled_at      timestamptz, settled_by uuid,
  voided_at       timestamptz, voided_by  uuid, void_reason text,
  version         int NOT NULL DEFAULT 0,
  FOREIGN KEY (visit_id, restaurant_id) REFERENCES visit (id, restaurant_id),
  UNIQUE (restaurant_id, invoice_no),
  UNIQUE (id, restaurant_id),
  CHECK (total_minor = subtotal_minor - discount_minor + tax_minor + round_off_minor),
  CHECK (status <> 'VOID' OR void_reason IS NOT NULL)
);

CREATE TABLE bill_line (
  id               uuid PRIMARY KEY,
  restaurant_id    uuid NOT NULL,
  bill_id          uuid NOT NULL,
  round_line_id    uuid,                   -- NULL for a manually added line
  description      text NOT NULL,
  hsn_code         text,
  qty              int NOT NULL CHECK (qty > 0),
  unit_price_minor bigint NOT NULL,
  line_total_minor bigint NOT NULL,
  FOREIGN KEY (bill_id, restaurant_id)       REFERENCES bill (id, restaurant_id) ON DELETE CASCADE,
  FOREIGN KEY (round_line_id, restaurant_id) REFERENCES round_line (id, restaurant_id),
  UNIQUE (round_line_id),                  -- an item can be billed exactly once
  UNIQUE (id, restaurant_id)
);

CREATE TABLE bill_tax_line (
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  bill_id       uuid NOT NULL,
  rule_id       uuid,                      -- which tax_rule produced this line
  name          text NOT NULL,             -- 'CGST', 'SGST' — copied, not joined
  percent       numeric(5,2) NOT NULL,     -- the rate ON THE DAY, copied
  base_minor    bigint NOT NULL,
  amount_minor  bigint NOT NULL,
  FOREIGN KEY (bill_id, restaurant_id) REFERENCES bill (id, restaurant_id) ON DELETE CASCADE,
  FOREIGN KEY (rule_id, restaurant_id) REFERENCES tax_rule (id, restaurant_id),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE bill_adjustment (
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  bill_id       uuid NOT NULL,
  kind          text NOT NULL CHECK (kind IN
                  ('DISCOUNT_PERCENT','DISCOUNT_AMOUNT','COMP','SERVICE_CHARGE','TIP')),
  rate_or_amount numeric(10,2) NOT NULL,   -- a percent, or a figure in major units
  amount_minor  bigint NOT NULL,
  reason        text NOT NULL,             -- never optional. See section 16
  approved_by   uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (bill_id, restaurant_id) REFERENCES bill (id, restaurant_id) ON DELETE CASCADE,
  UNIQUE (id, restaurant_id)
);

CREATE TABLE payment (
  id                  uuid PRIMARY KEY,
  restaurant_id       uuid NOT NULL,
  bill_id             uuid NOT NULL,
  method              text NOT NULL CHECK (method IN ('CASH','UPI','CARD','WALLET','OTHER')),
  amount_minor        bigint NOT NULL CHECK (amount_minor > 0),
  reference           text,                -- UPI reference, terminal slip number
  provider_payment_id text,                -- when a gateway was used (section 13)
  taken_by            uuid,
  taken_at            timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (bill_id, restaurant_id) REFERENCES bill (id, restaurant_id),
  UNIQUE (id, restaurant_id)
);
```

Three of those constraints are doing real work:

- `CHECK (total_minor = subtotal - discount + tax + round_off)` — **the database
  refuses a bill that does not add up.** No arithmetic bug can ever be printed.
- `UNIQUE (round_line_id)` on `bill_line` — the same dish cannot land on two
  halves of a split bill. That is the bug every split-bill feature ships with.
- `reason text NOT NULL` on `bill_adjustment` — an unexplained discount cannot
  be written at all.

### Trust

```sql
CREATE TABLE audit_log (                   -- append-only. See section 21
  id            uuid PRIMARY KEY,
  restaurant_id uuid,                      -- NULL only for platform-wide actions
  at            timestamptz NOT NULL DEFAULT now(),
  actor_kind    text NOT NULL CHECK (actor_kind IN ('USER','GUEST','SYSTEM','API_KEY')),
  actor_id      uuid,
  actor_role    text,
  action         text NOT NULL,            -- 'DISH_PRICE_CHANGED', 'ROUND_CANCELLED'
  entity_type    text,
  entity_id      uuid,
  before         jsonb,
  after          jsonb,
  changed_fields text[],                   -- ['price_minor'] — indexed, see below
  reason         text,
  app_version    text NOT NULL,            -- which build was running
  request_id     text,
  ip             inet,
  user_agent     text
);

CREATE INDEX ON audit_log USING gin (changed_fields);
```

Two of those columns are worth more than they look:

- **`changed_fields`** turns *"who has ever changed this dish's price"* into one
  indexed query. Storing only `before`/`after` as JSON keeps each change atomic
  and readable, which is right — but without this column the only way to answer
  that question is to read every row for that entity and diff them yourself.
- **`app_version`** answers *"which build was running when this row changed"*
  without cross-referencing a deployment log that you will not have kept.

```sql

CREATE TABLE api_key (                     -- section 22
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  label         text NOT NULL,
  key_hash      text NOT NULL,             -- the key itself is shown once and never stored
  scopes        text[] NOT NULL DEFAULT '{}',
  last_used_at  timestamptz,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, restaurant_id)
);

CREATE TABLE import_batch (                -- section 10, bulk load
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  filename      text NOT NULL,
  storage_key   text NOT NULL,             -- the original file, kept
  kind          text NOT NULL,             -- 'MENU', 'TABLES'
  status        text NOT NULL CHECK (status IN ('DRY_RUN','APPLIED','FAILED')),
  rows_total    int, rows_ok int, rows_failed int,
  result        jsonb,                     -- per-line outcome, so a bad import is explainable
  run_by        uuid NOT NULL,
  run_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, restaurant_id)
);
```

### The status machines

```mermaid
stateDiagram-v2
    direction LR
    state "visit — one party, one sitting" as V {
        [*] --> OPEN : guest scans the card
        OPEN --> BILLED : counter issues the bill
        BILLED --> CLOSED : paid in full
        OPEN --> ABANDONED : nothing ordered, staff clears the table
        CLOSED --> [*]
        ABANDONED --> [*]
    }
    classDef live fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class OPEN,BILLED live
    class CLOSED good
    class ABANDONED bad
```

```mermaid
stateDiagram-v2
    direction LR
    state "round — one batch sent to the kitchen" as R {
        [*] --> PLACED : guest sends it
        PLACED --> ACCEPTED : the cook takes it
        ACCEPTED --> READY : everything cooked
        READY --> SERVED : it reaches the table
        PLACED --> CANCELLED : free for the guest
        ACCEPTED --> CANCELLED : staff only, reason required
        SERVED --> [*]
        CANCELLED --> [*]
    }
    classDef live fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class PLACED,ACCEPTED,READY live
    class SERVED good
    class CANCELLED bad
```

```mermaid
stateDiagram-v2
    direction LR
    state "round_line — one dish within a round" as L {
        [*] --> ORDERED
        ORDERED --> COOKING
        COOKING --> READY
        READY --> SERVED
        ORDERED --> UNAVAILABLE : ran out, guest told at once
        ORDERED --> CANCELLED : reason required
        COOKING --> CANCELLED : reason required
        SERVED --> [*]
        UNAVAILABLE --> [*]
        CANCELLED --> [*]
    }
    classDef live fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class ORDERED,COOKING,READY live
    class SERVED good
    class UNAVAILABLE,CANCELLED bad
```

```mermaid
stateDiagram-v2
    direction LR
    state "bill — the legal document" as B {
        [*] --> DRAFT
        DRAFT --> ISSUED : invoice number allocated
        ISSUED --> SETTLED : payments cover the total
        ISSUED --> VOID : reason required, audited
        SETTLED --> [*]
        VOID --> [*]
    }
    classDef live fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class DRAFT,ISSUED live
    class SETTLED good
    class VOID bad
```

**A transition that is not drawn above is a bug**, and the service layer rejects
it with a named error code (section 19), never with a stack trace. Write one
`canTransition(from, to)` table in code and let every status change go through
it — the alternative is the same `if` repeated in nine places, eight of which
stay correct.

### Indexes to create on day one

```sql
CREATE INDEX ON dish          (restaurant_id, category_id) WHERE archived_at IS NULL;
CREATE INDEX ON round         (restaurant_id, visit_id);
CREATE INDEX ON round         (restaurant_id, status) WHERE status IN ('PLACED','ACCEPTED');
CREATE INDEX ON round_line    (restaurant_id, round_id);
CREATE INDEX ON visit         (restaurant_id, business_date);
CREATE INDEX ON bill          (restaurant_id, business_date);
CREATE INDEX ON bill          (restaurant_id, status) WHERE status <> 'SETTLED';
CREATE INDEX ON payment       (restaurant_id, taken_at);
CREATE INDEX ON audit_log     (restaurant_id, at DESC);
CREATE INDEX ON audit_log     (restaurant_id, entity_type, entity_id, at DESC);
CREATE INDEX ON domain_event  (delivered_at) WHERE delivered_at IS NULL;
```

Every one leads with `restaurant_id`, because **every query begins there** — the
RLS predicate in section 5 puts it in front of your `WHERE` clause whether you wrote it
or not. The partial indexes matter most: the kitchen board and the open-bills
list stay the same speed in year three as on day one.

### Money, tax and the Indian invoice

Arithmetic rules, and they are not negotiable:

- Work in `bigint` paise end to end. Convert to rupees once, at the edge, for
  display and for the printed bill.
- Compute tax per line, then sum. Never compute it on the rounded total.
- Round **once**, at the end, into `round_off_minor`, so the printed bill and the
  stored total can never disagree.
- **A rate change is a new `tax_rule` row with a new `effective_from`, never an edit
  to the old one.** Edit the row and reprinting March's bill quietly applies
  June's rate — which is the kind of thing an auditor finds and you cannot explain.
- Store the percent you used on `bill_tax_line`. When a rate changes, old bills
  must still reprint exactly as they were issued.

For India, as of this writing: a standalone restaurant charges **5% GST
(2.5% CGST + 2.5% SGST) with no input tax credit**, while restaurants inside
"specified premises" — broadly hotels whose room tariff passed ₹7,500 in the
previous year — charge 18% with ITC. Rule 46 of the CGST Rules sets what a tax
invoice must carry, including the GSTIN, the invoice number and date, and CGST
and SGST shown separately for an intra-state sale. E-invoicing currently starts
at ₹5 crore aggregate turnover and applies to B2B supplies, which is why a
restaurant's B2C bills are normally outside it — but a corporate or catering
client is not.

> Treat the paragraph above as a starting point, not as advice. Rates and
> thresholds change, the sources for it are commercial tax blogs rather than the
> CBIC notifications themselves, and a client's own accountant is the authority
> for their bill. That is exactly why the tax profile is a setting (section 15) and the
> percent is stored per bill, rather than a number typed into the code.

### A test that keeps the schema honest

Conventions decay quietly. One table gets created in a hurry without
`restaurant_id`, a column comes back as `varchar` where it was `int` everywhere
else, somebody forgets the RLS policy — and nothing fails, so nobody notices for
two years. Make the schema prove itself instead:

Two short lists first, because a rule with no stated exceptions gets switched
off the first time it is inconvenient. **These are the only exceptions, and each
one is in the list because of a reason written next to it.**

```sql
-- tables that belong to no restaurant, by design
CREATE VIEW global_table(name, why) AS VALUES
  ('organisation',          'owns restaurants; is not owned by one'),
  ('restaurant',            'IS the tenant'),
  ('setting_def',           'the catalogue of settings that exist'),
  ('feature',               'the catalogue of features that exist'),
  ('plan'),                 -- and plan_feature: the price list, shared by all
  ('plan_feature'),
  ('login_challenge',       'half a sign-in; reached only by its own id'),
  ('user_password_history', 'reached only through app_user'),
  ('flyway_schema_history');

-- tables where restaurant_id is NULLABLE, by design
CREATE VIEW nullable_tenant(name, why) AS VALUES
  ('audit_log',    'NULL marks a platform-wide action — invisible to every client'),
  ('user_session', 'NULL for a PLATFORM session, which belongs to no restaurant');
```

```sql
-- every one of these must return zero rows. Run it as a test, in CI.

-- 1. a business table with no tenant column
SELECT t.table_name FROM information_schema.tables t
 WHERE t.table_schema='public' AND t.table_type='BASE TABLE'
   AND t.table_name NOT IN (SELECT name FROM global_table)
   AND NOT EXISTS (SELECT 1 FROM information_schema.columns c
                    WHERE c.table_name=t.table_name AND c.column_name='restaurant_id');

-- 2. a tenant table with no row-level security
SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity
   AND EXISTS (SELECT 1 FROM information_schema.columns k
                WHERE k.table_name=c.relname AND k.column_name='restaurant_id');

-- 3. restaurant_id nullable where it has no business being
SELECT table_name FROM information_schema.columns
 WHERE column_name='restaurant_id' AND is_nullable='YES'
   AND table_name NOT IN (SELECT name FROM nullable_tenant);

-- 4. restaurant_id that does not lead an index
SELECT c.table_name FROM information_schema.columns c
 WHERE c.column_name='restaurant_id'
   AND NOT EXISTS (
     SELECT 1 FROM pg_index i JOIN pg_class t ON t.oid=i.indrelid
      WHERE t.relname=c.table_name
        AND (SELECT attname FROM pg_attribute
              WHERE attrelid=i.indrelid AND attnum=i.indkey[0]) = 'restaurant_id');

-- 5. one column name carrying two different types
SELECT column_name, count(DISTINCT data_type) k
  FROM information_schema.columns WHERE table_schema='public'
 GROUP BY column_name HAVING count(DISTINCT data_type) > 1;

-- 6. a table with no primary key
SELECT t.table_name FROM information_schema.tables t
 WHERE t.table_schema='public' AND t.table_type='BASE TABLE'
   AND NOT EXISTS (SELECT 1 FROM information_schema.table_constraints k
                    WHERE k.table_name=t.table_name AND k.constraint_type='PRIMARY KEY');

-- 7. money that is not an integer
SELECT table_name, column_name FROM information_schema.columns
 WHERE column_name LIKE '%\_minor' AND data_type <> 'bigint';
```

Seven queries, one test class, and the day somebody adds a table without a
tenant or a policy the build says so — while the change is still one file,
instead of three years later when it is four hundred tables and nobody dares
touch it.

> **Query 5 is the one that will surprise you.** It is also the one that caught
> four real clashes while this document was being written: a session's `id` that
> was `text` while every other `id` was `uuid`; a `value` that was `jsonb` in
> one table and `numeric` in another; a `valid_from` that was a `timestamptz`
> for a feature trial and a `date` for a tax rate; and a `number` that was an
> `int` for a table and `text` for an invoice. Each is harmless alone. Together
> they are how a schema stops being readable. They were renamed —
> `token_hash`, `rate_or_amount`, `effective_from`, `invoice_no` — before a
> single row existed, which is the only cheap time to do it.

### What never goes in this database

- Images and files — object storage, `storage_key` only (section 14).
- Guest names, phone numbers or emails. The guest has no account and we ask for
  nothing (section 9). There is nothing of theirs to leak, and that is a feature.
- Card numbers, UPI PINs, anything a payment provider should hold. Store the
  provider's reference, never the instrument.
- Passwords or tokens in the clear — hashes only (section 9).
- Anything you would not want to read aloud to the client whose row it is.

---

## 18. The Java side — layers, and the CO / VO / DTO rule

### The package tree

Package by feature, so a bug report maps to one folder:

```
com.sonkar.tableqr
├── common/
│   ├── tenant/    TenantContext, the filter, the set_config plumbing (sections 5 and 6)
│   ├── error/     the exception hierarchy, ErrorCode, the one advice (section 19)
│   ├── audit/     the audit writer (section 21)
│   ├── web/       ApiResponse, the request-id filter, the idempotency filter
│   └── util/      Money, BusinessDate, Ids
├── auth/          password step, OTP step, sessions, lockouts, rate limiting (section 9)
├── user/          app_user, roles, phone verification
├── setting/       the registry, resolution, typed accessors, the cache (section 15)
├── feature/       the catalogue, resolution, @RequiresFeature (section 11)
├── restaurant/
├── menu/          categories, dishes, variants, add-ons, photos, availability
├── table/         dining tables, QR tokens
├── order/         visits, devices, rounds, lines, the status machine
├── billing/       bills, adjustments, tax, payments, day close
├── report/        read-only, organisation-scoped (section 8)
├── platform/      your console. PLATFORM only, and nothing else imports it (section 10)
└── integration/   outbox delivery, webhooks, API keys (section 22)
```

And inside one feature folder, always the same five:

```
order/
├── web/
│   ├── RoundController.java
│   ├── co/    PlaceRoundCO.java, CancelRoundCO.java
│   └── vo/    RoundVO.java, KitchenTicketVO.java
├── service/
│   ├── RoundService.java
│   ├── RoundStatusMachine.java
│   └── dto/   RoundSummaryDTO.java
├── repo/      RoundRepository.java, RoundLineRepository.java
└── domain/    Round.java, RoundLine.java, RoundStatus.java
```

`common/` is the only package that knows how tenancy works. Everything else just
asks for `TenantContext`.

### The three object types

| | Direction | Suffix | Shape | Carries |
|---|---|---|---|---|
| **CO** — command object | browser → server | `…CO` | `record`, immutable | only what the user typed or tapped |
| **VO** — view object | server → browser | `…VO` | `record`, immutable | only what that one screen draws |
| **DTO** | service → service, inside the server | `…DTO` | `record`, immutable | whatever those two services agreed |

Seven rules, and the whole layering holds together on them:

1. **An entity never leaves the service layer.** A controller that imports
   `Round` is a bug, and the ArchUnit test below fails the build for it.
2. **A CO never carries `restaurantId`, a user id, a price or a status.** The
   tenant comes from the session (section 6), the price from the menu, the status from
   the machine. Anything the browser can send, the browser can lie about.
3. **A VO never carries a hash, a token, an internal id you did not mean to
   publish, or a field the screen does not use.** Needing one more field is a
   reason to write a second VO, not to widen the first "for later".
4. **A DTO has no Jackson and no JPA annotations.** The moment it has either, it
   is a VO or an entity wearing the wrong suffix.
5. **Validation annotations live on the CO**, never on the entity. By the time
   you build an entity the input is already trusted.
6. **One mapper per feature, plain static methods.** Hand-written mappers are
   boring and debuggable; reach for MapStruct when there are twenty of them, and
   not for a VO that is shaping data for a screen.
7. **Always the suffix.** `PlaceRoundCO`, `RoundVO`, `RoundSummaryDTO`. A class
   with no suffix is an entity or a service, and you can tell from the import
   line alone.

### One request, end to end

`POST /api/v1/visits/{visitId}/rounds` — a guest sends a round to the kitchen.

```mermaid
flowchart LR
    REQ[/"JSON from the phone"/]
    CO["PlaceRoundCO<br/>web/co — what a phone may say.<br/>No restaurant_id, no price"]
    CTL["RoundController<br/>validates, no business rules"]
    TEN{{"TenantContext · section 6<br/>restaurant_id from the session"}}
    FEAT{{"@RequiresFeature · section 11<br/>off means 404"}}
    SVC["RoundService @Transactional<br/>status machine, price from the menu,<br/>idempotency key"]
    REPO["RoundRepository<br/>…AndRestaurantId only"]
    DB[("PostgreSQL<br/>RLS re-checks the tenant · section 5")]
    AUD[("audit_log + domain_event<br/>same transaction sections 21 and 22")]
    VO["RoundVO<br/>web/vo — what the phone is shown"]
    RES[/"JSON back to the phone"/]

    REQ --> CO --> CTL
    TEN --> CTL
    CTL --> FEAT --> SVC
    SVC --> REPO --> DB
    SVC --> AUD
    SVC --> VO --> RES

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class REQ,RES guest
    class CO,CTL,SVC,REPO,VO app
    class TEN,FEAT guard
    class DB,AUD data
```

**A CO never travels past the service boundary, and a VO is never built in a
service.** That one rule is why you can tell, from a class name alone, which
direction the data is going.

```java
// web/co/PlaceRoundCO.java  — exactly what a phone is allowed to say
public record PlaceRoundCO(
        @NotEmpty @Size(max = 50) List<Item> items,
        @Size(max = 200)          String note,
        @NotBlank @Size(max = 64) String idempotencyKey) {

    public record Item(
            @NotNull        UUID dishId,
                            UUID variantId,
            @Min(1) @Max(99) int qty,
                            List<UUID> addonIds,
            @Size(max = 120) String note) {}
}
// note what is absent: restaurantId, any price, any status, who placed it
```

```java
// web/RoundController.java — thin, on purpose
@RestController
@RequestMapping("/api/v1/visits/{visitId}/rounds")
@RequiredArgsConstructor
class RoundController {

    private final RoundService rounds;

    @PostMapping
    ApiResponse<RoundVO> place(@PathVariable UUID visitId,
                               @Valid @RequestBody PlaceRoundCO co) {
        return ApiResponse.ok(rounds.place(visitId, co));
    }
}
```

No `@Transactional`, no repository, no `if`. **When a controller method grows a
second statement, that statement belongs in the service.**

```java
// service/RoundService.java — the only place the rules live
@Service
@RequiredArgsConstructor
public class RoundService {

    private final VisitRepository visits;
    private final DishRepository  dishes;
    private final RoundRepository rounds;
    private final TenantContext   tenant;
    private final AuditWriter     audit;
    private final EventWriter     events;

    @Transactional
    public RoundVO place(UUID visitId, PlaceRoundCO co) {

        Visit visit = visits.findByIdAndRestaurantId(visitId, tenant.restaurantId())
                .orElseThrow(() -> new NotFoundException(ErrorCode.VISIT_NOT_FOUND));

        if (visit.getStatus() != VisitStatus.OPEN)
            throw new ConflictException(ErrorCode.VISIT_NOT_OPEN);

        // the double-tap guard from section 16, settled before any work is done
        var existing = rounds.findByVisitIdAndIdempotencyKey(visitId, co.idempotencyKey());
        if (existing.isPresent()) return RoundMapper.toVO(existing.get());

        Round round = Round.openFor(visit, nextNo(visit), co.idempotencyKey(), co.note());

        for (var item : co.items()) {
            Dish dish = dishes.findByIdAndRestaurantId(item.dishId(), tenant.restaurantId())
                    .orElseThrow(() -> new NotFoundException(ErrorCode.DISH_NOT_FOUND));
            round.add(RoundLine.of(dish, variantOf(dish, item.variantId()),
                                   item.qty(), item.note()));
        }

        rounds.save(round);
        audit.record(Action.ROUND_PLACED, round);                  // section 21
        events.publish(DomainEventType.ROUND_PLACED, round);       // the outbox, section 22
        return RoundMapper.toVO(round);
    }
}
```

That one method is demonstrating six rules at once:

- the tenant comes from `TenantContext`, never from the path or the body;
- the repository method name carries `AndRestaurantId` (section 7);
- the price is read from `dish`, never from the request;
- idempotency is settled before anything is written;
- a missing visit and a wrong-tenant visit produce the *same* 404 (section 7);
- the audit row and the domain event are written **inside the same transaction**
  as the change, so neither can go missing.

```java
// web/vo/RoundVO.java — exactly what the screen draws
public record RoundVO(UUID id, int no, String status, Instant placedAt,
                      long totalMinor, String totalDisplay, List<LineVO> lines) {

    public record LineVO(UUID id, String name, int qty,
                         long unitPriceMinor, String unitPriceDisplay, String status) {}
}
```

Money crosses the wire **twice**: once as `*_minor` for anything the browser has
to compute with, and once already formatted, because currency formatting depends
on the restaurant's locale and currency (section 13) and that knowledge lives on the
server. A `₹` hard-coded in a JavaScript template is a bug waiting for your
first overseas client.

### Repositories

```java
public interface RoundRepository extends Repository<Round, UUID> {

    Optional<Round> findByIdAndRestaurantId(UUID id, UUID restaurantId);

    Optional<Round> findByVisitIdAndIdempotencyKey(UUID visitId, String key);

    @EntityGraph(attributePaths = {"lines", "lines.addons"})
    List<Round> findByRestaurantIdAndStatusIn(UUID restaurantId, Set<RoundStatus> statuses);

    // NEVER:  Optional<Round> findById(UUID id);
}
```

- Every method name carries the tenant (section 7); ArchUnit enforces it.
- `@Query` only with named parameters. String concatenation into JPQL or SQL is
  banned outright, with no exception for "it is only an order-by".
- Read-heavy screens use **projections**, not entities: the kitchen board loads
  a `KitchenTicketProjection`, which is one query and no dirty checking.
- `@EntityGraph` wherever a list is rendered with its children — this is the
  N+1 fix from section 14, and it belongs on the repository method, not in a service.

### Entities

- Behaviour on the entity: `round.accept()`, never `round.setStatus(ACCEPTED)`
  from a service. The status machine then has exactly one home.
- `@Version` on every entity whose table has a `version` column (section 17).
- **`FetchType.LAZY` on every association, always.** `EAGER` is how a menu page
  silently becomes two hundred queries.
- No `CascadeType.REMOVE` across aggregates — the database's `ON DELETE CASCADE`
  already does it, correctly and in one statement.
- Lombok sparingly: `@Getter` and `@RequiredArgsConstructor`. **Never `@Data` or
  `@Setter` on an entity** — that is how a field nobody meant to expose becomes
  writable from three layers away.

### Transactions

- `@Transactional` lives on service methods and nowhere else.
- `@Transactional(readOnly = true)` on every query path: it skips dirty checking
  and tells PostgreSQL what you are doing.
- The tenant's `set_config` runs at the start of every transaction (section 5). No
  transaction, no tenant, no rows — which is the fail-closed behaviour you want.
- **Never call another server inside a transaction.** That is what the outbox in
  section 22 exists for.
- One transaction per request as a rule. If you think you need two, you probably
  need an event.

### The ArchUnit tests that keep all of this true

```java
@ArchTest static final ArchRule web_never_sees_entities = noClasses()
        .that().resideInAPackage("..web..")
        .should().dependOnClassesThat().resideInAPackage("..domain..");

@ArchTest static final ArchRule controllers_are_not_transactional = noMethods()
        .that().areDeclaredInClassesThat().resideInAPackage("..web..")
        .should().beAnnotatedWith(Transactional.class);

@ArchTest static final ArchRule repository_methods_name_the_tenant = methods()
        .that().areDeclaredInClassesThat().resideInAPackage("..repo..")
        .should(nameContains("RestaurantId").or(beInherited()));

@ArchTest static final ArchRule no_co_carries_a_tenant = noFields()
        .that().areDeclaredInClassesThat().haveSimpleNameEndingWith("CO")
        .should().haveNameMatching(".*[rR]estaurantId.*");

@ArchTest static final ArchRule nothing_imports_the_console = noClasses()
        .that().resideOutsideOfPackage("..platform..")
        .should().dependOnClassesThat().resideInAPackage("..platform..");

@ArchTest static final ArchRule no_field_injection = noFields()
        .should().beAnnotatedWith(Autowired.class);
```

Six tests, an hour to write once, and they enforce this entire section forever —
including on the evening you are tired and a client is on the phone.

### Libraries: the list, and what to refuse

| Use | For |
|---|---|
| `spring-boot-starter-web`, `-data-jpa`, `-security`, `-validation`, `-actuator` | the spine |
| Flyway | migrations, versioned, never a hand-run script |
| HikariCP (bundled) | the pool. 10–20 connections (section 14) |
| Lombok | `@Getter`, `@RequiredArgsConstructor` only |
| Caffeine | the settings and features cache (sections 15 and 11) |
| Bucket4j | rate limiting on sign-in and on guest ordering (section 9) |
| Testcontainers | PostgreSQL in tests — see below, this one is not optional |
| ArchUnit | the rules above |
| MapStruct | later, when hand-written mappers stop being fun |

Refuse, and keep refusing: a second ORM, a rules engine, Kafka, a service mesh,
GraphQL, and WebFlux — reactive buys nothing on top of blocking JDBC, and costs
you every stack trace you will ever need to read.

### Testing

**Tests run against real PostgreSQL through Testcontainers, not H2.** H2 has no
row-level security, so an in-memory database would quietly skip the single most
important guarantee in this document and every test would still pass. That is
worth the extra few seconds per build.

| Level | Tool | What it proves |
|---|---|---|
| Unit | plain JUnit | the status machine, money arithmetic, tax lines |
| Repository | `@DataJpaTest` + Testcontainers | the composite FKs and the RLS policies actually bite |
| API | `@SpringBootTest` + MockMvc | the cross-tenant walk of section 7, and feature-off → 404 |
| Journey | Playwright | three guest journeys: order, add a round, settle |

**Every fixture creates two restaurants.** A single-restaurant fixture cannot
fail the test that matters most.

---

## 19. Errors — one shape, one handler, a code you can act on

The test for this section: **a client reads you eight characters over the phone
and you know the cause before you hang up.**

### One response shape, success or failure

```json
{ "ok": true,  "data": { ... },           "traceId": "a7f3c21e" }

{ "ok": false,
  "error": { "code": "ORDER.ROUND_ALREADY_ACCEPTED",
             "message": "The kitchen has already started this round",
             "fields":  { "qty": "must be at least 1" } },
  "traceId": "a7f3c21e" }
```

- `/api/v1/…` from day one.
- **Every** response carries a `traceId`, and that same value is on every log
  line for that request. The guest's screen shows "something went wrong
  (A7F3C21E)"; you grep one string and the stack trace is there.
- The `code` is for you and for the frontend. The `message` is for the human
  reading the screen, and it is translated (section 13). **A Java class name or a
  database message must never reach `message`.**
- `fields` appears only for validation failures, keyed by the CO's field name.

### The exception hierarchy

```java
public abstract class TableQrException extends RuntimeException {
    private final ErrorCode code;
    private final Map<String, Object> context;   // for the log. Never a secret.
}
```

| Exception | HTTP | Used for |
|---|---|---|
| `NotFoundException` | 404 | missing, **and every wrong-tenant id** (section 7) |
| `ValidationException` | 400 | input the CO's annotations cannot express |
| `ConflictException` | 409 | an illegal status transition, a stale version, a duplicate |
| `ForbiddenException` | 403 | a real permission failure — never a tenant mismatch |
| `FeatureDisabledException` | 404 | section 11. A client must not learn a feature exists |
| `RateLimitedException` | 429 | sign-in and guest ordering limits (section 9) |
| `IntegrationException` | 502 | the SMS or payment provider failed, not you |

### The error code catalogue

One enum, namespaced, and **the strings are frozen once shipped** — a code is
part of your API, so you add a new one rather than renaming an old one.

```java
public enum ErrorCode {
  VALIDATION             ("COMMON.VALIDATION",            BAD_REQUEST, "Please check the highlighted fields"),
  VISIT_NOT_FOUND        ("ORDER.VISIT_NOT_FOUND",        NOT_FOUND, "We could not find this table's order"),
  VISIT_NOT_OPEN         ("ORDER.VISIT_NOT_OPEN",         CONFLICT,  "This table's bill is already closed"),
  ROUND_ALREADY_ACCEPTED ("ORDER.ROUND_ALREADY_ACCEPTED", CONFLICT,  "The kitchen has already started this round"),
  DISH_NOT_FOUND         ("MENU.DISH_NOT_FOUND",          NOT_FOUND, "That item is no longer on the menu"),
  DISH_NOT_AVAILABLE     ("MENU.DISH_NOT_AVAILABLE",      CONFLICT,  "{dish} is off the menu today"),
  LINE_ALREADY_BILLED    ("BILLING.LINE_ALREADY_BILLED",  CONFLICT,  "That item is already on another bill"),
  BILL_DOES_NOT_BALANCE  ("BILLING.DOES_NOT_BALANCE",     CONFLICT,  "The bill total does not add up"),
  OTP_EXPIRED            ("AUTH.OTP_EXPIRED",             BAD_REQUEST, "That code has expired — ask for a new one"),
  OTP_TOO_MANY           ("AUTH.OTP_TOO_MANY",            TOO_MANY_REQUESTS, "Too many attempts. Start again."),
  ACCOUNT_LOCKED         ("AUTH.ACCOUNT_LOCKED",          TOO_MANY_REQUESTS, "This account is locked for 15 minutes"),
  FEATURE_OFF            ("PLATFORM.FEATURE_OFF",         NOT_FOUND, "Not found"),
  STALE                  ("COMMON.STALE",                 CONFLICT,  "Somebody else changed this. Reload and try again."),
  INTERNAL               ("COMMON.INTERNAL",              INTERNAL_SERVER_ERROR, "Something went wrong");
}
```

### One handler, and nothing else

```java
@RestControllerAdvice
@RequiredArgsConstructor
class ApiExceptionHandler {

    @ExceptionHandler(TableQrException.class)
    ResponseEntity<ApiResponse<Void>> known(TableQrException e) {
        logger.debug("handled {} ctx={}", e.code(), e.context());
        return ApiResponse.error(e.code(), messages.render(e));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiResponse<Void>> invalid(MethodArgumentNotValidException e) {
        logger.debug("validation failed: {}", fieldErrors(e));
        return ApiResponse.fields(ErrorCode.VALIDATION, fieldErrors(e));
    }

    @ExceptionHandler(OptimisticLockingFailureException.class)
    ResponseEntity<ApiResponse<Void>> stale(OptimisticLockingFailureException e) {
        logger.debug("optimistic lock lost");
        return ApiResponse.error(ErrorCode.STALE);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<ApiResponse<Void>> constraint(DataIntegrityViolationException e) {
        return ApiResponse.error(ConstraintMap.toCode(e));   // see below
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiResponse<Void>> unknown(Exception e) {
        logger.error("unhandled request failure", e);        // the stack trace lives here
        return ApiResponse.error(ErrorCode.INTERNAL);
    }
}
```

**No controller ever builds an error response**, and no service ever catches an
exception just to log it and rethrow — that produces the same stack trace three
times and tells you nothing.

> **Name every database constraint, and map the ones a user can trigger.**
> `round_visit_id_idempotency_key_key`, `bill_total_adds_up`,
> `bill_line_round_line_id_key` — each maps to a readable code in
> `ConstraintMap`. A 500 reading *"duplicate key value violates unique
> constraint"* is a gap in your handler, not a problem in PostgreSQL.

### Logging

**Only `logger.debug` and `logger.error`.** `debug` for normal flow and expected
outcomes — not found, skipped, already done, feature off. `error` for genuine
failures, always with the exception as the last argument so the stack trace
survives. There is no third level, because a level nobody has defined is a level
nobody reads.

- An `MDC` filter puts `traceId`, `restaurantId` and `userId` on every line, so
  a client's complaint can be traced without reading anyone else's traffic.
- One line per request at the edge: method, path, status, duration, those three ids.
- JSON to stdout in production (section 21).

**Never logged, under any circumstances:** passwords, OTP codes, session
cookies, API keys, whole request bodies, guest notes (free text), phone numbers.
A log file is a database that nobody remembered to secure.

### What this buys you, concretely

> The client rings at 9pm: *"the bill screen shows an error, A7F3C21E."*
>
> 1. `grep a7f3c21e` in today's log → the line, with the restaurant and the user.
> 2. The code is `BILLING.LINE_ALREADY_BILLED` → that is section 17's
>    `UNIQUE (round_line_id)`: the same item was put on two halves of a split bill.
> 3. The audit log for that bill says who split it, when, and in what order.
>
> Three minutes. Nobody had to reproduce anything, and you never had to ask the
> client to describe what they clicked.

---

## 20. The frontend

### Three apps, one shared core

```
web/
├── guest/     index.html, menu.js, cart.js, round.js
├── staff/     counter.html, kitchen.html, admin.html
├── console/   your platform screens (section 10)
└── shared/    api.js, money.js, components/, base.css
```

They are separate so **the guest never downloads the counter's code**. The guest
bundle is the one on a 3G phone at the moment someone decides whether this is
worth the trouble; it gets its own budget and nothing else's weight.

`shared/api.js` is the only place `fetch` is ever called. It owns the base URL,
the idempotency key, the retry, the `traceId` and the error shape from section 19.
Nothing else in the frontend touches the network — so a change to any of those
is one file.

### The stack, and the parts to refuse

| Candidate | Verdict |
|---|---|
| **React / Vue / Angular** | **Not now.** A build toolchain, a node version to keep alive and ~150KB before the first dish is drawn — for screens that are a list, a form and a board. Revisit if the console ever becomes a real application |
| **jQuery** | **No.** `querySelector`, `fetch` and `classList` are in every phone that can scan a QR code. jQuery is 30KB to replace three lines, and it drags a whole generation of plugins behind it |
| **Bootstrap** | **Yes — on the staff and console screens only.** Forms, tables, modals and a navbar you do not want to design. It pays for itself there |
| **Bootstrap on the guest menu** | **No.** ~190KB of CSS for a dish list and a cart. Write 400 lines of your own and it loads instantly and looks like your product |
| **Alpine.js** (~15KB) | **Yes, if** the staff screens start needing real state. No build step, drops into a `<script>` tag |
| **Chart.js** | Reports page only, loaded on that page and nowhere else |
| Anything loaded from a public CDN at runtime | **No.** Self-host everything. A blocked or slow CDN must never be able to stop a restaurant serving dinner |

### Reusable components, with no framework

```html
<template id="dish-card">
  <article class="dish">
    <span class="mark" data-foodtype></span>
    <h3 data-name></h3>
    <p class="desc" data-desc></p>
    <span class="price" data-price></span>
    <button class="add" data-add>Add</button>
  </article>
</template>
```

```js
// shared/components/dishCard.js
export function dishCard(dish, onAdd) {
  const el = document.getElementById('dish-card').content.cloneNode(true);
  el.querySelector('[data-name]').textContent  = dish.name;
  el.querySelector('[data-desc]').textContent  = dish.description ?? '';
  el.querySelector('[data-price]').textContent = dish.priceDisplay;   // section 18
  el.querySelector('[data-foodtype]').className = 'mark ' + dish.foodType.toLowerCase();
  el.querySelector('[data-add]').onclick = () => onAdd(dish.id);
  return el;
}
```

That is a component. No build step, no dependency, no version to upgrade, and it
will still run unchanged in five years.

### Performance rules

The budgets are in section 14; these are how they are met:

- One CSS file and one JS bundle per app, both self-hosted, both with `defer`.
- At most one web font with `font-display: swap` — or system fonts, which are
  faster and look perfectly good.
- Images: `loading="lazy"`, explicit `width`/`height` so the page never jumps,
  and `srcset` across the three widths from section 14.
- The menu is fetched once with its ETag and kept in `localStorage` against
  `menu_version`; a repeat visit draws from memory and revalidates in the
  background.
- **No poll faster than 3 seconds, and stop polling when the tab is hidden**
  (`visibilitychange`). A kitchen tablet left on overnight should not make
  twenty-eight thousand requests before breakfast.

### UX rules that belong to this product

**The guest**

- One thumb. Everything important in the lower two-thirds of the screen.
- The cart is a **persistent bar** at the bottom with the count and the total —
  never a separate page you navigate away to and have to find your way back from.
- The **veg / non-veg mark on every item**, drawn the way Indian menus draw it.
  On this menu it is the first thing a large share of guests look for.
- The price is visible without tapping anything.
- **The layout must look right with no photos at all.** Plenty of menus have
  none, and a photo-first design makes those restaurants look broken.
- "Sending…" on the button, disabled while in flight, then the round joins a
  visible list of what has been ordered. Never a blank screen, never a silent
  failure (section 16).
- Nothing to install, no account, no notification prompt (section 9).

**The kitchen**

- Readable from two metres: 20px minimum, high contrast, dark background.
- Oldest ticket first, with its age, and a colour shift once it passes the
  threshold.
- One tap to accept, one tap to mark ready, **and no confirmation dialogs** — a
  wrong tap is corrected by the next tap, while a dialog during a rush is
  dismissed without being read.
- The current rush must fit without scrolling. If it does not, shrink the type,
  not the list.

**The counter**

- Keyboard first: every common action on one key, and the keys shown on screen.
- The table map is the home screen, coloured by status.
- Void and discount: **the reason field must be filled before the button
  enables** (section 16). The friction is the point.

**The owner's screens**

- Bootstrap, plain forms, nothing clever. Every destructive action states
  exactly what will be lost before it offers the button.

### Accessibility

Not a compliance exercise — this is the median customer, reading a menu in a dim
room without their glasses.

- 16px minimum body text, 44px tap targets, 4.5:1 contrast.
- Usable at 200% zoom without horizontal scrolling.
- A label on every input, and a menu a screen reader can actually read.

### Testing the frontend

Playwright, three journeys, run in CI: scan → order → see it arrive; add a
second round; settle the bill. Run the guest journey once more with the network
throttled to slow 3G, so the budget in section 14 is **enforced rather than hoped for**.

---

## 21. Running it — hot reload, health, monitoring and the audit trail

### Working without restarting the whole application

`spring-boot-devtools`, on the `dev` profile only.

What it actually does is a **fast restart** — two classloaders, your code
reloaded, the framework left alone — typically a second or two, not the twenty
of a cold boot. Paired with your IDE building on save, the loop is: save →
build → ~1.5s → it is live.

```yaml
# application-dev.yml
spring:
  devtools:
    restart.enabled: true
    livereload.enabled: true
  web.resources.static-locations: file:web/    # edit HTML/CSS/JS, just refresh
  jpa.open-in-view: false
```

- **For a change inside a method body, you do not even need that.** Run the app
  in the IDE's debugger and HotSwap replaces the bytecode with no restart at
  all. Most service edits are this.
- A restart is still needed for: a change to an entity's mapping, a
  `@Configuration` class, or a dependency.
- Static files and `application-dev.yml` need nothing but a refresh.
- **Never in production.** DevTools switches itself off in a packaged jar, but
  set `spring.devtools.restart.enabled=false` in the prod profile anyway, and
  **never** configure the remote devtools secret — remote devtools is a remote
  code execution feature and has no business near client data.
- JRebel hot-swaps everything and costs money. At this size the loop above is
  enough.

### What actually runs, and where

```mermaid
flowchart TB
    NET[/"the internet"/]

    subgraph VPS["One VPS — one docker-compose file"]
      CAD["caddy · :443<br/>TLS, static files, rate limit"]
      APP["tableqr.jar · :8080<br/>management on :9001,<br/>never exposed"]
      PG[("postgres:16<br/>tableqr_owner — Flyway only<br/>tableqr_app — no BYPASSRLS")]
      PROM["prometheus"]
      GRAF["grafana"]
    end

    OBJ[("object storage + CDN<br/>dish photos")]
    BAK[("nightly dump + WAL archive,<br/>restored and checked monthly")]
    SMS["SMS · UPI providers"]

    NET --> CAD
    CAD --> APP
    APP --> PG
    APP -->|":9001/actuator/prometheus"| PROM
    PROM --> GRAF
    APP --> OBJ
    APP -.-> SMS
    PG --> BAK

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class NET guest
    class CAD,APP,PROM,GRAF app
    class PG,OBJ,BAK data
    class SMS ext
```

One instance carries twenty restaurants. **Add a second of anything only after
a number tells you to** (section 14).

### Health

Actuator, but behind its own door:

```yaml
management:
  server.port: 9001                    # a separate port the reverse proxy never forwards
  endpoints.web.exposure.include: health,info,metrics,prometheus
  endpoint.health:
    show-details: when-authorized
    probes.enabled: true               # /health/liveness and /health/readiness
```

Binding the management port to localhost or the private network is simpler and
safer than authenticating Actuator: monitoring reaches it from inside the box,
and the internet cannot reach it at all. **Readiness** means "database up,
Flyway finished, able to serve" — the restart script waits for readiness, not
for the port to open.

Then the health checks that are actually about your business:

```java
@Component class OutboxLagHealth      // undelivered domain_event older than 5 minutes
@Component class KitchenBacklogHealth // rounds ACCEPTED but not READY for 45 minutes
@Component class OtpProviderHealth    // did the last SMS send succeed
@Component class BackupAgeHealth      // last successful dump younger than 26 hours
```

**A green `/health` that only knows the database is up will stay green through
an entire evening in which nobody's food came out.**

### Monitoring

- Micrometer → Prometheus → Grafana, all three in the same `docker-compose` on
  the one VPS. No bill, and about thirty minutes of setup.
- **One check from outside your own server.** If the VPS dies, the monitoring on
  the VPS dies with it. A free uptime service hitting `/health/readiness` every
  minute is the cheapest insurance you will ever buy.
- Worth a dashboard: requests per second and p95 per endpoint, 5xx rate, pool
  connections in use, open visits, rounds per hour, OTP sends and failures,
  outbox lag, heap and GC pauses.
- **Per-restaurant is a tag, not a dashboard.** Tag the metrics with
  `restaurant_id` and you can answer "is it slow for everyone, or only for them"
  without building anything.
- Alerts — and keep the list short enough that every one of them is read:
  app down 2 min · 5xx over 1% for 5 min · p95 over 500ms for 10 min · disk over
  80% · backup older than 26h · outbox lag over 15 min · a spike in failed
  sign-ins · certificate expiring within 14 days.
- **Alert fatigue is the real failure mode.** Anything not worth being woken for
  belongs on a dashboard, not in an alert.
- Dinner service is 7–11pm, and that is when downtime costs a client money.
  **Deploy at 3pm, never at 7pm**, and put the maintenance window in the contract.

### Logs

JSON to stdout, collected by the container runtime. On one VPS, `journald` plus
logrotate is plenty; add Loki when you want to search across days. Thirty days
hot, then archive — and never ship logs anywhere a client's data should not go.

### Backups

- Nightly `pg_dump`, **plus WAL archiving**, so you can restore to a point in
  time rather than to last midnight. Losing an evening's service is losing a
  client.
- Encrypted, off the machine, 30 dailies and 12 monthlies.
- **Restore-test every month** into a scratch database and compare row counts.
  A backup you have never restored is not a backup, it is a hope — which is why
  the age of the last successful restore belongs in the health check above.

### Security operations

- Caddy terminates TLS and renews certificates by itself. HSTS on.
- Headers: a content security policy, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy`, `frame-ancestors 'none'`.
- **PostgreSQL listens on localhost only.** No public port, ever, for any reason.
- Secrets in environment variables or Docker secrets — never in the repository,
  never in `application.yml`. Grep your own repo for `password` before a release.
- SSH keys only, root login disabled, fail2ban, unattended security upgrades.
- Dependency scanning in CI, and the report read rather than muted.
- Rate limiting at two levels: Caddy for crude floods, Bucket4j in the
  application for per-account and per-table limits (section 9).
- One security review before the first paying client, and another whenever
  authentication or the tenant plumbing changes.

### The audit trail

The table is in section 17. What makes it worth having is the discipline around it.

**Always audited, with no exceptions:**

| Area | Actions |
|---|---|
| Access | sign-in success and failure, lockout, sign-out-everywhere, a session revoked by a manager |
| People | user created, role changed, deactivated, phone changed, MFA setting changed |
| Money | discount, comp, void, bill reopened, bill voided, payment removed, day close |
| Orders | a round cancelled after acceptance, a line marked unavailable, a visit moved to another table |
| Menu | price changed, dish archived, availability toggled |
| Configuration | every `restaurant_setting` and `restaurant_feature` change, old and new |
| Platform | every action by the `PLATFORM` role, with its typed reason (section 10) |
| Data | export downloaded, bulk import applied, any row edited in the console |

**Five rules:**

1. **Written in the same transaction as the change.** An audit row that can be
   missing is not an audit trail. One `AuditWriter`, called from the service —
   never from a controller, never from an async listener.
2. **Append-only in the database itself.** Grant `tableqr_app` only `INSERT` and
   `SELECT` on `audit_log`: no `UPDATE`, no `DELETE`. Even your own console
   cannot rewrite history, and RLS still applies, so a client sees only their own.
3. **Before and after as JSON, limited to the fields that changed** — not the
   whole entity, and never a password hash, a token or a phone number.
4. **A reason wherever a human made a judgement**: discounts, voids,
   cancellations after acceptance, every platform write. The database enforces
   it where it can (section 17).
5. **It is a feature, not plumbing.** Give the owner a screen — filter by
   person, by date, by what changed. *"Who gave that discount?"* is a question
   every restaurant owner has had, and answering it in ten seconds is a reason
   they keep paying you.

6. **One audit table for the whole product.** The failure mode here is
   gradual and expensive: a `*_email_audit` for notifications, a `*_history`
   for prices, a trigger-written table for one module, and five years later
   "who changed what" needs a different query per feature and no screen can
   show it all. One table, one writer, one screen.

> **The one hole in writing audit rows from the application**, stated honestly:
> a row changed directly in `psql` is not audited. RLS, append-only grants and
> routing the console through the service layer (section 10) close most of it. If you
> want it closed completely for the tables where money lives — `bill`,
> `bill_adjustment`, `payment` — add a database trigger on those three as a
> backstop. Three triggers is a reasonable amount of magic; a hundred and
> seventy-nine, each needing a rewrite every time a column is added, is not.

Keep everything. At twenty restaurants this is tens of thousands of rows a year,
which is nothing; partition by month only when a query starts to feel it.

### Releases

- One jar, one `docker-compose`, Flyway on startup.
- Tag every release and keep the previous image, so a rollback is one command.
- **A migration must be compatible with the version still running** for the
  thirty seconds of a restart: add a column, deploy, backfill, drop the old one
  in the *next* release. Never rename a column in a single step.
- Blue/green deployment is overkill here. A twenty-second restart at 3pm is
  fine, and saying so honestly is better than pretending to zero downtime you
  have not built.

---

**PART V · AROUND THE EDGES**

---

## 22. Talking to other systems later

- **Everything is an API client.** The guest phone, the counter screen and a
  future billing system all call `/api/v1`. Nothing else touches the database.
- **Machine access gets its own key**, scoped to one restaurant:
  `api_key(id, restaurant_id, key_hash, label, active)`. The key resolves to a
  tenant context exactly like a session does, so all five layers apply unchanged.
- **Webhooks for events.** Bill settled → POST JSON to a URL that restaurant
  configured, signed with a per-restaurant secret so the receiver can verify it.
  How it is sent is the next heading, and it matters more than it looks.
- **No queue, no microservices, no Kafka.** One Spring Boot instance will carry
  twenty restaurants without noticing. Revisit at a hundred.

### Send through an outbox, never from inside the transaction

```sql
CREATE TABLE domain_event (
  id            uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  type          text NOT NULL,              -- 'BILL_SETTLED', 'ROUND_PLACED'
  payload       jsonb NOT NULL,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  delivered_at  timestamptz
);
```

Every event worth telling anyone about writes a row **in the same transaction as
the change itself**. A small scheduled job then picks up undelivered rows and
POSTs them.

Two reasons this is worth the fifty lines:

- **A slow receiver must never hold a database lock open at dinner time.** If
  you POST from inside the transaction, somebody else's broken server becomes
  your outage.
- **An event cannot be lost or invented.** The bill and its event commit
  together or not at all — so you never send "bill settled" for a bill that
  rolled back, and never settle a bill whose event went missing.

Delivery is at-least-once: the receiver deduplicates on the event id. Say so in
the webhook documentation rather than pretending otherwise.

---

## 23. What the shared database buys you operationally

| Task | How |
|---|---|
| Migration | One Flyway run, as `tableqr_owner` |
| Backup | One `pg_dump` |
| Hand a client their data | `GET /api/v1/export` — RLS means it can only ever contain their rows |
| Remove a client | `DELETE FROM restaurant WHERE id = ?`, cascades everywhere |
| Move one client to their own database | Export, restore, point their DNS. Same code. |

That export endpoint is worth building early: it is the honest version of the
promise in the client deck that their data is theirs.

---

## 24. Order of work

```mermaid
flowchart LR
    subgraph F["Build all of this before a client sees anything"]
      direction TB
      P0["0 · domain, DNS, TLS<br/>every host in config"]
      P1["1 · organisation, restaurant, app_user<br/>Flyway, the two DB roles"]
      P2["2 · tenant context + RLS<br/>and the section 7 tests, two restaurants from day one"]
      P3["3 · the spine — ApiResponse, ErrorCode,<br/>one advice, MDC, AuditWriter, DevTools, Actuator"]
      P4["4 · sign-in, OTP, sessions, lockouts"]
      P5["5 · settings · section 15"]
      P6["6 · features · section 11"]
    end

    subgraph PR["The product a restaurant pays for"]
      direction TB
      P7["7 · menu, categories, tables, QR"]
      P8["8 · visits, rounds, the counter"]
      P9["9 · the kitchen board"]
      P10["10 · bills, tax rules, payments, day close"]
    end

    subgraph L["Once the first clients are live"]
      direction TB
      P11["11 · your console — read only first"]
      P12["12 · export, audit screen, outbox"]
      P13["13 · console editing, bulk import"]
    end

    F --> PR --> L

    classDef guest fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef staff fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef plat fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef app fill:#f1f5f9,stroke:#475569,stroke-width:1px,color:#0f172a
    classDef data fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef guard fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef ext fill:#ffffff,stroke:#94a3b8,stroke-width:1px,color:#334155,stroke-dasharray:5 4

    class P0,P1,P2,P3,P4,P5,P6 guard
    class P7,P8,P9,P10 guest
    class P11,P12,P13 plat
```

0. Buy the domain, point DNS, get TLS working, and put every host in config.
   Fifteen minutes, and nothing printed later is wrong (section 12).
1. `organisation`, `restaurant`, `app_user` + Flyway + the two DB roles — with
   `currency`, `timezone` and `locale` on `restaurant` from the first migration
   (section 13). They are free now and expensive in a year.
2. Tenant context, the session filter, the RLS plumbing — **plus the section 7 tests,
   with two restaurants in the fixtures from the very first test.**
3. **The spine, before any feature uses it**: `ApiResponse`, `ErrorCode`, the one
   `@RestControllerAdvice`, the request-id/MDC filter, `AuditWriter`, and
   DevTools plus Actuator on the dev profile (sections 19 and 21). Half a day, and every
   later step inherits it instead of growing its own.
4. Sign-in: password step, OTP step, sessions, lockouts. Ship a `LogOtpSender`
   first so DLT approval is never what you are waiting on.
5. `setting_def`, `restaurant_setting` and the typed accessor (section 15), with
   `auth.mfa.*`, `session.idle.*` and `business_day.cutoff` as the first keys.
   (Currency, timezone and locale are **columns** from step 1, not settings —
   section 4.) Every later step then reads its behaviour from settings instead
   of from constants, which only works if the registry is already there.
6. `feature`, `restaurant_feature`, `features.isOn(...)`, `@RequiresFeature` —
   **before the second feature exists, not after.** Retrofitting flags means
   touching every controller twice.
7. Menu and tables (read paths), so the existing guest HTML can point at the API.
8. Visits, rounds, the status machine, the counter screen.
9. The kitchen screen.
10. Billing and day totals.
11. Your platform console: the read-only data browser and the feature switchboard.
12. Export, audit log, `domain_event` + webhook delivery (section 22).
13. Console editing, then bulk import. Last, deliberately — see section 10.

Build steps 1 to 6 before anything a client can see. Isolation, sign-in,
settings and feature flags retrofitted onto a working app are a rewrite; built
first they cost you about a week.

---

## 25. Checklist for every new endpoint

- [ ] Does it take `restaurantId` from the tenant context, never from the request?
- [ ] Does the repository method name contain `AndRestaurantId`?
- [ ] Does a wrong-tenant id return 404, not 403?
- [ ] If it writes, does it assert a single-restaurant context?
- [ ] Does the new table have `restaurant_id`, scoped uniques, composite FKs?
- [ ] Does the new table have an RLS policy in the migration?
- [ ] Is it in the cross-tenant test suite?
- [ ] If it belongs to an optional feature, does it carry `@RequiresFeature`,
      and is "feature off → 404" in the test walk?
- [ ] If it is platform-only: `hasRole('PLATFORM')`, step-up for writes, and an
      `audit_log` row carrying the reason?
- [ ] If it touches sign-in: does an unknown username look exactly like a wrong
      password, in body and in timing?
- [ ] Money as minor units with a currency; times as `timestamptz` rendered in
      the restaurant's timezone; no `₹` and no date format in the code?
- [ ] Does it work if the `Host` is a client's own domain — and still 404 if
      that host does not match the tenant?
- [ ] Could it ever be written as "every restaurant everywhere"? If so, fix it
      now (section 13).
- [ ] Is anything hard-coded here that a client will one day want different? If
      so, it is a `setting_def` row, not a constant (section 15).
- [ ] If it reads a setting: typed accessor, resolved once per request, and a
      `setting_def` row shipped in the same migration?
- [ ] Does the CO carry no tenant, no price and no status — and the VO nothing
      the screen does not draw (section 18)?
- [ ] Does every failure path throw a named `ErrorCode`, never a bare
      exception or a string (section 19)?
- [ ] Is any new database constraint named, and mapped in `ConstraintMap`?
- [ ] Does this action belong on the always-audited list (section 21)? If a human makes
      a judgement, is a reason required?
- [ ] New table: `created_at`, `updated_at`, `archived_at` instead of DELETE,
      and `version` if two people can edit it (section 17)?
