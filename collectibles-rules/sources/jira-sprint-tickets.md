# GAC (MetaMask Collectibles) business rules extracted from Jira sprint tickets

- Source: Jira project GAC ("Growth - RWA Gacha and Collectible"), site consensyssoftware.atlassian.net, read on 2026-12-01. Read-only: nothing was created, edited, commented or transitioned.
- Scope: JQL `project = GAC AND sprint is not EMPTY ORDER BY key ASC`, 66 issues (GAC-25 to GAC-155), fetched in 5 pages (15 + 15 + 15 + 15 + 6, last page has no next page). Backlog issues (no sprint) are out of scope.
- Fields read per ticket: summary, description, status, issue type, parent, labels, all comments (every ticket returned as many comments as its total), issue links, sprint (`customfield_10010`), attachment list.
- Rule count: 942 rules extracted from the 66 tickets, plus 40 rules from the two linked Confluence pages, 982 in total. One rule is one line starting with `- [AREA]`.
- How to read a rule: `- [AREA] <rule>. (source: ...)`. Text between double quotes is quoted from the ticket. "AC n" is the n-th checkbox of the "Acceptance criteria" list; "states AC n" is the n-th checkbox of the "Loading, empty and error states" list; "Business rule n" is the n-th top-level bullet of the "Business rule" section. "(ticked)" means the checkbox is ticked in Jira. Jira escapes such as `\[price\]` are written `[price]`.
- Precedence used in this file: a ticket's description is the baseline; a later dated comment that changes a rule is listed under "Rules changed by comments" and is flagged where the description was not updated. Nothing was inferred beyond what the tickets say. Vague tickets are recorded as vague.
- Canceled tickets (GAC-26, GAC-33) are included but their rules are NOT binding.

## Sprints found

| Sprint                | Jira id | State  | Start      | End        | Completed     | Goal                                                                                                                                                                                                                                                                                                           | Tickets                                    |
| --------------------- | ------- | ------ | ---------- | ---------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Collectibles Sprint 1 | 22699   | closed | 2026-11-10 | 2026-11-17 | 2026-11-18    | "Technical Foundations DONE. Backbone of Frontend in place"                                                                                                                                                                                                                                                    | 8 (3 only in S1, 5 carried over to S2)     |
| Collectibles Sprint 2 | 22745   | active | 2026-11-18 | 2026-12-01 | not completed | "Get the P0 scope delivered in Production, behind Feature Flag with Mock APIs for Collectible API and Social API. P0 scope is the full loop from MM Home page to the end of the buy flow on Devote (including buyback) + Core structure of Collectibles Experience (Collectibles, Packs, and Collection tabs)" | 39 (34 only in S2, 5 carried over from S1) |
| Collectibles Sprint 3 | 22756   | future | 2026-12-02 | 2026-12-15 | not started   | "tbc."                                                                                                                                                                                                                                                                                                         | 9                                          |
| Collectibles Sprint 4 | 23813   | future | 2026-12-16 | 2027-01-12 | not started   | (empty)                                                                                                                                                                                                                                                                                                        | 15                                         |

All sprints belong to board 6625. In the table below the Sprint column uses S1 to S4.

Status breakdown of the 66 tickets: To Do 30, In Review 19, Done 10, In Progress 4, Canceled 2, Ready For QA 1.

Rules stated by the Sprint 2 goal itself (not attached to a ticket, not counted): P0 must be delivered in Production behind a feature flag; the Collectible API and the Social API are mocked for P0; P0 is the full loop from the MetaMask Home page to the end of the buy flow including buyback, plus the core structure of the experience (tabs). The word "Devote" in the goal is unexplained.

## Parent epics (context only, not sprint tickets, not counted)

- GAC-3 "Technical Foundations" (Epic, status Planning, label v1). Description: "ADR merged Done. All open PRs WIP". No business rule.
- GAC-23 "MetaMask Collectibles - Analytics" (Epic, status Planning). Description, quoted:
  - "Confirm the MetaMask slug format and how CollectorCrypt applies it to memo IDs."
  - "Preserve attribution across purchase, opening, buyback and recovery."
  - "Verify that resulting transactions support the reporting required in Dune."
  - "No dedicated reporting backend."
- GAC-62 "MetaMask Collectibles - Core" (Epic, status Development). Description empty.
- GAC-63 "MetaMask Collectibles - Advanced" (Epic, status Development). Description empty.

## What could not be read

- 73 attachments on 24 tickets (53 images, 20 screen recordings) were not read, plus 3 inline images in the GAC-77 comment of 2026-11-24. Several tickets say the attached screenshot or recording "is the reference for layout" (GAC-71, GAC-72, GAC-77, GAC-85, GAC-88), so layout rules live in files this extraction did not see. Each ticket section lists its unread attachments.
- No ticket contains a Figma link. Design references are Replit links: "Gacha-North-Star-Remix" (source of truth since 19 Nov 2026), "Gacha-North-Star" (outdated since 19 Nov 2026), and the state review page "collectibles-state-review" that defines error and empty states for GAC-67, GAC-74, GAC-75, GAC-77, GAC-78, GAC-79. None of them was opened. Wherever a rule says "per Design" or "per Corey's states review", the exact copy is in those unread sources.
- Not read: the PRD (Google Doc linked by every story), the Collector Crypt Gacha API docs (docs.collectorcrypt.com), the Notion "MetaMask Content Design Style Guide" (only its summary in a GAC-75 comment was read), the ADR (github.com/MetaMask/decisions/pull/297, GAC-54), the GitHub PR of GAC-114, and tickets referenced but not in a sprint (GAC-12, GAC-69, GAC-70, GAC-76, GAC-80, GAC-82, GAC-112, GAC-115 to GAC-129, GAC-139, APIPLAT-2757, GC-11).
- 16 sprint tickets have an empty description: GAC-33, GAC-65, GAC-68, GAC-86, GAC-93, GAC-95, GAC-96, GAC-102, GAC-103, GAC-104, GAC-105, GAC-106, GAC-107, GAC-108, GAC-109, GAC-110. Their only rule is their summary.
- Two Confluence pages linked by the stories were read in full: "Business Rules and Data Sources" and "Collectible features by layer: Core, Social, Advanced". Their rules are in a dedicated section after the tickets.

## AREA legend

NAV, MM-HOME, DISCOVERY, PACK-LIST, PACK-DETAIL, PURCHASE, FUNDING, PACK-SELECT, OPEN, REVEAL, BATCH, BUYBACK, AUTO-SELL, COLLECTION, CARD-DETAIL, TRANSFER, REDEEM, MARKETPLACE, HISTORY, PORTFOLIO-VALUE, LEADERBOARD, POKEDEX, ONBOARDING, SEARCH, SOCIAL, ANALYTICS, API, SNAP-SECURITY, INFRA, OTHER.

## All 66 sprint tickets

| Key       | Type       | Status                 | Sprint | Parent | Summary                                                                                                                                                                               | Rules   |
| --------- | ---------- | ---------------------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| GAC-25    | Task       | Done                   | S1     | GAC-3  | Create CollectibleModule                                                                                                                                                              | 6       |
| GAC-26    | Task       | Canceled (not binding) | S1, S2 | GAC-3  | Create CollectorCrypt route in external proxy                                                                                                                                         | 5       |
| GAC-29    | Task       | In Progress            | S1, S2 | GAC-3  | Create CollectorCryptProvider                                                                                                                                                         | 12      |
| GAC-31    | Task       | Done                   | S1     | GAC-3  | Investigate Social integration                                                                                                                                                        | 4       |
| GAC-32    | Task       | In Review              | S1, S2 | GAC-3  | Add guarded transaction signing to Solana Snap                                                                                                                                        | 8       |
| GAC-33    | Task       | Canceled (not binding) | S1, S2 | GAC-3  | Create Main empty views and components (Packs list, Collection)                                                                                                                       | 2       |
| GAC-46    | Task       | Done                   | S1, S2 | GAC-3  | Handle Release process                                                                                                                                                                | 2       |
| GAC-54    | Task       | Done                   | S1     | GAC-3  | Finalise ADR                                                                                                                                                                          | 1       |
| GAC-64    | Story      | To Do                  | S2     | GAC-62 | As a MetaMask User, I want to see my Collectibles Balance from the Portfolio section in MetaMask Home Page                                                                            | 30      |
| GAC-65    | Story      | In Review              | S2     | GAC-63 | As a MetaMask User, I want to see the most purchased Collectibles packs in the last 7 days in MetaMask Home Page                                                                      | 1       |
| GAC-67    | Story      | Done                   | S2     | GAC-62 | As a MetaMask User, I want to see a list of packs I can buy from the MetaMask Home Page                                                                                               | 48      |
| GAC-68    | Story      | In Review              | S2     | GAC-63 | As a MetaMask User, I want to to see how many packs have been opened in the last 7 days for a specific pack                                                                           | 1       |
| GAC-71    | Story      | Done                   | S2     | GAC-62 | As a MetaMask User, I want to access the Collectible Experience from the Trade Quick Actions "+" button                                                                               | 16      |
| GAC-72    | Story      | Done                   | S2     | GAC-62 | As a MetaMask User, I want to navigate between the Collectibles main page and its Packs, Collection and Market screens                                                                | 34      |
| GAC-73    | Story      | In Progress            | S2     | GAC-62 | As a MetaMask User, I want to see which packs have gone longest without an Epic compared with their odds                                                                              | 31      |
| GAC-74    | Story      | Done                   | S2     | GAC-62 | As a MetaMask User, I want to browse packs per category in the Packs Tab                                                                                                              | 44      |
| GAC-75    | Story      | To Do                  | S2     | GAC-62 | As a MetaMask user, I want to see the value of my collection and the list of my cards in the Collection screen                                                                        | 44      |
| GAC-77    | Story      | In Progress            | S2     | GAC-62 | As a MetaMask User, I want to get a Bottom Sheet to open packs                                                                                                                        | 70      |
| GAC-78    | Story      | To Do                  | S2     | GAC-62 | As a MetaMask User, I want to see the slab I pulled after the reveal flow                                                                                                             | 34      |
| GAC-79    | Story      | To Do                  | S2     | GAC-62 | As a MetaMask User, I want to be sell back my card using the Buyback feature                                                                                                          | 27      |
| GAC-81    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to see the most purchased Collectibles packs in the last 7 days as a wheel on the Popular tab                                                              | 30      |
| GAC-83    | Story      | To Do                  | S2     | GAC-62 | As a MetaMask User, I want to see the last cards being pulled live on the Collectibles main page                                                                                      | 31      |
| GAC-84    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to see the highest-value collectibles on the Collectibles main page, sorted by value                                                                       | 22      |
| GAC-85    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to get details on a card that is not mine                                                                                                                  | 30      |
| GAC-86    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to see a leaderboard of MetaMask Users related to Collectibles and I want to be able to filter from different categories (Volume spent, Epic pulled, tbd.) | 1       |
| GAC-87    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to filter packs by price range and sort them in the Packs tab                                                                                              | 32      |
| GAC-88    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to get a detailed page per pack                                                                                                                            | 44      |
| GAC-89    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to filter and sort cards in my collection                                                                                                       | 38      |
| GAC-90    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to get all details linked to my cards in a Card Details page                                                                                               | 41      |
| GAC-91    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User I want to be able to spin the card and zoom in in the card details page                                                                                            | 21      |
| GAC-92    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to sell my card through the Buyback mechanism (within the 72h window) from my Card Details Page                                                 | 31      |
| GAC-93    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to replay the Reveal flow for my cards                                                                                                          | 1       |
| GAC-94    | Story      | To Do                  | S4     | GAC-62 | As a MetaMak User, I want to be able to transfer my card to another Solana Wallet                                                                                                     | 2       |
| GAC-95    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to Redeem my card to my physical address                                                                                                        | 1       |
| GAC-96    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to list my card on a Secondary Marketplace                                                                                                      | 1       |
| GAC-97    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to choose the pack I'll open after buying                                                                                                                  | 25      |
| GAC-98    | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to be able to Slash the packs I selected                                                                                                                   | 25      |
| GAC-99    | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to see my card revealed step by step after opening a pack                                                                                                  | 30      |
| GAC-100   | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to Skip the Reveal Flow once it started                                                                                                         | 20      |
| GAC-101   | Story      | To Do                  | S3     | GAC-62 | As a MetaMask User, I want to see my card go to my Collection when I keep it from a single pack buy                                                                                   | 26      |
| GAC-102   | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to get a cool view of the cards I pulled as a batch                                                                                                        | 2       |
| GAC-103   | Story      | To Do                  | S4     | GAC-62 | As a MetaMask USer, I want to get a detailed summary of the batch of cards I pulled                                                                                                   | 1       |
| GAC-104   | Story      | In Review              | S2     | GAC-63 | As a MetaMAsk User, I want to get an history of the cards I pulled and Sold                                                                                                           | 1       |
| GAC-105   | Story      | In Review              | S2     | GAC-63 | As a MetaMask User, I want to get an historical vision on my Collection total value                                                                                                   | 1       |
| GAC-106   | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to get through the 2-animated-screens Onboarding flow on my first interaction with MetaMask Collectibles                                                   | 1       |
| GAC-107   | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to automatically sell the Common Cards I pull                                                                                                   | 1       |
| GAC-108   | Story      | To Do                  | S4     | GAC-62 | As a MetaMask User, I want to be able to browse Collectibles through the Explore page                                                                                                 | 1       |
| GAC-109   | Task       | In Progress            | S2     | GAC-3  | Provide Data Service / Hooks for Collectible API and Social based on TanStack Query                                                                                                   | 1       |
| GAC-110   | Task       | To Do                  | S2     | GAC-23 | Add new events in Segment Repository                                                                                                                                                  | 1       |
| GAC-111   | Task       | Done                   | S2     | GAC-3  | Setup Launch Darkly flag for MM Collectible                                                                                                                                           | 1       |
| GAC-113   | Task       | Done                   | S2     | GAC-62 | Remove Social Cue in MM Home Page below packs (not replaced with anything)                                                                                                            | 2       |
| GAC-114   | Task       | Ready For QA           | S2     | GAC-3  | Create collectibles-asset repository to synchronize assets to MetaMask CDN (S3)                                                                                                       | 3       |
| GAC-140   | Task       | In Review              | S2     | GAC-63 | List available pack types with activity and Epic streaks                                                                                                                              | 4       |
| GAC-141   | Story      | In Review              | S2     | GAC-63 | Rank the highest-value cards actually opened                                                                                                                                          | 3       |
| GAC-142   | Story      | In Review              | S2     | GAC-63 | Expose MetaMask categories for discoverable packs                                                                                                                                     | 3       |
| GAC-145   | Story      | In Review              | S2     | GAC-63 | Count openings since a pack type's last Epic                                                                                                                                          | 2       |
| GAC-146   | Story      | In Review              | S2     | GAC-63 | Find the latest opening of each card                                                                                                                                                  | 3       |
| GAC-147   | Story      | In Review              | S2     | GAC-63 | Read the verified lifecycle of one pack                                                                                                                                               | 2       |
| GAC-148   | Story      | In Review              | S2     | GAC-63 | Page a wallet's received pack history                                                                                                                                                 | 2       |
| GAC-149   | Story      | In Review              | S2     | GAC-63 | Read activity and settlements for one wallet                                                                                                                                          | 3       |
| GAC-150   | Story      | In Review              | S2     | GAC-63 | Combine activity across a user's wallets                                                                                                                                              | 3       |
| GAC-151   | Story      | In Review              | S2     | GAC-63 | Compute multiple Social profile summaries in one read                                                                                                                                 | 3       |
| GAC-152   | Story      | In Review              | S2     | GAC-63 | Read lifetime Pokédex progress across wallets                                                                                                                                         | 4       |
| GAC-153   | Story      | In Review              | S2     | GAC-63 | Read the Pokédex for a large Social profile                                                                                                                                           | 2       |
| GAC-154   | Story      | In Review              | S2     | GAC-63 | Rank wallets by spend, openings, Epic pulls or Pokédex progress                                                                                                                       | 4       |
| GAC-155   | Story      | In Review              | S2     | GAC-63 | Relay the supported Pack Partner operations for Mobile                                                                                                                                | 16      |
| **Total** | 66 tickets |                        |        |        |                                                                                                                                                                                       | **942** |

# Rules per ticket

## GAC-25: Create CollectibleModule

- Status: Done. Type: Task. Sprint: Collectibles Sprint 1. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [INFRA] Register `GachaController` in Engine and instantiate `CollectorCryptProvider`. (source: description bullet 1)
- [INFRA] Define shared provider interfaces and catalogue, collection and operation models. (source: description bullet 2)
- [INFRA] Route actions to providers and aggregate results while preserving provider identity. (source: description bullet 3)
- [NAV] Add the base route, an empty homepage section and its navigation entry. (source: description bullet 4)
- [INFRA] Gate the feature behind a feature flag. (source: description bullet 5)
- [OTHER] Use placeholder screens; no final design required (for this task). (source: description bullet 5)

## GAC-26: Create CollectorCrypt route in external proxy

- Status: CANCELED (rules below are NOT binding; kept for traceability). Type: Task. Sprint: Collectibles Sprint 1, Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: is blocked by GAC-12 (Commercial Terms negociations, In Progress). Comments: 1.
- Attachments not read: none (0 attachments).

Rules (non-binding, ticket canceled):

- [API] Add the CollectorCrypt route to the existing external proxy. (source: description bullet 1)
- [SNAP-SECURITY] Configure server-side API key injection; never expose the key to Mobile. (source: description bullet 2)
- [INFRA] Configure environments and handle upstream errors and timeouts. (source: description bullet 3)
- [INFRA] Dependency: CollectorCrypt API agreement and credentials are required for live integration. (source: description bullet 4)
- [INFRA] The blocker (GAC-12 commercial terms) applies only to the Production environment. (source: comment by Benoit Mulocher on 2026-11-06)

## GAC-29: Create CollectorCryptProvider

- Status: In Progress. Type: Task. Sprint: Collectibles Sprint 1, Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: none. Comments: 2 (status only: "PR pushed today, reviewed and merged by EOD" on 2026-11-18; "same PR than GAC-109" on 2026-12-01).
- Attachments not read: none (0 attachments).

Rules:

- [API] Implement the API service with typed requests, response validation and error mapping. (source: description, Api bullet 1)
- [API] Fetch the pack catalogue and map it to shared Gacha models. (source: description, Api bullet 2)
- [PURCHASE] Purchase orchestration must follow this exact sequence: generate transaction, then guarded Snap signing, then submission, then payment confirmation, then pack opening. (source: description, Api bullet 3)
- [BUYBACK] Buyback orchestration must follow this exact sequence: eligibility and quote, then confirmed intent, then guarded signing, then submission, then confirmation. (source: description, Api bullet 4)
- [INFRA] Expose operation status and errors through GachaController. (source: description, Api bullet 5)
- [API] Provide mocked API responses so development can start before production access. (source: description, Api bullet 6)
- [INFRA] Persist pending operations through GachaController, isolated by provider and Solana account. (source: description, State bullet 1)
- [INFRA] Store the memo, transaction signatures and purchase/opening/buyback status. (source: description, State bullet 2)
- [INFRA] Resume reconciliation after restart, interruption or an uncertain API response. (source: description, State bullet 3)
- [PURCHASE] Handle webhook delays, expired unsigned transactions and repeated calls without duplicate purchases. (source: description, State bullet 4)
- [PURCHASE] Reconcile submitted operations before retrying; never discard paid operations because their local cache expired. (source: description, State bullet 5)
- [SNAP-SECURITY] Prevent account switches or recovery from signing against the wrong account or outdated intent. (source: description, State bullet 6)

Open questions / ambiguities:

- The comment of 2026-12-01 says the work ships in the "same PR than GAC-109" (GAC-109 has no description), so the delivery boundary between the two tickets is not specified.

## GAC-31: Investigate Social integration

- Status: Done. Type: Task. Sprint: Collectibles Sprint 1. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: none. Comments: 1 (Edouard Bougon to add link to ADR, 2026-11-06).
- Attachments not read: none (0 attachments).

Rules:

- [SOCIAL] Review the upcoming Social component's documentation and integration points. (source: description bullet 1)
- [SOCIAL] Identify what the Gacha Module would need to provide to share a collectible or pack result. (source: description bullet 2)
- [SOCIAL] Propose an integration approach. (source: description bullet 3)
- [SOCIAL] Deliverable is a technical proposal, not implementation. (source: description bullet 4)

Open questions / ambiguities:

- The ADR link requested in the comment is not present on the ticket.

## GAC-32: Add guarded transaction signing to Solana Snap

- Status: In Review. Type: Task. Sprint: Collectibles Sprint 1, Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: none. Comments: 2 (2026-11-18: needs review from Michele Esposito and Raul Velaz Mayo; 2026-12-01: "1st PR merged, 2nd one just pushed, 2 additional remaining").
- Attachments not read: none (0 attachments).

Rules:

- [SNAP-SECURITY] Define purchase and buyback methods accepting the transaction and Mobile's confirmed intent. (source: description bullet 1)
- [SNAP-SECURITY] Configure trusted CollectorCrypt signers, token mint and recipient rules inside the Snap. (source: description bullet 2)
- [SNAP-SECURITY] Verify CollectorCrypt's presignature, inspect instructions and simulate the transaction. (source: description bullet 3)
- [SNAP-SECURITY] For purchases, enforce the exact pack price, the expected recipient and capped user-paid SOL fees, or zero when sponsored. (source: description bullet 4)
- [SNAP-SECURITY] For buybacks, verify the selected NFT and the confirmed net proceeds. (source: description bullet 5)
- [SNAP-SECURITY] Reject unexpected effects and failed or inconclusive checks. (source: description bullet 6)
- [SNAP-SECURITY] Validate and sign the same immutable message in one call, with no bypass. (source: description bullet 7)
- [SNAP-SECURITY] Return the signed transaction; submission remains with the provider. (source: description bullet 7)

Open questions / ambiguities:

- The cap value for user-paid SOL fees is not specified in the ticket.
- As of 2026-12-01 only 1 of 4 PRs is merged, so the guard is partially delivered.

## GAC-33: Create Main empty views and components (Packs list, Collection)

- Status: CANCELED (not binding). Type: Task. Sprint: Collectibles Sprint 1, Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: none. Comments: 2.
- Attachments not read: none (0 attachments).
- Description: empty (null).

Rules (non-binding, ticket canceled):

- [NAV] Vague: create the main empty views and components (Packs list, Collection). Only the summary states this; there is no description. (source: summary)
- [OTHER] The Collectible view was already created and Francis Nepomuceno creates the other ones. (source: comment by Benoit Mulocher on 2026-11-26)

## GAC-46: Handle Release process

- Status: Done. Type: Task. Sprint: Collectibles Sprint 1, Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: none. Comments: 1.
- Attachments not read: none (0 attachments).

Rules:

- [INFRA] Edouard Bougon to create a Confluence page with the Release Process including ownership. (source: description)
- [INFRA] The process for the Feature Flag in production must be made clear (discussed with Francis Nepomuceno). (source: comment by Benoit Mulocher on 2026-11-24)

Open questions / ambiguities:

- Vague: no link to the Release Process Confluence page is on the ticket, and the production feature flag process is stated as still needing clarity.

## GAC-54: Finalise ADR

- Status: Done. Type: Task. Sprint: Collectibles Sprint 1. Parent: GAC-3 (Technical Foundations). Labels: collectibles.
- Links: implements GC-11 (MVP Scope ready, In Progress). Other link: ADR at https://github.com/MetaMask/decisions/pull/297 (not opened). Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [OTHER] No business rule in the ticket itself. It only points to the ADR (MetaMask/decisions PR 297), which was not read as part of this extraction. (source: description)

## GAC-64: As a MetaMask User, I want to see my Collectibles Balance from the Portfolio section in MetaMask Home Page

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer" (402128109686), Confluence "Business Rules and Data Sources" (402113134598), PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit design "Gacha-North-Star-Remix" (source of truth since 19 Nov 2026), previous Replit (outdated). Referenced tickets: GAC-106, GAC-75, GAC-72, GAC-105, GAC-67. No Figma link.
- Attachments not read: 3 images (Screenshot 2026-11-09 at 10.11.13.png, Screenshot 2026-11-25 at 14.24.41.png, Screenshot 2026-11-25 at 14.24.47.png).

Rules:

- [MM-HOME] Add a "Collectibles" line to the Portfolio section of the MetaMask Home Page, alongside Money, Tokens, Perps, Predictions and DeFi. (source: description, Description)
- [MM-HOME] The line shows: label, share of total balance in %, value. (source: description, Scope; AC 3)
- [PORTFOLIO-VALUE] The collectibles value is included in the account's total balance and daily change, with every Portfolio line's % recalculated. (source: description, Scope; AC 5)
- [API] This is a Core layer story: MetaMask Mobile and the Collector Crypt API only, no middleware. (source: description, Description)
- [API] Real data from Collector Crypt: cards and Insured Values. Mock data: none. (source: description, Scope)
- [ONBOARDING] First entry: the first time a user interacts with anything related to the Collectibles experience, from any entry point, they go through onboarding first, then land where they were going. Onboarding is never shown again after that. (source: description, Business rule 1)
- [ONBOARDING] Until onboarding (GAC-106) is delivered, the user goes straight to where they were going. (source: description, Business rule 1 sub-bullet; AC 1)
- [PORTFOLIO-VALUE] Collectibles value = the sum of the Insured Values of all Collector Crypt cards held by the selected account. (source: description, Business rule 2)
- [PORTFOLIO-VALUE] Every Collector Crypt card counts, whatever its origin: bought through MetaMask, bought on Collector Crypt or another venue, or received from another address. (source: description, Business rule 3)
- [PORTFOLIO-VALUE] Insured Values come from Collector Crypt, in USD, and are converted into the currency the user has chosen for the rest of the Portfolio. (source: description, Business rule 4; AC 8)
- [PORTFOLIO-VALUE] Money format follows the MetaMask Content Design Style Guide, like the other Portfolio lines, for example "$25,344.00". (source: description, Business rule 5; comment by Benoit Mulocher on 2026-11-25)
- [PORTFOLIO-VALUE] Collector Crypt updates Insured Values daily, so the value refreshes each time Home loads. (source: description, Business rule 6)
- [PORTFOLIO-VALUE] The value rule is shared with the Collection value (GAC-75). (source: description, Business rule 7)
- [ONBOARDING] AC: "The first time the user taps the Collectibles line, onboarding opens first, then the user lands on the Collection tab. Onboarding is never shown again after that. Until onboarding is delivered, the user lands straight on the Collection tab." (source: description AC 1)
- [MM-HOME] AC: "The line only shows when the Collectibles feature flag is on." (source: description AC 2)
- [MM-HOME] AC: "The Portfolio section shows a "Collectibles" line with its share of the total balance in % and its value." (source: description AC 3)
- [PORTFOLIO-VALUE] AC: "The value follows the business rule above, for the selected account only." (source: description AC 4)
- [PORTFOLIO-VALUE] AC: "The collectibles value is included in the account's total balance at the top of Home, and the % of every Portfolio line is recalculated accordingly." (source: description AC 5)
- [PORTFOLIO-VALUE] AC: "Changes in Insured Values count in the account's daily change shown under the total balance ("+$123.45 Today")." (source: description AC 6)
- [PORTFOLIO-VALUE] AC: "Switching account updates the value to that account's cards." (source: description AC 7)
- [PORTFOLIO-VALUE] AC: "The value is shown in the currency the user has chosen for the rest of the Portfolio, formatted per the style guide." (source: description AC 8)
- [NAV] AC: "Tapping anywhere on the Collectibles line (label, % or value) opens the Collectibles experience on the Collection tab, as on the other Portfolio lines. Until the Collection is delivered, it opens a placeholder." (source: description AC 9)
- [NAV] AC: "On the Collection tab opened from this line, the back arrow returns to the MetaMask Home Page." (source: description AC 10)
- [ANALYTICS] AC: "Analytics events fire as listed below." The Analytics section only says "To be edited with the Data Team (Edouard Bougon)", so no event is defined. (source: description AC 11, Analytics)
- [MM-HOME] Loading: while loading, the line shows a placeholder for the value and the %, like the other Portfolio lines. (source: description, states AC 1)
- [MM-HOME] Empty: when the selected account holds no Collector Crypt card, the line shows $0.00 (or 0.00 in the user's currency) and 0%. (source: description, states AC 2)
- [MM-HOME] Error: if Collector Crypt's data can't be loaded, the line shows "-" and is not counted in the total balance. (source: description, states AC 3)
- [PORTFOLIO-VALUE] If one card has no Insured Value, it counts as 0 and the other cards are still summed. (source: description, states AC 4)
- [PORTFOLIO-VALUE] Insured Value is Collector Crypt's valuation, not a guaranteed sale price. The buyback pays a percentage of it. (source: description, Notes)
- [PORTFOLIO-VALUE] The collectibles value and its daily change are updated in the app (client side only), like the other Portfolio lines. (source: description, Notes; comment by Edouard Bougon on 2026-11-16 "It's only on client side")

Open questions / ambiguities:

- Megan Au (Legal) must confirm that Collector Crypt's Insured Value can be included in the total balance. (source: description, Open Points)
- Analytics events are not defined ("To be edited with the Data Team").
- Edouard Bougon to check with Andy Bridges on Balance PNL updates (comment 2026-11-13); answered "only on client side" (2026-11-16).

Out of scope stated:

- Onboarding on first entry (GAC-106).
- The Collection tab and its value (GAC-75).
- Tabs and back navigation inside the experience (GAC-72).
- History of the collection value over time (GAC-105).
- Collectibles section with packs on Home (GAC-67).

## GAC-65: As a MetaMask User, I want to see the most purchased Collectibles packs in the last 7 days in MetaMask Home Page

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: collectibles.
- Links: is blocked by GAC-67 (Done). Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). The ticket is vague; the only rule is in the summary. GAC-67 says the real ranking for the Home carousel "comes with GAC-65".

Rules:

- [MM-HOME] Vague: the MetaMask Home Page shows the most purchased Collectibles packs in the last 7 days (real data replacing the hardcoded list of GAC-67). No AC, count, tie-break or data source is given in this ticket. (source: summary; cross-reference GAC-67 Business rule 1)

Open questions / ambiguities:

- No description, no acceptance criteria. The exact definition ("top 10 ... sold over the past 7 days, most sold first") only exists in GAC-67.

## GAC-67: As a MetaMask User, I want to see a list of packs I can buy from the MetaMask Home Page

- Status: Done. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: blocks GAC-65. Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star" (outdated), Replit "Gacha-North-Star-Remix" (source of truth), Replit state review page "collectibles-state-review" (comment by Corey Janssen, not opened), Phosphor icon link for the fire icon (comment 2026-12-01). Referenced tickets: GAC-65, GAC-68, GAC-69, GAC-77, GAC-88, GAC-106, GAC-72. No Figma link.
- Attachments not read: 3 images (Screenshot 2026-11-16 at 11.43.58.png, Screenshot 2026-11-16 at 11.44.03.png, Screenshot 2026-11-19 at 11.24.54.png).
- Note: the description body was NOT updated after the comments of 2026-11-19 and 2026-11-23, which change several rules (see "Rules changed by comments"). AC checkboxes ticked in the body: flame threshold, one-line ellipsis, header navigation, social cue does nothing, first-entry onboarding.

Rules (description body):

- [MM-HOME] Add a "Collectibles" section to the MetaMask Home Page, between the Perps and Predict sections. (source: description, Description; AC 2)
- [MM-HOME] The section is a horizontally scrollable carousel of 10 Collector Crypt packs. (source: description, Description; Scope)
- [MM-HOME] Each tile leads either to the pack detail page or to the Buy Bottom Sheet. (source: description, Description)
- [API] Core layer story: MetaMask Mobile and the Collector Crypt API only, no middleware. (source: description, Description)
- [MM-HOME] Section header is "Collectibles >". (source: description, Scope)
- [MM-HOME] Each of the 10 tiles shows: pack art, a pack counter with a flame, the pack name, a social cue, an "Open · [price]" button. (source: description, Scope; AC 4)
- [API] Real data from Collector Crypt: pack name, price and availability. (source: description, Scope)
- [MM-HOME] Pack art: v1 assets from the Design team (not final, replaced when the final pack art is delivered). (source: description, Scope)
- [API] Mock data: Social API and Collectible API. (source: description, Scope)
- [MM-HOME] Selection and order: the top 10 Collector Crypt packs sold over the past 7 days, most sold first. (source: description, Business rule 1)
- [MM-HOME] In this story the selection is mocked with a hardcoded list of 10 pack codes; the real ranking comes with GAC-65. (source: description, Business rule 1 sub-bullet)
- [MM-HOME] Pack counter: the number of packs opened over the past 7 days for that pack, across all users. (source: description, Business rule 2)
- [MM-HOME] The flame shows next to the counter only when the counter is 20,000 or more. (source: description, Business rule 2; AC 5, ticked)
- [MM-HOME] In this story the counter is mocked with a static number per tile; real data comes with GAC-68. (source: description, Business rule 2 sub-bullet)
- [SOCIAL] Social cue: one person the user follows who has bought this pack at least once, or the pack's top buyer if none, shown as "[name] + [x] others" with their avatar. (source: description, Business rule 3)
- [SOCIAL] Tapping the avatar or name of the social cue does nothing. (source: description, Business rule 3 sub-bullet; AC 10, ticked)
- [SOCIAL] In this story the social cue is mocked with one static avatar and name per tile; real data comes with GAC-69. (source: description, Business rule 3 sub-bullet)
- [MM-HOME] Unavailable packs: a pack whose machine is closed is not shown. If Collector Crypt has stopped all machines, show the placeholder "No packs available right now". (source: description, Business rule 4)
- [MM-HOME] Visibility: the section shows only when the Collectibles feature flag is on. When it is on, every user sees it. (source: description, Business rule 5; AC 1)
- [ONBOARDING] First entry: the first time a user interacts with anything related to the Collectibles experience, from any entry point, they go through onboarding first, then land where they were going. Onboarding is never shown again after that. Until onboarding (GAC-106) is delivered, the user goes straight to where they were going. (source: description, Business rule 6)
- [MM-HOME] AC: "The section shows only when the Collectibles feature flag is on. When it is on, every user sees it." (source: description AC 1)
- [MM-HOME] AC: "The section sits between Perps and Predict sections". (source: description AC 2)
- [MM-HOME] AC: "The section shows the packs of the hardcoded list, in that order, scrollable horizontally." (source: description AC 3)
- [MM-HOME] AC: "Each tile shows the pack art, the pack counter, the pack name, the social cue and an "Open · [price]" button." (source: description AC 4)
- [MM-HOME] AC (ticked): "A long pack name is cut to one line with an ellipsis." (source: description AC 6)
- [NAV] AC: "Tapping the pack art, name or counter opens the pack detail page for that pack. Until it is delivered, it opens a placeholder." (source: description AC 7)
- [NAV] AC: "Tapping "Open · [price]" opens the Buy Bottom Sheet for that pack on top of Home. Until it is delivered, it opens a placeholder sheet." (source: description AC 8)
- [NAV] AC (ticked): "Tapping the header opens the Collectibles main page. Until it is delivered, it opens a placeholder." (source: description AC 9)
- [ANALYTICS] AC: "Analytics events fire as listed below." The Analytics section only says "To be edited with the Data Team (Edouard Bougon)"; no event is defined. (source: description AC 11, Analytics)
- [ONBOARDING] AC (ticked): "The first time the user taps anything in the section (tile, "Open" button or header), onboarding opens first, then the user lands where the tap leads. Onboarding is never shown again after that. Until onboarding is delivered, the user goes straight there." (source: description AC 12)
- [MM-HOME] Loading: while loading, skeleton tiles are shown. (source: description, states AC 1)
- [MM-HOME] A pack whose machine is closed is not shown. (source: description, states AC 2)
- [MM-HOME] If the Collector Crypt API fails, or no pack of the list is available, the placeholder "No packs available right now" is shown. (source: description, states AC 3)
- [MM-HOME] If a pack's art fails to load, the tile shows a neutral placeholder image and stays usable. (source: description, states AC 4)
- [MM-HOME] If a pack's price is missing, that tile is not shown. (source: description, states AC 5)
- [MM-HOME] When the user comes back to Home, the section reloads, so a pack that reopened appears again. (source: description, states AC 6)

Rules changed by comments (later than the body, not reflected in it):

- [OTHER] Design source of truth is Jason's Replit "Gacha-North-Star-Remix" (https://replit.com/t/metamask/repls/Gacha-North-Star-Remix). (source: comment by Benoit Mulocher on 2026-11-19)
- [MM-HOME] Tile: no more "Open · [price]" button. The price shows as plain text ("$25") under the social cue. (source: comment by Benoit Mulocher on 2026-11-19)
- [NAV] Tapping the price opens the Buy Bottom Sheet "for now" (open decision with Jason). (source: comment by Benoit Mulocher on 2026-11-19)
- [NAV] Tapping the pack art, name or counter still opens pack detail. (source: comment by Benoit Mulocher on 2026-11-19)
- [MM-HOME] Packs shown: only machines approved by Collector Crypt (Approved Machines, new clause in the agreement), and only while open. A machine that is withdrawn disappears from the list. (source: comment by Benoit Mulocher on 2026-11-19)
- [MM-HOME] Placeholder wording unchanged as of 2026-11-19: "No packs available right now". (source: comment by Benoit Mulocher on 2026-11-19)
- [INFRA] Approved Machines: Collector Crypt can withdraw a machine at any time and MetaMask must remove it within 2 business days. The list of approved machines needs to be updatable without an app release. (source: comment by Benoit Mulocher on 2026-11-23)
- [MM-HOME] Empty state when no pack is available: "No packs available" with "Check back soon or browse other packs.", as in Corey's state review page. (source: comment by Benoit Mulocher on 2026-11-23)
- [SOCIAL] Social is out of v1: the social cue ("[name] + [x] others") is removed from the tile. It will most likely be replaced by the pack's top card value, to be confirmed with Corey Janssen. (source: comment by Benoit Mulocher on 2026-11-23)
- [MM-HOME] Error messages and empty states are defined on the Replit page "collectibles-state-review" (not opened in this extraction). (source: comment by Corey Janssen on 2026-11-19)
- [MM-HOME] The flame icon is the Phosphor "fire" icon, fill weight, colour fa7000 (link https://phosphoricons.com/?q=fire&color=fa7000&weight=fill). (source: comment by Corey Janssen on 2026-12-01)
- [INFRA] Pack images are served from a CDN (assets); this was a blocker on 2026-11-19. (source: comment by Benoit Mulocher on 2026-11-19)

Open questions / ambiguities:

- Amanda Mahoney-Fernandes to create a dedicated image "No packs Available now". (source: description, Open Points)
- What replaces the social cue on the tile (most likely the pack's top card value) is "to be confirmed with Corey Janssen".
- Tapping the price opening the Buy Bottom Sheet is an "open decision with Jason".
- The empty-state copy changed between comments: "No packs available right now" (2026-11-19) versus "No packs available" + "Check back soon or browse other packs." (2026-11-23). The body still has the older wording.
- Analytics events are not defined.
- Where the pack images are stored (question to Andy Bridges, 2026-11-16).

Out of scope stated:

- Real data for the top 10 ranking (GAC-65).
- Real data for the 7-day pack counter (flame) (GAC-68, Advanced, Gacha API).
- Real data for the social cue (GAC-69, Social API).
- The Buy Bottom Sheet itself (GAC-77).
- The pack detail page (GAC-88).
- Onboarding on first entry (GAC-106).

## GAC-68: As a MetaMask User, I want to to see how many packs have been opened in the last 7 days for a specific pack

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). The ticket is vague; the only rule is in the summary. GAC-67 says real data for the 7-day pack counter "comes with GAC-68".

Rules:

- [PACK-LIST] Vague: show how many packs have been opened in the last 7 days for a specific pack (real data for the pack counter). No AC or data source is given in this ticket. (source: summary; cross-reference GAC-67 Business rule 2)

Open questions / ambiguities:

- No description, no acceptance criteria.

## GAC-71: As a MetaMask User, I want to access the Collectible Experience from the Trade Quick Actions "+" button

- Status: Done. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Replit "Gacha-North-Star". Referenced tickets: GAC-106, GAC-72, GAC-67. No Figma link.
- Attachments not read: 1 image (Screenshot 2026-11-04 at 14.35.06.png). The description says this screenshot "is the reference for layout" and shows the icon, so layout rules live in an unread image.

Rules:

- [NAV] Add a "Collectibles" item to the Trade Quick Actions menu that opens from the "+" button. (source: description, Description)
- [NAV] Item content: icon (as in the screenshot), title "Collectibles", subtitle "Explore packs and cards". (source: description, Scope; AC 1)
- [NAV] Position: the item is third in the Trade Quick Actions menu, between Perps and Predictions. (source: description, Scope; Business rule 1; AC 2, ticked)
- [NAV] Destination: the Collectibles main page. (source: description, Business rule 2)
- [API] Core layer story; real data: none; mock data: none. (source: description, Scope)
- [ONBOARDING] First entry: the first time a user interacts with anything related to the Collectibles experience, from any entry point, they go through onboarding first, then land where they were going. Onboarding is never shown again after that. Until onboarding (GAC-106) is delivered, the user goes straight to where they were going. (source: description, Business rule 3)
- [NAV] Visibility: the item shows only when the Collectibles feature flag is on. When it is on, every user sees it. (source: description, Business rule 4; AC 6, ticked)
- [NAV] AC: "The Trade Quick Actions menu shows a "Collectibles" item with its icon, the title "Collectibles" and the subtitle "Explore packs and cards"." (source: description AC 1)
- [NAV] AC (ticked): "Tapping it opens the Collectibles main page. Until the main page is delivered, it opens a placeholder." (source: description AC 3)
- [ONBOARDING] AC (ticked): "The first time the user taps the Collectibles item, onboarding opens first, then the user lands on the Collectibles main page. Onboarding is never shown again after that. Until onboarding is delivered, the user lands straight on the main page." (source: description AC 4)
- [NAV] AC (ticked): "The back arrow on the main page returns the user to the screen where the "+" sheet was opened." (source: description AC 5)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 7, Analytics)
- [NAV] If the feature flag can't be read, the item follows the app's default for that flag (hidden if the default is off). (source: description, states AC 1)
- [NAV] If the user is offline when tapping the item, the Collectibles main page still opens and shows its own error states (GAC-72). (source: description, states AC 2)
- [NAV] Same destination as the "Collectibles >" header on Home (GAC-67). (source: description, Notes)
- [OTHER] The design isn't final; the screenshot attached to the story is the reference for layout. (source: description, Notes)

Open questions / ambiguities:

- "We don't have that exact icon in the design system library yet." (source: comment by Francis Nepomuceno on 2026-11-20). The icon to use is therefore unresolved on the ticket.
- Analytics events are not defined.

Out of scope stated:

- The Collectibles main page and its navigation (GAC-72).
- Onboarding on first entry (GAC-106).
- "New" badge on the item at launch: separate story.
- Collectibles section on Home (GAC-67).

## GAC-72: As a MetaMask User, I want to navigate between the Collectibles main page and its Packs, Collection and Market screens

- Status: Done. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Replit "Gacha-North-Star-Remix" (source of truth since 19 Nov 2026), previous Replit (outdated). Referenced tickets: GAC-106, GAC-81, GAC-83, GAC-84, GAC-73, GAC-80, GAC-74, GAC-75, GAC-96, GAC-67, GAC-71, GAC-64. No Figma link.
- Attachments not read: 6 images (Screenshot 2026-11-16 at 11.44.25.png, 2026-11-23 at 11.07.45.png, 2026-11-25 at 10.47.35.png, 10.47.58.png, 10.48.03.png, 10.48.09.png). The description says the attached screenshot is the reference for layout.
- Note: the description body (three buttons below the hero carousel) is SUPERSEDED by the comment of 2026-11-25 (four top tabs). The body was not updated. AC 1 to 4 are ticked in the body.

Rules (description body, partly superseded):

- [NAV] The Collectibles main page (formerly the "Popular" tab) is the landing screen of the Collectibles experience. (source: description, Description)
- [NAV] Header: back arrow and the title "Collectibles". (source: description, Description; Scope; AC 2)
- [NAV] Body version: three buttons, each with an icon and a label (Packs, Collection, Market), below the hero carousel; each opens its screen. This replaces the floating tab bar and Home button of the previous design. Superseded on 2026-11-25 by top tabs. (source: description, Description; Scope)
- [NAV] This story sets up the navigation and an empty shell for each section of the main page and each screen; their content comes from their own stories. (source: description, Description; Scope)
- [API] Core layer story; real data: none, navigation only; mock data: none. (source: description, Scope)
- [NAV] Landing: the Collectibles experience opens on the main page from the "Collectibles >" header on Home and from the Collectibles item in the "+" Trade Quick Actions. (source: description, Business rule 1; AC 1, ticked)
- [ONBOARDING] First entry: the first time a user interacts with anything related to the Collectibles experience, from any entry point, they go through onboarding first, then land where they were going. Onboarding is never shown again after that. Until onboarding (GAC-106) is delivered, the user goes straight to where they were going. (source: description, Business rule 2)
- [NAV] Back: the back arrow always returns to the screen the user came from. Packs, Collection or Market opened from the main page: back to the main page. Main page: back to the MetaMask Home Page, or to the screen where the "+" sheet was opened. (Body version; changed by the 2026-11-25 comment.) (source: description, Business rule 3)
- [NAV] No memory: each entry opens on the screen its entry point asks for, never on the last screen used. (source: description, Business rule 4)
- [DISCOVERY] Main page layout, top to bottom (body version): header, hero carousel, the three buttons, "Just opened", "Popular with your friends", "Greatest hits". (source: description, Business rule 5)
- [NAV] AC (ticked): "Tapping the "Collectibles >" header on Home, or the Collectibles item in the "+" Trade Quick Actions, opens the main page." (source: description AC 1)
- [NAV] AC (ticked): "The main page shows the header with the back arrow and the title "Collectibles", and the three buttons Packs, Collection and Market below the hero carousel." (source: description AC 2)
- [NAV] AC (ticked): "Tapping Packs opens the Packs screen. Tapping Collection opens the Collection screen." (source: description AC 3)
- [NAV] AC (ticked): "Tapping Market opens the Market screen. Until the "Coming Soon" story is delivered, it shows a placeholder." (source: description AC 4)
- [NAV] AC: "On Packs, Collection and Market opened from the main page, the back arrow returns to the main page." (Contradicted by the 2026-11-25 comment.) (source: description AC 5)
- [NAV] AC: "On the main page, the back arrow returns to the screen the user came from." (source: description AC 6)
- [NAV] AC: "The system back gesture behaves the same as the back arrow." (source: description AC 7)
- [ONBOARDING] AC: "Whatever the entry point, a first-time user goes through onboarding before landing. A returning user never sees it again." (source: description AC 8)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 9, Analytics)
- [NAV] The header and the three buttons show immediately. Each section of the main page shows its own loading, empty and error state, defined in its story. (source: description, states AC 1)
- [NAV] If a section fails, the header, the three buttons and the other sections stay usable. (source: description, states AC 2)
- [NAV] Offline, the three buttons and the back arrow still work, and each screen shows its own error state. (source: description, states AC 3)

Rules changed by comments (later than the body):

- [NAV] Third button label: "Marketplace" instead of "Market" (the screen behind it does not change, "Coming soon" for now). (source: comment by Benoit Mulocher on 2026-11-23)
- [DISCOVERY] Social is out of v1, so "Popular with your friends" becomes a non-social "Popular today" section. Section order may still change; section content stays out of scope for this story. (source: comment by Benoit Mulocher on 2026-11-23)
- [DISCOVERY] An attribution "powered by Collector Crypt" was added to the Replit design. (source: comment by Corey Janssen on 2026-11-24)
- [NAV] Tabs at the top replace the three buttons below the hero carousel. Four tabs: Popular, Packs, Collection, Marketplace, shown under the header on every screen of the experience. (source: comment by Benoit Mulocher on 2026-11-25)
- [NAV] The main page becomes the "Popular" tab. The "Collectibles >" header on Home and the Collectibles item in the "+" Trade Quick Actions open it. (source: comment by Benoit Mulocher on 2026-11-25)
- [NAV] Header title: "Collectibles" on every tab (the design shows the tab name; the decision is to keep "Collectibles"). (source: comment by Benoit Mulocher on 2026-11-25)
- [NAV] Tabs are tap only, no swipe between tabs. (source: comment by Benoit Mulocher on 2026-11-25)
- [NAV] The tab bar stays pinned under the header when the content scrolls. (source: comment by Benoit Mulocher on 2026-11-25)
- [NAV] Back arrow: on any tab, it returns to where the user came from before entering the experience (Home, or the screen where the "+" sheet was opened). Switching tabs is not added to the back history. The system back gesture behaves the same. (source: comment by Benoit Mulocher on 2026-11-25)
- [NAV] Entry points open the tab they ask for (for example, the Home balance opens Collection). No memory of the last tab used. (source: comment by Benoit Mulocher on 2026-11-25)
- [DISCOVERY] Main page layout: header, tabs, hero carousel, then the sections. Section order and content stay out of scope for this story. (source: comment by Benoit Mulocher on 2026-11-25)
- [NAV] States: the header and the tabs show immediately and stay usable if a tab's content fails to load or the user is offline. (source: comment by Benoit Mulocher on 2026-11-25)

Open questions / ambiguities:

- The body was never updated to the tab design; the comment ends with "let me know if you want me to update the User Story body". The binding version is ambiguous on paper (body ACs ticked for the three-button version, latest comment specifies tabs).
- Analytics events are not defined.
- The design shows the tab name in the header while the comment requires "Collectibles" on every tab.

Out of scope stated:

- Pack Wheel and its "Open" button (GAC-81); "Just opened" (GAC-83); "Greatest hits" (GAC-84); "Popular with your friends" (GAC-73 and GAC-80); Packs screen content (GAC-74); Collection screen content (GAC-75); Market "Coming Soon" screen (GAC-96); onboarding on first entry (GAC-106); entry points into the experience (GAC-67, GAC-71, GAC-64).

## GAC-73: As a MetaMask User, I want to see which packs have gone longest without an Epic compared with their odds

- Status: In Progress. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: blocks GAC-80 (To Do); is cloned by GAC-112 ("[SOCIAL] CLONE old version of GAC-73", To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth since 19 Nov 2026). Referenced tickets: GAC-67, GAC-88, GAC-112, GAC-77, GAC-81, GAC-83, GAC-84, GAC-72. No Figma link.
- Attachments not read: 1 image (Screenshot 2026-11-16 at 11.44.36.png).
- Warning at the top of the ticket: "Legal review pending: the gauge in this story (countdown, colours and flames) must be validated by Legal (Megan Au) before it is built."

Rules:

- [DISCOVERY] Add an "Epic vs Odds" section (working title) to the Collectibles main page: a horizontally scrollable carousel of up to 10 packs, ranked by how many cards have been pulled since their last Epic compared with the average number of pulls per Epic. (source: description, Description; AC 1)
- [DISCOVERY] An info icon next to the title opens a short explanation (info bottom sheet). (source: description, Description; Scope)
- [DISCOVERY] Each tile is the Pack List Item from the Home Page (GAC-67), with two differences: the pack counter is replaced by the gauge, and the social cue line is replaced by the Epic odds and the number of pulls since the last Epic, as in "Epic 1% · 32 pulls since last Epic". (source: description, Description; Scope; AC 3)
- [API] Core layer story. Real data from Collector Crypt: pack name, price, availability and Epic odds. Mock data: the number of cards pulled since the last Epic (Collectible API). (source: description, Scope)
- [DISCOVERY] Average pulls per Epic = 1 ÷ the pack's Epic odds, always rounded up. Examples: 1% gives 100, 2.75% gives 37. (source: description, Business rule 1; AC 5)
- [DISCOVERY] Ratio = pulls since the last Epic ÷ average pulls per Epic. (source: description, Business rule 2)
- [DISCOVERY] Gauge below the average: green, showing the number of pulls left to reach the average as a negative number. Example: 32 pulls on a 100 average shows "-68". (source: description, Business rule 3)
- [DISCOVERY] Gauge at the average: "0", yellow, one flame. (source: description, Business rule 3)
- [DISCOVERY] Gauge above the average: the number of pulls beyond it as a positive number. Example: 112 pulls on a 100 average shows "+12". (source: description, Business rule 3)
- [DISCOVERY] Colours and flames above the average: yellow with one flame from a ratio of 1 up to 1.1, orange with two flames from 1.1 up to 1.5, red with three flames from 1.5. (source: description, Business rule 3; AC 4)
- [DISCOVERY] These flames are specific to this section and are not the popularity flame of the pack counter on Home (GAC-67). (source: description, Business rule 3)
- [DISCOVERY] Selection and order: the open Approved Machines with an Epic tier, highest ratio first, up to 10. Equal ratios are sorted by price, lowest first. A pack with no Epic tier, or whose Epic odds are missing, is not shown. (source: description, Business rule 4; AC 2)
- [DISCOVERY] Pulls since the last Epic: every card pulled from the pack counts, whatever the venue. The count goes back to 0 when an Epic is pulled. (source: description, Business rule 5)
- [DISCOVERY] In this story the pulls since last Epic are mocked with a static number per pack; real data comes with a separate Advanced story, shared with the counter on pack detail (GAC-88). (source: description, Business rule 5 sub-bullet)
- [DISCOVERY] Refresh: the counts, the gauges and the order update every time a card is pulled from one of the packs. In this story the mock is static, so the order does not change. (source: description, Business rule 6)
- [DISCOVERY] Epic odds are shown exactly as Collector Crypt provides them. (source: description, Business rule 7)
- [DISCOVERY] Info sheet: explains how the section is ranked and how the gauge works, and states that every pull is independent: past pulls don't change the odds of the next one. Copy to confirm with Legal. (source: description, Business rule 8)
- [DISCOVERY] AC: "The Collectibles main page shows an "Epic vs Odds" section with an info icon next to the title, and up to 10 packs scrollable horizontally." (source: description AC 1)
- [DISCOVERY] AC: "The packs follow the selection and order in the business rule above." (source: description AC 2)
- [DISCOVERY] AC: "Each tile is the Pack List Item from GAC-67, with the gauge in place of the pack counter and the Epic odds and pulls since the last Epic in place of the social cue." (source: description AC 3)
- [DISCOVERY] AC: "The gauge shows the number, colour and flames defined in the business rule, for example "-68" in green, "0" in yellow with one flame, "+12" in yellow with one flame, orange with two flames from a ratio of 1.1, red with three flames from 1.5." (source: description AC 4)
- [DISCOVERY] AC: "The average pulls per Epic is always rounded up." (source: description AC 5)
- [DISCOVERY] AC: "Tapping the info icon opens a bottom sheet explaining the section and stating that every pull is independent. Closing it returns to the main page." (source: description AC 6)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 7, Analytics)
- [DISCOVERY] Loading: while loading, skeleton tiles are shown. (source: description, states AC 1)
- [DISCOVERY] A pack whose machine is closed, not approved, without an Epic tier or without Epic odds is not shown. The remaining packs keep their order. (source: description, states AC 2)
- [DISCOVERY] If fewer than 10 packs qualify, the section shows the ones that do. (source: description, states AC 3)
- [DISCOVERY] If the Collector Crypt API fails, or no pack qualifies, the empty state "No packs available" with "Check back soon or browse other packs." is shown. The rest of the main page stays usable. (source: description, states AC 4)
- [DISCOVERY] The section replaces "Popular with your friends" on the main page, which moves out of v1 with Social. (source: description, Notes)
- [DISCOVERY] The current design still shows the social version ("Popular today"). The new section is to be designed. (source: description, Notes)
- [SOCIAL] Old (pre-rewrite, social version, now moved to GAC-112): if the user does not follow anyone, push to Follow and display top profiles plus a Follow CTA; if the user's friends did not buy a pack across the past 7 days, keep Popular Packs items. Not binding for v1 since Social is out of v1. (source: comment by Benoit Mulocher on 2026-11-12)

Open questions / ambiguities:

- Megan Au (Legal) must validate the gauge (countdown to the average, then yellow, orange and red with one to three flames), the tile content and the info sheet copy. Risk stated: "it can be read as "this pack is due for an Epic", while every pull is independent." Fallback if not validated: a neutral version showing only the pulls since the last Epic and the odds, one colour, no flames.
- Amanda Mahoney-Fernandes and Corey Janssen: design the gauge, the tile line, the info icon and bottom sheet, and confirm the final section title ("Epic vs Odds" is a working title).
- Edouard Bougon: source of the pulls since the last Epic per pack (Collectible API), and whether the order can update on every card pulled.
- The ratio band boundaries are inclusive/exclusive only by wording ("from 1 up to 1.1", "from 1.1 up to 1.5", "from 1.5"); AC 4 says orange starts "from a ratio of 1.1" and red "from 1.5".
- The 2026-11-23 comment asks Edouard Bougon and Francis Nepomuceno to review the proposal "now that Social is out of v1", so the body is a proposal pending review.
- Analytics events are not defined.

Out of scope stated:

- The social version of this section ("Popular with your friends") (GAC-112).
- Real data for the pulls since the last Epic (separate Advanced story).
- The Pack List Item itself (price, navigation, missing art and price rules) (GAC-67).
- The Buy Bottom Sheet itself (GAC-77); the pack detail page (GAC-88).
- The other sections of the Collectibles main page: GAC-81 (Pack Wheel), GAC-83 (Just opened), GAC-84 (Greatest hits).

## GAC-74: As a MetaMask User, I want to browse packs per category in the Packs Tab

- Status: Done. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth since 19 Nov 2026), previous Replit (outdated), Replit "collectibles-state-review" page (not opened), Phosphor fire icon link. Referenced tickets: GAC-72, GAC-67, GAC-68, GAC-87, GAC-77, GAC-88, GAC-81. No Figma link.
- Attachments not read: 10 images (4 screenshots of 2026-11-09, 5 of 2026-11-23, 1 of 2026-11-25).
- Note: the body was updated on 2026-11-25 (comment by Benoit Mulocher) and reflects the tab design.

Rules:

- [PACK-LIST] Build the Packs tab: a grid of all Collector Crypt packs, filtered by category through a row of chips. (source: description, Description)
- [PACK-LIST] The filter and sort buttons are visible; their bottom sheets come in a separate story (GAC-87). (source: description, Description; Scope)
- [API] Core layer story: MetaMask Mobile and the Collector Crypt API only, no middleware. (source: description, Description)
- [PACK-LIST] Header: back arrow and title "Collectibles". (source: description, Scope)
- [NAV] Tabs under the header, as defined in GAC-72, with Packs selected. (source: description, Scope; comment 2026-11-25)
- [PACK-LIST] A line shows the active filter and sort, with default values "All prices · Lowest price". (source: description, Scope; AC 3)
- [PACK-LIST] Category chips are horizontally scrollable, each with an icon: "All" first, then the categories. (source: description, Scope)
- [PACK-LIST] Two-column grid of pack tiles showing: pack art; a pack counter, with a flame from 20,000 (same rule as the Home tile in GAC-67); the pack name; an "Open · [price]" button. (source: description, Scope; AC 5)
- [PACK-LIST] Pack art: v1 assets from the Design team. (source: description, Scope)
- [API] Real data from Collector Crypt: packs, names, prices and availability. MetaMask data: the pack-to-category mapping and category order. Mock data: the pack counter (Collectible API). (source: description, Scope)
- [PACK-LIST] Packs shown: every public Collector Crypt pack whose machine is open, including MetaMask packs. Packs whose machine is closed are hidden. (source: description, Business rule 1)
- [PACK-LIST] Categories: each pack belongs to one category. Collector Crypt does not provide categories, so MetaMask keeps the pack-to-category mapping, updatable without an app release. (source: description, Business rule 2)
- [PACK-LIST] Chip order: categories are ordered by popularity, Pokémon first. The order is part of the same mapping. (source: description, Business rule 3)
- [PACK-LIST] A category with no open pack does not show its chip. (source: description, Business rule 3 sub-bullet)
- [PACK-LIST] Order of packs: by price, lowest first. Packs at the same price are ordered by category, in the chip order. Under a single category, packs are sorted by price, lowest first. (source: description, Business rule 4)
- [PACK-LIST] Pack counter (flame): same rule as the Home tile (GAC-67). In this story it is mocked with a static number per tile; real data comes with GAC-68. (source: description, Business rule 5)
- [PACK-LIST] Pack name and price come from Collector Crypt. The price is always in USD, shown as "Open · $25", even when the user has chosen another currency in MetaMask. The currency switch only applies to the Portfolio total and the cards' Insured Value. (source: description, Business rule 6; comment by Edouard Bougon on 2026-11-16: "Done on client side and only for the portfolio total balance and card "insured value"")
- [PACK-LIST] AC: "The Packs tab shows the header, the tabs, the filter and sort buttons, the filter and sort line, the category chips and a two-column grid of packs." (source: description AC 1)
- [PACK-LIST] AC: ""All" is selected by default." (source: description AC 2)
- [PACK-LIST] AC: "The filter and sort line reads "All prices · Lowest price" by default." (source: description AC 3)
- [PACK-LIST] AC: "Packs, chips and their order follow the business rule above." (source: description AC 4)
- [PACK-LIST] AC: "Each tile shows the pack art, the pack counter, the pack name and an "Open · [price]" button. No social cue on this tile." (source: description AC 5)
- [PACK-LIST] AC: "The flame shows next to the pack counter only when the counter is 20,000 or more." (source: description AC 6)
- [PACK-LIST] AC: "The pack name and price come from the Collector Crypt API. The price is in USD, as in "Open · $25", whatever currency the user has chosen." (source: description AC 7)
- [PACK-LIST] AC: "A long pack name is cut to one line with an ellipsis." (source: description AC 8)
- [PACK-LIST] AC: "Tapping a category chip shows only that category's packs. Tapping "All" shows every pack again." (source: description AC 9)
- [NAV] AC: "Tapping the pack art, name or counter opens the pack detail page for that pack. Until it is delivered, it opens a placeholder." (source: description AC 10)
- [NAV] AC: "Tapping "Open · [price]" opens the Buy Bottom Sheet for that pack on top of the Packs tab. Until it is delivered, it opens a placeholder." (source: description AC 11)
- [PACK-LIST] AC: "Tapping the filter or sort button opens a placeholder until GAC-87 is delivered." (source: description AC 12)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 13, Analytics)
- [PACK-LIST] Loading: while loading, skeleton chips and skeleton tiles are shown. (source: description, states AC 1)
- [PACK-LIST] If the Collector Crypt API fails, or no pack is open, the placeholder "No packs available right now" is shown, design per Design. (source: description, states AC 2)
- [PACK-LIST] If the selected category loses its last open pack on reload, its chip disappears and "All" is selected. (source: description, states AC 3)
- [PACK-LIST] If a pack has no category in the mapping, it shows under "All" only. At the same price, it comes after the packs of mapped categories. (source: description, states AC 4)
- [PACK-LIST] If the category mapping cannot be loaded, only "All" is shown, with every pack sorted by price, lowest first. (source: description, states AC 5)
- [PACK-LIST] If a pack's art fails to load, the tile shows a neutral placeholder image and stays usable. (source: description, states AC 6)
- [PACK-LIST] If a pack's price is missing, that tile is not shown. (source: description, states AC 7)
- [PACK-LIST] Non-card packs (Watches) are shown. Their Legal review is tracked separately. (source: description, Notes)
- [PACK-LIST] The tile layout may change: as on the Home tile in GAC-67, the pack's expected value may take the place of the social cue, pending Corey Janssen's validation. (source: description, Notes)
- [SEARCH] The search bar was removed from the Packs tab. (source: comment by Benoit Mulocher on 2026-11-25)
- [PACK-LIST] The new filter and sort line sits under the chips; how it changes and the active state of the buttons stay in GAC-87. (source: comment by Benoit Mulocher on 2026-11-25)
- [PACK-LIST] Empty and error states: per Corey Janssen's states review (Replit "collectibles-state-review", not opened). (source: comment by Benoit Mulocher on 2026-11-25; comment by Corey Janssen on 2026-11-19)
- [PACK-LIST] The flame icon is the Phosphor "fire" icon, fill weight, colour fa7000. (source: comment by Corey Janssen on 2026-12-01)
- [INFRA] The pack-to-category mapping, category order and tier mapping (owner Benoit Mulocher) are also used by GAC-81 and GAC-88. (source: description, Dependencies)

Open questions / ambiguities:

- Benoit Mulocher: confirm with Legal (Megan Au) that Watches packs can stay at launch. "Withdrawing them later would be heavy work for Engineering."
- Edouard Bougon: rework the category mapping solution (also comment 2026-11-12).
- The body says "Packs shown: every public Collector Crypt pack whose machine is open", while GAC-67's later comment restricts lists to Approved Machines. The Packs tab body does not mention Approved Machines.
- The empty state copy is "No packs available right now" here, versus "No packs available" + "Check back soon or browse other packs." in the GAC-67 comment of 2026-11-23 and in GAC-73.
- Analytics events are not defined.

Out of scope stated:

- Filter and sort bottom sheets, and how the filter and sort line changes when they are used (GAC-87).
- Real data for the 7-day pack counter (flame) (GAC-68).
- Tabs and back navigation (GAC-72).
- The Buy Bottom Sheet itself (GAC-77); the pack detail page (GAC-88).

## GAC-75: As a MetaMask user, I want to see the value of my collection and the list of my cards in the Collection screen

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth), Notion "MetaMask Content Design Style Guide" (comment, not opened). Referenced tickets: GAC-72, GAC-83, GAC-64, GAC-105, GAC-63, GAC-104, GAC-89, GAC-90, GAC-92, GAC-76 (closed, same screen). No Figma link.
- Attachments not read: 1 image (Screenshot 2026-11-16 at 11.45.08.png).

Rules:

- [COLLECTION] Build the Collection tab: the total value of the user's cards at the top, then a searchable grid of every Collector Crypt card held by the selected account. (source: description, Description)
- [COLLECTION] Each card shows its key details and, while it can still be sold back, the time left to do so. (source: description, Description)
- [API] Core layer story: MetaMask Mobile and the Collector Crypt API only, no middleware. Real data from Collector Crypt: cards, Insured Values, grades and buyback windows. No mock data in this story: every value comes from Collector Crypt. (source: description, Description; Scope; Business rule 7)
- [COLLECTION] Header: back arrow, title "Collectibles", History icon (visible, not clickable). (source: description, Scope)
- [NAV] Tabs under the header, as defined in GAC-72, with Collection selected. (source: description, Scope)
- [COLLECTION] Collection value shown in large type. (source: description, Scope)
- [SEARCH] A "Search cards" bar. (source: description, Scope)
- [COLLECTION] Filter button and sort button are visible; their bottom sheets are out of scope (GAC-89). (source: description, Scope)
- [COLLECTION] A line shows the active filter and sort, with default values "All prices · Newest". (source: description, Scope; AC 2)
- [COLLECTION] Two-column grid of Card List Items, as defined in GAC-83, with a "Buyback · [n]h left" pill on the slab while the card can still be sold back. (source: description, Scope)
- [COLLECTION] The whole collection is loaded at once, no pagination. The largest holders need a few calls, which stays invisible to the user. (source: description, Scope; Business rule 8)
- [PORTFOLIO-VALUE] Collection value: same rule as the Collectibles value on Home (GAC-64): the sum of the Insured Values of every Collector Crypt card held by the selected account, in the user's Portfolio currency. (source: description, Business rule 1)
- [COLLECTION] Money format: follows the MetaMask Content Design Style Guide (balances and totals with two decimals, prices without ".00" on whole amounts, one format per list). (source: description, Business rule 2)
- [COLLECTION] Cards listed: every Collector Crypt card held by the selected account, whatever its origin (bought through MetaMask, on Collector Crypt or another venue, or received from another address). Only Collector Crypt cards. (source: description, Business rule 3)
- [COLLECTION] Default order "Newest": most recently received or opened first. (source: description, Business rule 4)
- [BUYBACK] "Buyback · [n]h left" pill: shown only while the card's buyback offer is still open (72 hours from the pack opening), with the hours remaining. Hidden once the window has closed. (source: description, Business rule 5)
- [BUYBACK] Under one hour, the pill counts in minutes ("Buyback · [n]m left"). (source: description, Business rule 5 sub-bullet)
- [SEARCH] Search matches the card name. (source: description, Business rule 6)
- [COLLECTION] AC: "The Collection tab shows the header, the tabs, the collection value, the search bar, the filter and sort buttons, the filter and sort line and a two-column grid of cards." (source: description AC 1)
- [COLLECTION] AC: "The filter and sort line reads "All prices · Newest" by default." (source: description AC 2)
- [PORTFOLIO-VALUE] AC: "The collection value follows the GAC-64 rule, for the selected account only, in the user's Portfolio currency, formatted per the style guide. Tapping it does nothing." (source: description AC 3)
- [COLLECTION] AC: "The P&L and the chart are not shown." (source: description AC 4)
- [COLLECTION] AC: "The History icon is visible and does nothing when tapped. No Gachadex icon is shown." (source: description AC 5)
- [COLLECTION] AC: "The grid lists the cards and orders them per the business rule above." (source: description AC 6)
- [COLLECTION] AC: "Each tile is the Card List Item from GAC-83, with its value formatted per the style guide and the "Buyback · [n]h left" pill while the buyback window is open." (source: description AC 7)
- [BUYBACK] AC: "The "Buyback · [n]h left" pill shows only on cards whose buyback window is still open, with the time remaining." (source: description AC 8)
- [SEARCH] AC: "Typing in the search bar filters the grid by card name as the user types." (source: description AC 9)
- [NAV] AC: "Tapping a card opens its card details page. Until GAC-90 is delivered, it opens a placeholder." (source: description AC 10)
- [COLLECTION] AC: "Tapping the filter or sort button opens a placeholder until GAC-89 is delivered." (source: description AC 11)
- [COLLECTION] AC: "All the account's cards are loaded at once. Scrolling never triggers a new load." (source: description AC 12)
- [COLLECTION] AC: "Switching account updates the value and the grid to that account's cards." (source: description AC 13)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 14, Analytics)
- [COLLECTION] Loading: while loading, a skeleton is shown for the collection value and the tiles. (source: description, states AC 1)
- [COLLECTION] If the Collector Crypt API fails, an error message per Design is shown in the list area and the collection value shows "-". (source: description, states AC 2)
- [COLLECTION] When the selected account holds no Collector Crypt card, the value shows $0.00 (or 0.00 in the user's currency) and the list area shows an empty state per Design, with a CTA to the Packs tab. (source: description, states AC 3)
- [SEARCH] When no card matches the search, an empty state per Design says no cards were found. (source: description, states AC 4)
- [COLLECTION] Missing slab images and Insured Values follow the Card List Item rules in GAC-83. (source: description, states AC 5)
- [BUYBACK] When a card's buyback window closes while the screen is open, its pill disappears. (source: description, states AC 6)
- [COLLECTION] The design shows the P&L and a value chart. Both stay hidden in Core and may come with future stories. (source: description, Notes)
- [COLLECTION] Amounts follow the MetaMask Content Design Style Guide, where they differ from the design. (source: description, Notes)
- [COLLECTION] Loading volume: max 3 calls for the biggest holders (0.006% of users). Supporting data: 17,694 wallets held 83,452 cards (mean 4.72; 85.9% of wallets hold at most 4 cards; P50 1, P90 6, P95 14, P99 66, P99.9 342, max 1,267). (source: comment by Edouard Bougon on 2026-11-16)
- [OTHER] Style guide summary: prices and labels drop ".00" on whole amounts and show cents only when they exist ("$28", "Open · $28", "$28.50"; not "$28.00" on a price label). Balances, totals and amounts where money moves always show two decimals ("$28.00 USDC"). Lists and rows use one format: if any amount needs cents, show cents on all of them ("$28.00, $28.50, $5,000.00"; not "$28, $28.50, $5,000"). (source: comment by Corey Janssen on 2026-11-19)
- [COLLECTION] When the card list scrolls, the collection value scrolls away and the search bar, the filter and sort line and both buttons stay pinned under the tabs. (source: comment by Benoit Mulocher on 2026-11-30; not in the body)
- [COLLECTION] The Card List Item is defined in GAC-83 (previously GAC-88). (source: comment by Benoit Mulocher on 2026-11-25)

Open questions / ambiguities:

- Corey Janssen: confirm the two empty states (no card in the Collection, no card matching the search) are in the states review.
- "Newest" mixes two timestamps ("most recently received or opened first") without saying which field is used.
- Analytics events are not defined.

Out of scope stated:

- Collection value chart (GAC-105, hidden in Core).
- P&L: hidden in Core, separate story in GAC-63.
- History (sales and purchases), behind the History icon (GAC-104).
- Filter and sort bottom sheets and how the line changes (GAC-89).
- Card details page (GAC-90); buyback from the card details page (GAC-92).
- Tabs and back navigation (GAC-72); Collectibles value on Home (GAC-64).

## GAC-77: As a MetaMask User, I want to get a Bottom Sheet to open packs

- Status: In Progress. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth), Replit "collectibles-state-review" (not opened). Referenced tickets: GAC-107, GAC-97, GAC-98, GAC-99, GAC-102, GAC-103, GAC-78. No Figma link.
- Attachments not read: 5 images on the ticket (2 screenshots of 2026-11-16, 3 of 2026-11-24) plus 3 inline images in the comment of 2026-11-24. The description says "The screenshots attached to this story are the reference for layout."
- Note: 18 comments. The body was NOT updated after the comments of 2026-11-23, 2026-11-24, 2026-11-25 and 2026-12-01, which change quantity chips, max, fees, pay-with and Add Funds behaviour. See "Rules changed by comments".

Rules (description body):

- [PURCHASE] A single Buy Bottom Sheet that every entry point opens for a given pack: the Home carousel, the Pack Wheel on the Collectibles main page, "Popular with your friends", the Packs screen, the pack detail page, the card details page of someone else's card ("Buy pack") and the sold screen ("Open again"). (source: description, Description; AC 1)
- [PURCHASE] The user picks how many packs to buy, chooses whether Commons are bought back automatically and whether to skip the reveals, and taps "Open [n] pack(s)". (source: description, Description)
- [FUNDING] In this story the user pays with USDC on Solana only. If they don't have enough, the button reads "Add Funds" and opens Quick Buy. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: pack name, price and availability. USDC balance from the wallet. Mock data: none. (source: description, Scope)
- [PURCHASE] Header: pack name and a close button. (source: description, Scope)
- [PURCHASE] Amount: pack price × quantity, in large type. (source: description, Scope)
- [PACK-SELECT] Quantity: a stepper (− / +) showing "[n] pack(s)", and shortcut chips "1 pack", "2 packs", "5 packs", "Max ([n])". (Body version; changed by comments.) (source: description, Scope)
- [AUTO-SELL] Toggle "Auto-buyback for Commons" (Turbo) with an info icon: displayed in this story, its behaviour comes with GAC-107. (source: description, Scope)
- [PURCHASE] Toggle "Skip reveals". (source: description, Scope)
- [FUNDING] "Pay with" line: USDC logo and available balance in USDC ("USDC 1,094.67 available"). Fixed on USDC on Solana, no selector. (Body version; changed by comments.) (source: description, Scope)
- [PURCHASE] A "Total" line. (source: description, Scope)
- [PURCHASE] Main button: "Open [n] pack(s)", or "Add Funds" when the USDC balance is too low. (source: description, Scope)
- [PURCHASE] The text "You must be 18 or older to purchase" is shown. (source: description, Scope)
- [PURCHASE] Buying and opening the packs happens with one confirmation. (source: description, Scope; AC 11)
- [PURCHASE] Price: from Collector Crypt, in USD. The amount is pack price × quantity. The price doesn't change between opening the sheet and confirming. (source: description, Business rule 1)
- [PURCHASE] Total: pack price × number of packs, the same as the amount. No fee is added and Solana network fees are not shown. (Body version; fees model changed by comments.) (source: description, Business rule 2)
- [PACK-SELECT] Quantity: minimum 1. Max is the largest quantity the user can afford with their USDC, capped at the per-purchase limit (10, 15 or 20, to confirm). The Max chip shows the number, as in "Max (43)". (Body version; resolved to 20 and "Max" without number by comments.) (source: description, Business rule 3)
- [FUNDING] Pay with: fixed on USDC on Solana in this story. Choosing another crypto through MetaPay comes with a separate story. (Body version; changed by comment of 2026-12-01.) (source: description, Business rule 4)
- [FUNDING] Add Funds: when the USDC balance is lower than the total, "Add Funds" opens Quick Buy for USDC on Solana. (Body version; changed by comment of 2026-12-01.) (source: description, Business rule 5)
- [PURCHASE] Skip reveals: the user's last choice is remembered (off the first time). (source: description, Business rule 6)
- [AUTO-SELL] Turbo ("Auto-buyback for Commons"): off each time the sheet opens. The toggle is displayed in this story. What it does to the purchase is defined in GAC-107. (source: description, Business rule 7)
- [PURCHASE] Network fee: if the user holds no SOL, Collector Crypt pays the network fee and the purchase still goes through. (source: description, Business rule 8)
- [PURCHASE] Pack availability: a pack can be bought only while its machine is open and has stock. (source: description, Business rule 9)
- [PURCHASE] Age: the 18+ text is always shown. The required age is to confirm with Legal. (source: description, Business rule 10)
- [PURCHASE] AC: "Every entry point opens the same sheet for the selected pack." (source: description AC 1)
- [PURCHASE] AC: "The sheet shows the pack name, the amount, the quantity stepper and chips, the "Auto-buyback for Commons" toggle, the "Skip reveals" toggle, the "Pay with" line, the "Total" line, the main button and the 18+ text." (source: description AC 2)
- [PURCHASE] AC: "Defaults each time the sheet opens: quantity is 1, "Auto-buyback for Commons" is off, "Skip reveals" shows the user's previous choice (off the first time)." (source: description AC 3)
- [PACK-SELECT] AC: "The minus button is disabled at 1. The plus button is disabled at the per-purchase limit." (Stepper removed per comment of 2026-11-25.) (source: description AC 4)
- [PACK-SELECT] AC: "Max sets the largest quantity the user can afford, up to the limit, and the chip shows that number." (source: description AC 5)
- [PACK-SELECT] AC: "The chips and the stepper stay in sync. The amount, the total and the button label update with the quantity." (source: description AC 6)
- [PURCHASE] AC: "The total always equals pack price × number of packs, as in "$25" for 1 pack and "$50" for 2 packs of a $25 pack." (source: description AC 7)
- [FUNDING] AC: ""Pay with" shows the USDC logo and the available USDC balance. Tapping it does nothing." (Changed by comment of 2026-12-01.) (source: description AC 8)
- [PURCHASE] AC: "With enough USDC, the button reads "Open [n] pack(s)", as in "Open 1 pack" or "Open 2 packs"." (source: description AC 9)
- [FUNDING] AC: "Without enough USDC, the button reads "Add Funds" and opens Quick Buy for USDC on Solana. After funding, or if the user leaves Quick Buy, they are back on the sheet with the same pack, quantity and toggles." (source: description AC 10)
- [PURCHASE] AC: "Tapping "Open [n] pack(s)" buys and opens all the packs with a single confirmation from the user." (source: description AC 11)
- [SNAP-SECURITY] AC: "Before the user confirms, the purchase is checked to match what they chose (pack, number of packs, amount)." (source: description AC 12)
- [PURCHASE] AC: "If the user holds no SOL, the purchase still goes through." (source: description AC 13)
- [PURCHASE] AC: "After the button is tapped, it shows a loader and "Buying", and can't be tapped again, so the purchase can't be sent twice." (Label changed to "Opening..." by comments.) (source: description AC 14)
- [NAV] AC: "With "Skip reveals" off, the user goes to the reveal flow, starting with the wheel. With it on, they go straight to the revealed card (1 pack) or the batch summary (several packs). Until those screens are delivered, a placeholder is shown." (source: description AC 15)
- [PURCHASE] AC: "The close button and swiping down close the sheet without buying." (source: description AC 16)
- [AUTO-SELL] AC: "Until GAC-107 is delivered, the "Auto-buyback for Commons" toggle can be switched but changes nothing in the purchase." (source: description AC 17)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 18, Analytics)
- [PURCHASE] Loading: while the pack data and the balance load, the amount and the button show a skeleton and the button is disabled. (source: description, states AC 1)
- [PURCHASE] If the pack data fails to load, an error message per Design is shown and the button is disabled. (source: description, states AC 2)
- [FUNDING] If the balance fails to load, the "Pay with" line shows "-". Max and the main button are disabled until it loads. (source: description, states AC 3)
- [PURCHASE] If the purchase fails, an error message per Design is shown and the user stays on the sheet with the same choices. (source: description, states AC 4)
- [BATCH] If only some packs of a multi-pack purchase go through, a message per Design tells the user how many were bought, and they continue with those. (source: description, states AC 5)
- [FUNDING] The currency shows its own logo (USDC logo for USDC), not a generic placeholder. (source: description, Notes)
- [PURCHASE] The design shows a total of $25.01 for one $25 pack. That is a design error: the total is pack price × number of packs. (source: description, Notes)

Rules changed by comments (later than the body, in chronological order):

- [FUNDING] MetaPay integration in 2 steps: first without the arrow, Pay With fixed on USDC on Solana; when MetaPay is available, add the feature. (source: comment by Benoit Mulocher on 2026-11-13)
- [PURCHASE] Proposal by content design (later contested): no network fee on the buy sheet; total stays pack price × quantity; network fee goes in a Fees bottom sheet following the Perps fee sheet. Fees sheet copy: Title "Fees"; Body "You pay the pack price plus a small Solana network fee."; Rows "Pack price (n) $X · Network fee $0.01 (or "Less than $0.01")"; Button "Got it". If Collector Crypt covers the fee (user has no SOL), the row reads "Covered by Collector Crypt" and the total is just the pack price. "We shouldn't say "Paid by MetaMask" here since MetaMask isn't paying." Superseded by the 2026-11-24 comment. (source: comment by Corey Janssen on 2026-11-19)
- [PURCHASE] The loader label should be "Opening" to match the Open wording, not "Buying". (source: comment by Corey Janssen on 2026-11-19; confirmed "Opening..." by Benoit Mulocher on 2026-11-23)
- [PURCHASE] Facts stated about fees: the user pays the Solana network fee if he has SOL; there is no MetaMask fee; how the network fee is charged relative to the USDC payment is "not sure" (question to Edouard Bougon). (source: comment by Benoit Mulocher on 2026-11-23 05:34)
- [OTHER] New design source: Jason's Replit "Gacha-North-Star-Remix". (source: comment by Benoit Mulocher on 2026-11-23 05:44)
- [PACK-SELECT] Max chip shows "Max" without a number. (source: comment by Benoit Mulocher on 2026-11-23 05:44)
- [FUNDING] Pay with shows the balance as "USDC ($950.22)". (source: comment by Benoit Mulocher on 2026-11-23 05:44)
- [PURCHASE] Loader on the button: "Opening..." instead of "Buying". (source: comment by Benoit Mulocher on 2026-11-23 05:44)
- [PURCHASE] Error messages, partial batch message and loader follow Corey's state review page. (source: comment by Benoit Mulocher on 2026-11-23 05:44)
- [AUTO-SELL] "Auto-buyback for Commons" info sheet: the buyback percentage must come from the pack's buyback rate, not a fixed 85%. (source: comment by Benoit Mulocher on 2026-11-23 05:44)
- [PURCHASE] Interim fees model (explicitly replaced the next day): Total on the sheet = number of packs × pack price + fees; a Fees row opens a Fees sheet showing only the fees: Network fee (the Solana transaction fee if the user holds SOL; if not, $0, marked "Paid by Collector Crypt"), MetaMask fee 0%, Bridge fee only when the user pays with something other than USDC on Solana (MetaPay fees). Superseded by the 2026-11-24 comment. (source: comments by Benoit Mulocher on 2026-11-23)
- [NAV] Entry points renamed: "Buy pack" on someone else's card is now "Open pack", and the sold screen button is "Open another pack". (source: comment by Benoit Mulocher on 2026-11-23 05:44)
- [PURCHASE] Fees, final stated model ("same model as MetaMask Predict", replaces the fees point of the previous comment): no "Fees" line on the Buy bottom sheet anymore. The "Total" label gets a dotted underline and is tappable. (source: comment by Benoit Mulocher on 2026-11-24 09:38)
- [PURCHASE] Tapping "Total" opens a "Price details" bottom sheet with: Packs price: "[n] pack(s) at $[x] each."; Bridge fees: "Service fees for processing the conversion to USDC on Solana" ($0 when the user pays with USDC on Solana; the Swap and Bridge fees when the user pays with any other token); Total (packs price + Bridge fees). (source: comment by Benoit Mulocher on 2026-11-24 09:38)
- [PACK-SELECT] Quick buttons: 1 pack, 5 packs, 10 packs, Max. (source: comment by Benoit Mulocher on 2026-11-24 09:38)
- [PACK-SELECT] New slider to pick the number of packs (Design is still improving it). (source: comment by Benoit Mulocher on 2026-11-24 09:38)
- [PACK-SELECT] On 2026-11-24: "We keep the + and − buttons, even though the latest design removed them." Reversed on 2026-11-25: "no +/- as discussed in sync on 11/25". (source: comment by Benoit Mulocher on 2026-11-24; comment by Corey Janssen on 2026-11-25)
- [PURCHASE] Add a "No Fees" green chip, appearing only when the user is paying in USDC on Solana. (source: comment by Benoit Mulocher on 2026-11-24 10:52)
- [PACK-SELECT] Max = 20. (source: comment by Benoit Mulocher on 2026-12-01)
- [FUNDING] If the user does not have enough funds, the Open button changes into "Add Funds". Clicking Add Funds opens MetaPay to complete the payment, covering the missing funds with another currency or via On-Ramp. (source: comment by Benoit Mulocher on 2026-12-01)
- [FUNDING] MetaPay included: when the user clicks on USDC, it opens the MetaPay bottom sheet to select the currency. (source: comment by Benoit Mulocher on 2026-12-01)

Open questions / ambiguities:

- Per-purchase limit: body says "10, 15 or 20 (not less)" and "The design shows "Max (43)""; the 2026-12-01 comment sets "Max = 20".
- Benoit Mulocher: confirm the 18+ text and the required age with Legal (Megan Au).
- Benoit Mulocher, Amanda Mahoney-Fernandes: the loader on the button and the message when only some packs of a batch are bought.
- Amanda Mahoney-Fernandes: design the error messages. Corey Janssen: final content of the sheet, improved slider design.
- Quick Buy module: Andrew Breslin to confirm reuse. The 2026-12-01 comment replaces Quick Buy with MetaPay for Add Funds; the body still says Quick Buy.
- Whether the Solana network fee is displayed anywhere: the final "Price details" sheet (2026-11-24) lists only packs price, Bridge fees and Total, with no network fee row, while the user pays the network fee when holding SOL.
- "Edouard Bougon to check MetaPay fees when user pay with ETH" (2026-11-13); a truncated comment "Jupiter don't" (2026-11-13) has no clear meaning.
- The sold screen button label: this ticket's comment says "Open another pack"; GAC-79 body says the label stays "Open again".
- "Popular with your friends" is listed as an entry point although Social is out of v1.
- Analytics events are not defined.

Out of scope stated:

- Turbo behaviour and its info content (GAC-107).
- Paying with another crypto through MetaPay: separate story (contradicted by the 2026-12-01 comment "MetaPay included").
- The reveal flow (GAC-97, GAC-98, GAC-99); the batch summary (GAC-102, GAC-103); the revealed card (GAC-78).
- Users in a region blocked by Legal: a different bottom sheet, separate story.
- The Quick Buy module itself: existing module, used as it is.

## GAC-78: As a MetaMask User, I want to see the slab I pulled after the reveal flow

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: relates to GAC-91 (To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth), Replit "collectibles-state-review" (not opened). Referenced tickets: GAC-79, GAC-90, GAC-83, GAC-97, GAC-98, GAC-99, GAC-102, GAC-103, GAC-107, GAC-101, GAC-67, GAC-77. No Figma link.
- Attachments not read: 2 images (Screenshot 2026-11-05 at 11.25.33.png, Screenshot 2026-11-25 at 12.18.04.png).

Rules:

- [REVEAL] After the reveal, the user lands on a screen showing the graded card (slab) they pulled, with its details and the buyback offer. From here they either accept the buyback or keep the card. (source: description, Description)
- [REVEAL] This story covers a single pack, for a card that has not been sold yet. (source: description, Description)
- [CARD-DETAIL] It defines the Card Detail Block, reused by the sold screen (GAC-79) and the card details page (GAC-90). (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: card details, Insured Value and buyback offer. Mock data: none. (source: description, Scope)
- [REVEAL] Share icon (top right), visible but not clickable. (source: description, Scope; AC 10)
- [CARD-DETAIL] Card Detail Block contains: slab image; card name; subtitle "[year] [card set]" (same format as the Card List Item in GAC-83); a line "[grader] [grade] · [rarity]", for example "PSA 10 · Rare"; stats row: Year, Market value, Grade; background glow in the colour of the card's rarity tier. (source: description, Scope)
- [BUYBACK] Primary button "Accept buyback · [amount]", swipe to confirm. (source: description, Scope)
- [REVEAL] Secondary button "Keep card". (source: description, Scope)
- [REVEAL] Ownership: the card belongs to the user from the moment they Open the Pack. Nothing on this screen can change the outcome. (source: description, Business rule 1)
- [CARD-DETAIL] Market value: the card's Insured Value from Collector Crypt, labelled "Market value". Collector Crypt updates Insured Values daily. Currency to confirm (see Open Points). (source: description, Business rule 2)
- [BUYBACK] Buyback offer: a percentage of the card's Insured Value, set per pack by Collector Crypt, shown in USD since it is paid in USDC. The offer is open for 72 hours from the pack opening. (source: description, Business rule 3)
- [OTHER] Money format: follows the MetaMask Content Design Style Guide. (source: description, Business rule 4)
- [CARD-DETAIL] Rarity: the tier name in the "[grader] [grade] · [rarity]" line, and the background glow in the colour of that tier, from the Design tier ladder. (source: description, Business rule 5)
- [BUYBACK] Accept buyback: the user swipes the button to the right to confirm. A tap alone does nothing, so a card can't be sold by accident. (source: description, Business rule 6)
- [COLLECTION] Keep: a kept card stays in the user's Collection, and the buyback offer stays open there until its window closes. (source: description, Business rule 7)
- [REVEAL] AC: "After the reveal of a single pack, the user lands on this screen for the card they pulled." (source: description AC 1)
- [REVEAL] AC: "The screen shows the Share icon, the Card Detail Block and both buttons. There is no close button." (source: description AC 2)
- [CARD-DETAIL] AC: "The subtitle reads "[year] [card set]" and the line under it reads "[grader] [grade] · [rarity]"." (source: description AC 3)
- [CARD-DETAIL] AC: "The background glow takes the colour of the card's rarity tier." (source: description AC 4)
- [CARD-DETAIL] AC: "Market value shows the card's Insured Value from Collector Crypt." (source: description AC 5)
- [BUYBACK] AC: ""Accept buyback · [amount]" shows the live buyback offer for this card, in USD." (source: description AC 6)
- [BUYBACK] AC: "Swiping "Accept buyback" to the right opens the buyback flow. Until GAC-79 is delivered, it opens a placeholder. A tap alone does nothing." (source: description AC 7)
- [NAV] AC: "Tapping "Keep card" returns the user to the screen they started from. The card stays in their Collection. Once GAC-101 is delivered, the keep sequence plays instead and the user lands on the Collection." (source: description AC 8)
- [NAV] AC: "The system back gesture does the same as "Keep card"." (source: description AC 9)
- [REVEAL] AC: "The Share icon is visible but does nothing when tapped." (source: description AC 10)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 11, Analytics)
- [REVEAL] Loading: while the card details load, a skeleton is shown for the Card Detail Block and both buttons. (source: description, states AC 1)
- [REVEAL] If the slab image fails to load, a skeleton is shown and the screen stays usable. (source: description, states AC 2)
- [CARD-DETAIL] If the year or the Insured Value is missing, that stat shows "-". (source: description, states AC 3)
- [REVEAL] If the card details fail to load, an error message per Design is shown and "Keep card" stays available. (source: description, states AC 4)
- [CARD-DETAIL] The Card Detail Block changes here (no header line, new subtitle, rarity shown by the background glow) carry over to GAC-79 and GAC-90. (source: description, Notes)
- [SOCIAL] Post on MetaMask Social is out of v1; the Post on MetaMask Social icon is removed. The Share icon stays, not clickable. (source: description, Notes; comment by Benoit Mulocher on 2026-11-25)
- [CARD-DETAIL] "[grader] [grade] · [rarity]" is plain text instead of chips; rarity colour is shown by the background glow, no colour dot. (source: comment by Benoit Mulocher on 2026-11-25)
- [REVEAL] Error states: per Corey Janssen's states review. (source: comment by Benoit Mulocher on 2026-11-25)

Open questions / ambiguities:

- Megan Au: confirm the label "Market value" for Collector Crypt's Insured Value.
- Edouard Bougon, Francis Nepomuceno: Market value in USD or in the user's Portfolio currency. Example of the conflict: a user in EUR would see "€106.15" next to "Accept buyback · $109.25". Benoit Mulocher "to make the call on currencies" (2026-11-25). Idea noted, not decided: on tap, the currency switches between USD and the user's chosen currency (comment 2026-11-25).
- Analytics events are not defined.

Out of scope stated:

- The reveal flow (wheel, slash, step-by-step reveal): GAC-97, GAC-98, GAC-99.
- Several packs (counter, next card, batch summary): GAC-102 and GAC-103.
- The buyback itself (GAC-79). Turbo Commons already sold back (GAC-107).
- "Keep card" animation and sound (card to Collection) (GAC-101).
- The Share action: separate story.

## GAC-79: As a MetaMask User, I want to be sell back my card using the Buyback feature

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: P0-design-reviewed, collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth), Replit "collectibles-state-review" (not opened). Referenced tickets: GAC-78, GAC-92, GAC-102, GAC-103, GAC-107, GAC-77. No Figma link.
- Attachments not read: 2 images (Screenshot 2026-11-16 at 11.46.23.png, Screenshot 2026-11-25 at 14.16.26.png).

Rules:

- [BUYBACK] After the reveal of a single pack, the user swipes "Accept buyback" on the revealed card and lands straight on the sold screen. The card is sold back to Collector Crypt, the USDC lands in their wallet, and the screen confirms the sale with the amount received and their updated USDC balance. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: card details and the sale amount. Balance from the wallet. Mock data: none. (source: description, Scope)
- [BUYBACK] Goal: selling back a card is the fastest action in the product: one swipe, no confirmation screen. (source: description, Goal)
- [BUYBACK] Sold screen content: USDC balance pill (top centre) with USDC logo and the updated USDC on Solana balance, as in "1,034.47", not clickable; close button (top right); Card Detail Block as defined in GAC-78, with a "SOLD" ribbon on the slab; "You received [amount] USDC"; "Open again" button. (source: description, Scope)
- [BUYBACK] Buyback amount: a percentage of the card's Insured Value, set per pack by Collector Crypt, shown in USD and paid in USDC on Solana to the user's wallet. (source: description, Business rule 1)
- [BUYBACK] Buyback window: the offer is open for 72 hours from the pack opening. After that, the card can no longer be sold back. (source: description, Business rule 2)
- [BUYBACK] One swipe: the sale starts when the user swipes "Accept buyback" on the revealed card (GAC-78), with no confirmation screen. (source: description, Business rule 3)
- [BUYBACK] Amount received: the screen shows the amount actually received, in USDC. The offer on the revealed card is shown in USD. (source: description, Business rule 4)
- [OTHER] Money format: follows the MetaMask Content Design Style Guide. (source: description, Business rule 5)
- [COLLECTION] A sold card leaves the user's Collection. (source: description, Business rule 6; AC 8)
- [BUYBACK] AC: "Swiping "Accept buyback · [amount]" on the revealed card sells the card back with no confirmation screen." (source: description AC 1)
- [BUYBACK] AC: "The user lands directly on the sold screen." (source: description AC 2)
- [BUYBACK] AC: "The sold screen shows the balance pill, the close button, the Card Detail Block with a "SOLD" ribbon on the slab (provided by Design), "You received [amount] USDC" and the "Open again" button." (source: description AC 3)
- [BUYBACK] AC: ""You received [amount] USDC" shows the amount actually received, in USDC, as in "You received 109.25 USDC"." (source: description AC 4)
- [BUYBACK] AC: "The balance pill shows the user's USDC on Solana balance after the sale. Tapping it does nothing." (source: description AC 5)
- [NAV] AC: "Tapping "Open again" returns the user to the screen they started from and opens the Buy Bottom Sheet for the same pack on top of it. Until GAC-77 is delivered, it opens a placeholder." (source: description AC 6)
- [NAV] AC: "Tapping the close button returns the user to the screen they started from." (source: description AC 7)
- [COLLECTION] AC: "The sold card no longer appears in the user's Collection." (source: description AC 8)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 9, Analytics)
- [BUYBACK] After "Accept buyback" is swiped, the button shows a loader and can't be swiped again, so the card can't be sold twice. (source: description, states AC 1)
- [BUYBACK] If the sale is slow to confirm, the loader stays until it confirms, then the user lands on the sold screen. (source: description, states AC 2)
- [BUYBACK] If the sale fails, an error message per Design is shown and the user stays on the revealed card, where they can swipe "Accept buyback" again or keep the card. (source: description, states AC 3)
- [BUYBACK] If the card was already sold, the user goes to the sold screen. (source: description, states AC 4)
- [CARD-DETAIL] The Card Detail Block keeps its own loading and missing-data behaviour from GAC-78. (source: description, states AC 5)
- [BUYBACK] "Selling back is the dominant path in this category, so this flow must stay one swipe." (source: description, Notes)
- [BUYBACK] The design shows "Open another pack". The label stays "Open again", with the same behaviour. (source: description, Notes; comment by Benoit Mulocher on 2026-11-25)
- [BUYBACK] Error states: per Corey Janssen's states review. (source: comment by Benoit Mulocher on 2026-11-25)

Open questions / ambiguities:

- Label conflict with GAC-77 comment of 2026-11-23 ("the sold screen button is "Open another pack""), versus this body updated on 2026-11-25 ("The label stays "Open again"").
- Analytics events are not defined.

Out of scope stated:

- The revealed card screen, the swipe and the Card Detail Block (GAC-78).
- Selling back from the card details page (GAC-92).
- Several packs and the batch summary (GAC-102, GAC-103).
- Turbo Commons sold automatically (GAC-107).
- Animation, sound and haptic on sale (SOLD ribbon, balance ticking up): separate story.

## GAC-81: As a MetaMask User, I want to see the most purchased Collectibles packs in the last 7 days as a wheel on the Popular tab

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-67, GAC-65, GAC-74, GAC-88, GAC-72, GAC-77, GAC-115, GAC-116, GAC-120. No Figma link.
- Attachments not read: 1 video (Screen Recording 2026-11-16 at 15.00.50.mov).
- Note: the body was updated on 2026-11-30 (comment by Benoit Mulocher) after the estimate.

Rules:

- [DISCOVERY] Add the Pack Wheel at the top of the Popular tab: the 10 most purchased Collector Crypt packs over the last 7 days, shown one at a time in the centre with the neighbouring packs peeking out on each side. (source: description, Description)
- [DISCOVERY] Under the focused pack: its name, its category and tier ("Pokémon · Tier 1"), an "Open · [price]" button and a "Powered by Collector Crypt" line with an external link icon. (source: description, Description; Scope)
- [DISCOVERY] This story defines the Pack Wheel. A bigger version on the pack detail page comes with its own story. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: packs, price and availability. Mock data: the ranking (Collectible API). Pack art: v1 assets from the Design team. (source: description, Scope)
- [DISCOVERY] Creative design in scope: pack shimmer and 3D float, wheel background, wheel motion. (source: description, Scope)
- [NAV] Navigation from the pack art, the Open button and the "Powered by Collector Crypt" line. (source: description, Scope)
- [DISCOVERY] Selection and order: the top 10 Collector Crypt packs sold over the past 7 days, most sold first. Same rule as the Home section (GAC-67). In this story it is mocked with a hardcoded list of 10 pack codes; the real ranking comes with GAC-65. (source: description, Business rule 1)
- [DISCOVERY] Wheel: the first pack of the ranking is focused when the tab opens. The wheel loops, so the 10th pack is followed by the 1st. It never rotates on its own and only moves when the user swipes or taps a neighbouring pack. (source: description, Business rule 2)
- [DISCOVERY] Category and tier come from the MetaMask pack mapping, the same mapping as in GAC-74 and GAC-88. (source: description, Business rule 3)
- [DISCOVERY] Price: from Collector Crypt, in USD, shown as "Open · $25". Money format follows the MetaMask Content Design Style Guide. (source: description, Business rule 4)
- [NAV] Powered by Collector Crypt: tapping it opens Collector Crypt's website in the browser. (source: description, Business rule 5; AC 9)
- [DISCOVERY] Unavailable packs: a pack whose machine is closed is not shown. The next pack in the ranking takes its place, so the wheel always shows 10 packs (fewer only if fewer than 10 packs are open). In this story the hardcoded list holds more than 10 pack codes, so a closed pack can be replaced. (source: description, Business rule 6)
- [DISCOVERY] AC: "The Popular tab shows the Pack Wheel at the top, with the packs of the hardcoded list in that order, the first one focused." (source: description AC 1)
- [DISCOVERY] AC: "The focused pack sits in the centre, with the neighbouring packs peeking out on each side." (source: description AC 2)
- [DISCOVERY] AC: "Swiping left or right focuses the next or previous pack. The wheel loops in both directions." (source: description AC 3)
- [DISCOVERY] AC: "Tapping a neighbouring pack brings it to the centre." (source: description AC 4)
- [DISCOVERY] AC: "The pack name, category and tier, and Open price always match the focused pack." (source: description AC 5)
- [DISCOVERY] AC: "A long pack name is cut to one line with an ellipsis." (source: description AC 6)
- [NAV] AC: "Tapping the focused pack's art opens the pack detail page for that pack. Until it is delivered, it opens a placeholder." (source: description AC 7)
- [NAV] AC: "Tapping "Open · [price]" opens the Buy Bottom Sheet for the focused pack on top of the Popular tab. Until it is delivered, it opens a placeholder." (source: description AC 8)
- [NAV] AC: "Tapping "Powered by Collector Crypt" opens Collector Crypt's website in the browser." (source: description AC 9)
- [DISCOVERY] AC: "Uses the pack shimmer and 3D float from GAC-115, the wheel background from GAC-116 and the wheel motion from GAC-120. Until they are delivered, placeholders are used and the story can be closed." (source: description AC 10)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 11, Analytics)
- [DISCOVERY] Loading: while loading, the wheel shows a skeleton and the Open button is disabled. (source: description, states AC 1)
- [DISCOVERY] If the Collector Crypt API fails, or no pack of the list is available, the wheel shows a skeleton and the Open button is disabled. (source: description, states AC 2)
- [DISCOVERY] A pack whose machine is closed is not shown, and the next pack in the ranking takes its place. The wheel shows 10 packs as long as 10 are open. (source: description, states AC 3)
- [DISCOVERY] If a pack's price is missing, that pack is not shown. (source: description, states AC 4)
- [DISCOVERY] If a pack's art fails to load, a neutral placeholder image is shown and the pack stays usable. (source: description, states AC 5)
- [DISCOVERY] When the user comes back to the Popular tab, the wheel reloads, so a pack that reopened appears again. (source: description, states AC 6)
- [SOCIAL] The rotating line (friends' pulls, "Opened by", views) is removed: Social is out of v1, and nothing replaces it. (source: description, Notes; comment by Benoit Mulocher on 2026-11-30)

Open questions / ambiguities:

- Corey Janssen: placement of the partner disclaimer ("All information about these packs is provided by our Partner"), separate from the "Powered by Collector Crypt" line.
- Danna Windsor: if the wheel motion in GAC-120 rotates on its own, align it with the rule above (the wheel only moves on swipe or tap).
- The API failure state here is "skeleton and Open disabled", not the "No packs available" placeholder used by the Home section (GAC-67) for the same failure.
- The body does not mention Approved Machines (see GAC-67 comments and GAC-73).
- "Benoit Mulocher to discuss with design about the View feature" (comment 2026-11-16), later removed with the rotating line.
- Analytics events are not defined.

Out of scope stated:

- Real ranking of the most purchased packs (GAC-65).
- Bigger Pack Wheel on the pack detail page: separate story.
- The tabs and the other sections of the Popular tab (GAC-72).
- The Buy Bottom Sheet itself (GAC-77); the pack detail page (GAC-88).

## GAC-83: As a MetaMask User, I want to see the last cards being pulled live on the Collectibles main page

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-124 (Live Pull Rows, To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-84, GAC-88, GAC-75, GAC-85, GAC-90, GAC-72, GAC-124. No Figma link.
- Attachments not read: 1 image (Screenshot 2026-11-16 at 10.09.03.png).
- Note: the body was updated on 2026-11-26.

Rules:

- [DISCOVERY] Add the "Just opened" row to the Popular tab: a live, horizontally scrollable row of the latest cards pulled across all users, newest on the left. (source: description, Description)
- [DISCOVERY] New pulls appear while the page is open, entering on the back of the slab and flipping face up. (source: description, Description; Scope)
- [DISCOVERY] The row is strictly chronological, never sorted or highlighted by value or rarity. (source: description, Description; Business rule 2; AC 7)
- [CARD-DETAIL] This story defines the Card List Item, the card tile reused by "Greatest hits" (GAC-84), the pack detail page (GAC-88) and the Collection (GAC-75). (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: recent pulls, with each card's details and Insured Value. Mock data: none. (source: description, Scope)
- [DISCOVERY] Section title "Just opened". (source: description, Scope)
- [CARD-DETAIL] Card List Item: slab image in a frame coloured by rarity; first line: card name; second line: "[year] [card set]"; third line: "[Insured Value] · [grader] [grade]", as plain text, for example "$55 · CGC 10". (source: description, Scope; AC 2)
- [DISCOVERY] Pulls shown: every card pulled across all users, from any pack, on any venue, of any rarity, Turbo Commons included. (source: description, Business rule 1)
- [DISCOVERY] Order: most recent first, strictly chronological. The row is never sorted, filtered or highlighted by value or rarity. (source: description, Business rule 2)
- [DISCOVERY] Size: the latest 20 pulls. When a new pull arrives, the oldest drops off on the right. (source: description, Business rule 3)
- [DISCOVERY] Live: the row checks for new pulls every second while the page is open. Each new pull enters on the left showing the back of the slab, then flips face up, pushing the row to the right. (source: description, Business rule 4)
- [CARD-DETAIL] Card List Item rarity colours come from the Design tier ladder (Epic, Rare, Uncommon, Common). This tile is reused as it is by GAC-84, GAC-88 and GAC-75. (source: description, Business rule 5)
- [CARD-DETAIL] Card number: not shown on the tile. It belongs on the card details page. (source: description, Business rule 6)
- [CARD-DETAIL] Money format: follows the MetaMask Content Design Style Guide (one format per list). (source: description, Business rule 7)
- [DISCOVERY] AC: "The Popular tab shows a "Just opened" section with the latest 20 pulls, most recent first, scrollable horizontally." (source: description AC 1)
- [CARD-DETAIL] AC: "Each tile is a Card List Item: slab in a frame coloured by rarity, card name, "[year] [card set]", and "[Insured Value] · [grader] [grade]" as plain text, with no chip." (source: description AC 2)
- [CARD-DETAIL] AC: "A long card name or second line is cut to one line with an ellipsis." (source: description AC 3)
- [DISCOVERY] AC: "While the page is open, new pulls appear on the left showing the back of the slab, flip face up and push the row to the right. The oldest pull drops off on the right." (source: description AC 4)
- [DISCOVERY] AC: "Uses the back-of-slab-then-flip animation from GAC-124. Until it's delivered, a placeholder is used and the story can be closed." (source: description AC 5)
- [DISCOVERY] AC: "If the user is scrolling the row, nothing moves under their finger. New pulls are added when they are back at the start of the row." (source: description AC 6)
- [DISCOVERY] AC: "The row is never sorted, filtered or highlighted by value or rarity." (source: description AC 7)
- [NAV] AC: "Tapping a tile opens the card details page for that card: the version for a card the user doesn't own, or the card in their Collection if the card is theirs. Until these pages are delivered, it opens a placeholder." (source: description AC 8)
- [DISCOVERY] AC: "When the user comes back to the Popular tab, the row reloads with the latest pulls." (source: description AC 9)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 10, Analytics)
- [DISCOVERY] Loading: while loading, the row shows skeleton tiles. (source: description, states AC 1)
- [DISCOVERY] If the Collector Crypt API fails or returns no pull, the row shows skeleton tiles and the rest of the Popular tab stays usable. (source: description, states AC 2)
- [DISCOVERY] If a live update fails, the tiles already shown stay and the row tries again at the next check. (source: description, states AC 3)
- [CARD-DETAIL] If a slab image fails to load, a neutral placeholder image is shown and the tile stays usable. (source: description, states AC 4)
- [CARD-DETAIL] If a card's Insured Value is missing, the third line shows "-" in its place. (source: description, states AC 5)
- [DISCOVERY] The PRD's Animations section requires the row to stay chronological, so it never becomes a jackpot feed. (source: description, Notes)
- [DISCOVERY] Creative dependency: GAC-124 (Live Pull Rows, flip animation), handoff 11 Dec. (source: description, Dependencies)

Open questions / ambiguities:

- Edouard Bougon: does the Collector Crypt API give the card name, year, card set and grade as separate fields, or only one combined title? If only the title, how is it split, or do we fall back to the title.
- Corey Janssen: align the "Just opened" row in the design with this Card List Item format (the design shows "[category] · #[number] · [year]" on the second line).
- Benoit Mulocher to create a reference document (PRD?) with rules for missing data (comment 2026-11-16).
- Polling "every second" has no stated back-off, and no behaviour is stated for when the app is backgrounded.
- Analytics events are not defined.

Out of scope stated:

- The card details page for a card the user doesn't own (GAC-85).
- The card details page for a card the user owns (GAC-90).
- The tabs and navigation (GAC-72).

## GAC-84: As a MetaMask User, I want to see the highest-value collectibles on the Collectibles main page, sorted by value

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-83, GAC-85, GAC-90, GAC-72, GAC-124. No Figma link.
- Attachments not read: 1 image (Screenshot 2026-11-16 at 10.39.55.png).
- Note: the body was updated on 2026-11-30.

Rules:

- [DISCOVERY] Add the "Greatest hits" row to the Popular tab: a horizontally scrollable row of the 20 highest-value cards, highest first. (source: description, Description)
- [DISCOVERY] In this story the row starts from Collector Crypt's whole inventory. The rule based on pulls (latest pulls of all time, or the last 7 days) comes with a separate Advanced story. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: the whole inventory, with each card's details and Insured Value. Mock data: none. (source: description, Scope)
- [DISCOVERY] Section title "Greatest hits". Row of Card List Items as defined in GAC-83. (source: description, Scope; AC 2)
- [DISCOVERY] Target selection rule: the 20 cards with the highest Insured Value among cards pulled, either the latest pulls of all time or the last 7 days (to decide). (source: description, Business rule 1)
- [DISCOVERY] In this story: the 20 cards with the highest Insured Value across Collector Crypt's whole inventory, real data. (source: description, Business rule 1 sub-bullet)
- [DISCOVERY] Order: highest Insured Value first. (source: description, Business rule 2)
- [DISCOVERY] Refresh: the row reloads each time the Popular tab opens, and every minute while it stays open. A card leaves the row when it falls out of the top 20. (source: description, Business rule 3)
- [DISCOVERY] No animation in v1: cards simply reorder on refresh. (source: description, Business rule 4)
- [DISCOVERY] AC: "The Popular tab shows a "Greatest hits" section with the 20 highest-value cards of Collector Crypt's inventory, highest first, scrollable horizontally." (source: description AC 1)
- [DISCOVERY] AC: "Each tile is the Card List Item from GAC-83." (source: description AC 2)
- [DISCOVERY] AC: "The row reloads each time the Popular tab opens, and every minute while it stays open, reordering to match the business rule." (source: description AC 3)
- [DISCOVERY] AC: "If the user is scrolling the row, nothing moves under their finger. The refresh is applied when they are back at the start of the row." (source: description AC 4)
- [NAV] AC: "Tapping a tile opens the card details page for that card: the version for a card the user doesn't own, or the card in their Collection if the card is theirs. Until these pages are delivered, it opens a placeholder." (source: description AC 5)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 6, Analytics)
- [DISCOVERY] Loading: while loading, the row shows skeleton tiles. (source: description, states AC 1)
- [DISCOVERY] If the Collector Crypt API fails, the row shows skeleton tiles and the rest of the Popular tab stays usable. (source: description, states AC 2)
- [DISCOVERY] If a refresh fails, the tiles already shown stay and the row tries again at the next refresh. (source: description, states AC 3)
- [CARD-DETAIL] Missing slab images and Insured Values follow the Card List Item rules in GAC-83. (source: description, states AC 4)
- [DISCOVERY] Collector Crypt's cards exist as NFTs before they are pulled, so a pull can't be spotted by its mint. That is why this story starts from the whole inventory. (source: description, Notes; comment by Benoit Mulocher on 2026-11-16 "NFT already exist before")
- [CARD-DETAIL] The design shows an older tile format ("Pokémon · #4 · 1999", then "$15,000 · Beckett 6.5"). The Card List Item format in GAC-83 applies: card name, "[year] [card set]", then "[Insured Value] · [grader] [grade]". (source: description, Notes)
- [DISCOVERY] The "Greatest hits >" chevron is gone from the design (open point closed). (source: comment by Benoit Mulocher on 2026-11-30)

Open questions / ambiguities:

- Benoit Mulocher, Danna Windsor: should an animation be added to the row later, for example when one of the greatest hits gets pulled?
- Target rule undecided: "latest pulls of all time or the last 7 days (to decide)".
- Analytics events are not defined.

Out of scope stated:

- The pull-based rule (latest pulls of all time, or the last 7 days): separate Advanced story.
- Any animation on the row.
- The Card List Item itself (GAC-83); card details pages (GAC-85, GAC-90); tabs and navigation (GAC-72).

## GAC-85: As a MetaMask User, I want to get details on a card that is not mine

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-91 (To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star" (the older Replit; this ticket still points to it). Referenced tickets: GAC-90, GAC-91, GAC-77, GAC-83, GAC-84, GAC-88. No Figma link.
- Attachments not read: 2 videos (Screen Recording 2026-11-16 at 11.25.26.mov, 11.30.17.mov). The description says "The Replit recordings attached to this story are the reference for layout."
- Note: the body contains inline editing notes in capitals ("POSTPONE TO SOCIAL US", "REMOVE VALUE HISTORY", "NOTE FOR BENOIT TO UPDATE DESIGN TEAM", "REMOVE FROM HERE- TO DEDICATED US"). The body is mid-edit and internally inconsistent; these notes are recorded as stated.

Rules:

- [CARD-DETAIL] The details page for a card the user doesn't own, opened from any card tile showing someone else's card. It is the Card Details Page (GAC-90) in a visitor version: the same card information, with no owner actions, plus who opened the card and a "Buy pack" button to buy the pack it came from. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: card details, Insured Value, grading, vault and token details, the pack the card came from. Mock data: the "opened" line (Social API) and the value history (Collectible API), both flagged for removal by the inline notes. (source: description, Scope)
- [CARD-DETAIL] Header: back arrow only. No Share, Post on Social or "…" card actions. (source: description, Scope; AC 2)
- [SOCIAL] Under the stats row: "[name] opened · [time ago]", with the opener's avatar. Inline note: "(POSTPONE TO SOCIAL US)". (source: description, Scope)
- [CARD-DETAIL] Market value only, no buyback offer. (source: description, Scope)
- [CARD-DETAIL] Token details: the owner is shown as its Solana address. Inline note: "(NOTE FOR BENOIT TO UPDATE DESIGN TEAM)". (source: description, Scope; Business rule 3; AC 5)
- [CARD-DETAIL] Sticky "Buy pack" button instead of "Accept buyback" and "Replay reveal". (source: description, Scope)
- [CARD-DETAIL] Unchanged from GAC-90: slab with "Show back", Card Detail Block (header line such as "One Piece · Exalted pack", card name, chips, stats row), Pricing, Pricing details, Grading, Vault, Token details, Value history, and the "See more" hint. Inline note: "(REMOVE VALUE HISTORY)". (source: description, Scope)
- [CARD-DETAIL] Visitor version: no action that only an owner can take (buyback, replay, transfer, redeem, marketplace, share, post). (source: description, Business rule 1)
- [SOCIAL] "Opened" line: the last person who pulled this card (if and only if it is a MetaMask User) and how long ago, shown as "[name] opened · [time ago]" with their avatar. In this story it is mocked with a static name, avatar and time; real data comes with a separate Social story. (source: description, Business rule 2)
- [NAV] "Buy pack": opens the Buy Bottom Sheet for the pack this card was pulled from. (source: description, Business rule 4)
- [CARD-DETAIL] "See more": same rule as GAC-90. After a few seconds of inactivity, the hint appears under the button and scrolls the page to the next section when tapped. (source: description, Business rule 5)
- [CARD-DETAIL] Value history: same rule as GAC-90; in this story mocked, labelled "Illustrative estimates"; real data comes with a separate story. Inline note: "(REMOVE FROM HERE- TO DEDICATED US)". (source: description, Business rule 6)
- [CARD-DETAIL] Card sold back since it was pulled: the page still opens, and the owner shows as the on-chain record gives it. Special case: if the owner is a Collector Crypt wallet address, it shows as Collector Crypt with the logo. (source: description, Business rule 7)
- [NAV] AC: "The page opens from any Card List Item showing a card the user doesn't own (GAC-83, GAC-84, GAC-88)." (source: description AC 1)
- [CARD-DETAIL] AC: "The header shows the back arrow only." (source: description AC 2)
- [CARD-DETAIL] AC: "The page shows the slab with "Show back", the header line, card name, chips, stats row, the "opened" line, the Market value block, then the Pricing, Pricing details, Grading, Vault, Token details sections, in that order." (source: description AC 3)
- [CARD-DETAIL] AC: "No buyback offer, "Accept buyback", "Replay reveal", Share, Post or "…" is shown." (source: description AC 4)
- [CARD-DETAIL] AC: "The owner in Token details shows as a Solana Address". (source: description AC 5)
- [CARD-DETAIL] AC: "The "Buy pack" button stays at the bottom of the screen." (source: description AC 6)
- [CARD-DETAIL] AC: "After a few seconds of inactivity, "See more" appears under "Buy pack". Tapping it scrolls the page down to the next section. It disappears when the user scrolls." (source: description AC 7)
- [NAV] AC: "Tapping "Buy pack" opens the Buy Bottom Sheet for the pack this card was pulled from, on top of the page. Closing the sheet returns to the page. Until the sheet is delivered, it opens a placeholder." (source: description AC 8)
- [NAV] AC: "The back arrow returns the user to the screen they came from." (source: description AC 9)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 10, Analytics)
- [CARD-DETAIL] Loading: while loading, a skeleton is shown for the slab, the card details and each section, and "Buy pack" is disabled. (source: description, states AC 1)
- [CARD-DETAIL] If the card details fail to load, an error message per Design is shown. The back arrow returns the user to the screen they came from. (source: description, states AC 2)
- [CARD-DETAIL] If a value is missing (stat, grading, vault or token field), it shows "-". (source: description, states AC 3)
- [SOCIAL] If the "opened" data is missing, the line is hidden. (source: description, states AC 4)
- [CARD-DETAIL] If the pack the card came from is unavailable (machine closed, out of balance, sold out) or unknown, "Buy pack" is disabled. (source: description, states AC 5)
- [CARD-DETAIL] If the slab image fails to load, a neutral placeholder image is shown and the page stays usable. (source: description, states AC 6)

Open questions / ambiguities:

- The Card Detail Block is described here with a "header line" and "chips", while GAC-78 (updated 2026-11-25) removed the header line and replaced chips with plain text, and says those changes carry over to GAC-90. This body was not aligned.
- Button label: this body says "Buy pack"; the GAC-77 comment of 2026-11-23 says ""Buy pack" on someone else's card is now "Open pack"".
- The "opened" line and the value history are both in the ACs and flagged for removal or postponement by inline notes.
- "See more" appears "after a few seconds of inactivity": the number of seconds is not specified.
- Benoit Mulocher to check Social profile versus on-chain address visibility issues (comment 2026-11-17).
- Analytics events are not defined.

Out of scope stated:

- The Card Details Page for a card the user owns (GAC-90).
- Spin and zoom on the slab (GAC-91).
- The Buy Bottom Sheet itself (GAC-77).
- Real data for the "opened" line: separate Social story.
- Real data for the value history: separate story.

## GAC-86: As a MetaMask User, I want to see a leaderboard of MetaMask Users related to Collectibles and I want to be able to filter from different categories (Volume spent, Epic pulled, tbd.)

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). The ticket is vague; the only rule is in the summary.

Rules:

- [LEADERBOARD] Vague: show a leaderboard of MetaMask Users related to Collectibles, filterable by category: "Volume spent, Epic pulled, tbd." (source: summary)

Open questions / ambiguities:

- No description, no acceptance criteria. The category list ends with "tbd". The backend ticket GAC-154 ranks by "spend, openings, Epic pulls or Pokédex progress", which is a different list.

## GAC-87: As a MetaMask User, I want to filter packs by price range and sort them in the Packs tab

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-74, GAC-67, GAC-68, GAC-73. No Figma link. Comments: 0.
- Attachments not read: 5 images (Screenshots 2026-11-23 at 12.14.40, 12.14.46, 12.14.50, 12.15.00, 12.15.10).
- Banner at the top: "Partly validated with Legal: the "Epic vs Odds" sort needs Megan Au's review before release (see Open Points)."

Rules:

- [PACK-LIST] The filter and sort bottom sheets of the Packs tab (GAC-74). The filter narrows the grid to a price range. The sort orders the grid by popularity, by price, or by "Epic vs Odds". Both work together with the category chips, and the line under the chips shows what is applied. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: pack prices and Epic odds. Mock data: the pack counter used by Most popular, and the number of cards pulled since the last Epic used by Epic vs Odds (Collectible API). (source: description, Scope)
- [PACK-LIST] "Price range" bottom sheet, opened from the filter button: All prices, Under $100, $100-$500, Over $500, one choice at a time, with a check on the selected one. (source: description, Scope; AC 1)
- [PACK-LIST] "Sort packs" bottom sheet, opened from the sort button: Most popular, Lowest price, Highest price, Epic vs Odds, one choice at a time, with a check on the selected one. (source: description, Scope; AC 2)
- [PACK-LIST] Price ranges: Under $100 is below $100. $100-$500 includes both $100 and $500. Over $500 is above $500. Prices in USD, as in GAC-74. (source: description, Business rule 1)
- [PACK-LIST] Default: All prices and Lowest price, which is the GAC-74 order. (source: description, Business rule 2)
- [PACK-LIST] Tapping an option applies it and closes the sheet. Closing the sheet with the close icon keeps the previous choice. (source: description, Business rule 3; AC 3, AC 4)
- [PACK-LIST] Filter and sort line format: "[price range] · [sort]", for example "All prices · Lowest price" or "$100-$500 · Highest price". (source: description, Business rule 4)
- [PACK-LIST] Active state: the filter button turns white when the price range is not "All prices". The sort button turns white when the sort is not "Lowest price". (source: description, Business rule 5; AC 7)
- [PACK-LIST] Lowest price and Highest price: by pack price. Packs at the same price are ordered by category, in the chip order (same tie-break as GAC-74). (source: description, Business rule 6)
- [PACK-LIST] Most popular: by the pack counter shown on the tile, same rule as GAC-67. In this story the counter is mocked with a static number per pack; real data comes with GAC-68. (source: description, Business rule 7)
- [PACK-LIST] Epic vs Odds: same rule as the "Epic vs Odds" section defined in GAC-73. Packs are ranked by the ratio between the number of cards pulled since the last Epic and the average number of pulls per Epic (1 ÷ Epic odds, rounded up), highest ratio first. In this story the number of cards pulled since the last Epic is mocked with a static number per pack; real data comes with a separate story (Advanced layer). (source: description, Business rule 8)
- [PACK-LIST] Ties in Most popular and Epic vs Odds: by price, lowest first, then by category in the chip order. (source: description, Business rule 9)
- [PACK-LIST] Filter and sort combine with the selected category chip. Changing the chip keeps the filter and sort. (source: description, Business rule 10; AC 8)
- [PACK-LIST] Filter and sort reset to their defaults when the user leaves the Packs tab. (source: description, Business rule 11; AC 9)
- [PACK-LIST] AC: "Tapping the filter button opens the "Price range" sheet with All prices, Under $100, $100-$500 and Over $500, the current choice checked." (source: description AC 1)
- [PACK-LIST] AC: "Tapping the sort button opens the "Sort packs" sheet with Most popular, Lowest price, Highest price and Epic vs Odds, the current choice checked." (source: description AC 2)
- [PACK-LIST] AC: "Tapping an option applies it, closes the sheet and updates the grid." (source: description AC 3)
- [PACK-LIST] AC: "Closing a sheet with the close icon keeps the previous choice." (source: description AC 4)
- [PACK-LIST] AC: "The grid shows only packs in the selected price range, ordered by the selected sort, following the business rule above." (source: description AC 5)
- [PACK-LIST] AC: "The filter and sort line updates to the applied price range and sort." (source: description AC 6)
- [PACK-LIST] AC: "The filter button turns white while a price range other than "All prices" is applied. The sort button turns white while a sort other than "Lowest price" is applied." (source: description AC 7)
- [PACK-LIST] AC: "Filter and sort apply within the selected category chip, and stay when the chip changes." (source: description AC 8)
- [PACK-LIST] AC: "Leaving the Packs tab resets the filter and sort." (source: description AC 9)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 10, Analytics)
- [PACK-LIST] While the grid reloads after a choice, skeleton tiles are shown. (source: description, states AC 1)
- [PACK-LIST] When no pack matches the price range and the chip, a message per Design is shown. The chips, the filter and sort line and both buttons stay visible. (source: description, states AC 2)
- [PACK-LIST] If the Collector Crypt API fails, the placeholder "No packs available right now" from GAC-74 is shown. (source: description, states AC 3)
- [PACK-LIST] A pack whose counter can't load comes last in Most popular. (source: description, states AC 4)
- [PACK-LIST] A pack with no Epic odds, or whose number of cards pulled since the last Epic can't load, comes last in Epic vs Odds. (source: description, states AC 5)
- [PACK-LIST] The design shows "Highest probability" as the last sort option. It is renamed "Epic vs Odds" to match the section on the Collectibles Home page. (source: description, Notes)
- [SOCIAL] The design shows a social cue on the tiles. It is out of v1, see GAC-74. (source: description, Notes)

Open questions / ambiguities:

- Megan Au (Legal): review the "Epic vs Odds" sort before release. "Draws are independent, so ranking packs by how long since their last Epic may suggest an Epic is "due"." Same review as GAC-73.
- Corey Janssen: design the message shown when no pack matches the price range.
- GAC-73 says a pack with no Epic tier or missing Epic odds "is not shown" in the section, while this sort says such a pack "comes last".
- Analytics events are not defined.

Out of scope stated:

- The Packs tab, chips and grid (GAC-74).
- Real data for the pack counter (GAC-68).
- Real data for the number of cards pulled since the last Epic: separate story (Advanced layer).
- Sort by avg. card value or buyback rate: not planned.

## GAC-88: As a MetaMask User, I want to get a detailed page per pack

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star" (the older Replit; this ticket still points to it). Referenced tickets: GAC-83, GAC-81, GAC-74, GAC-77, GAC-107, GAC-85, GAC-90, GAC-69. No Figma link. Comments: 0.
- Attachments not read: 4 images (Screenshots 2026-11-16 at 10.24.30, 10.25.40, 10.25.47, 10.25.53) and 1 video (Screen Recording 2026-11-17 at 10.40.18.mov). The description says "The recording attached to this story is the reference for layout."
- Note: the body was not updated after Social went out of v1 and contains inline editing notes in capitals ("PACK WHEEL (TO UPDATE)", "(BACK IN THE SCOPE)"). It still specifies the rotating social line that GAC-81 removed.

Rules:

- [PACK-DETAIL] A detailed page for each pack: its art, key stats, what others are pulling, the cards just pulled from it, how many cards of each rarity have been pulled since the last Epic, the odds and value range for each rarity, and the cards it can contain. A sticky "Open" button opens the Buy Bottom Sheet. (source: description, Description)
- [PACK-DETAIL] It reuses the Card List Item defined in GAC-83 for "Just opened" and "In this pack". (source: description, Description; AC 8)
- [API] Core layer story. Real data from Collector Crypt: price, buyback rate, avg. card value, odds and value ranges, the pack's cards (Top card, "In this pack") and recent pulls ("Just opened"). Mock data: the counts since the last Epic (Collectible API), the rotating line (Social API). (source: description, Scope)
- [PACK-DETAIL] Back arrow. (source: description, Scope)
- [PACK-DETAIL] Pack art, with inline note "PACK WHEEL (TO UPDATE)": the pack art area is to become the pack wheel. (source: description, Scope; AC 2 names "the pack wheel")
- [PACK-DETAIL] Pack header: category and tier ("Pokémon · Tier 1"), pack name, stats row (Buyback rate, Avg. card value, Top card). (source: description, Scope)
- [SOCIAL] Rotating line under the stats row, the same as on the Pack Wheel (GAC-81): "Opened by [name] and [n] others" and "[name] pulled an [rarity] card". (Stale: GAC-81 removed the rotating line because Social is out of v1.) (source: description, Scope)
- [PACK-DETAIL] "Just opened": horizontal row of Card List Items. (source: description, Scope)
- [PACK-DETAIL] "Cards pulled since last epic": for each rarity below Epic, its colour dot, name and the number of cards pulled since the last Epic. (source: description, Scope; AC 9)
- [PACK-DETAIL] "Odds by rarity": for each rarity, its colour dot, name, odds and value range. (source: description, Scope; AC 10)
- [PACK-DETAIL] "In this pack": two-column grid of Card List Items, with infinite scroll. (source: description, Scope)
- [PACK-DETAIL] Sticky "Open · [price]" button, with a "See more" hint that appears under it after a few seconds of inactivity. (source: description, Scope)
- [PACK-DETAIL] Pack information: price, buyback rate, avg. card value, odds and value ranges are shown exactly as the Collector Crypt API provides them. Avg. card value is Collector Crypt's expected value for the pack. Price is in USD, shown as "Open · $25". (source: description, Business rule 1)
- [PACK-DETAIL] Category and tier: from the MetaMask pack mapping, the same mapping as the categories in GAC-74, updatable without an app release. (source: description, Business rule 2)
- [PACK-DETAIL] Top card: the highest Insured Value / Market Value among the cards the pack can contain. (source: description, Business rule 3)
- [PACK-DETAIL] "In this pack": the cards the pack can contain, highest Insured Value first. More cards load as the user scrolls down. (source: description, Business rule 4)
- [PACK-DETAIL] "Just opened": the latest cards pulled from this pack, most recent first, whatever the venue. Strictly chronological, never sorted or highlighted by value or rarity. (source: description, Business rule 5)
- [PACK-DETAIL] Cards pulled since last epic: for each rarity below Epic, the number of cards pulled from this pack since its last Epic, whatever the venue. The counts reset when an Epic is pulled and update live. In this story they are mocked with static numbers; the source is to be confirmed. (source: description, Business rule 6)
- [SOCIAL] Rotating line: same messages and rules as on the Pack Wheel (GAC-81), for this pack. Here it sits under the stats row and scrolls with the page. In this story: mocked. (Stale, see note.) (source: description, Business rule 7)
- [PACK-DETAIL] Rarity colours: from the Design tier ladder (Epic, Rare, Uncommon, Common), used for the Card List Item frame and the dots in "Cards pulled since last epic" and "Odds by rarity". (source: description, Business rule 8)
- [PACK-DETAIL] Availability: a pack can be bought only while its machine is open and has stock. (source: description, Business rule 9)
- [NAV] AC: "Every entry point opens the page for the selected pack." (source: description AC 1)
- [PACK-DETAIL] AC: "The page shows the pack wheel, the pack header, the rotating line, "Just opened", "Cards pulled since last epic", "Odds by rarity", "In this pack" and the "Open · [price]" button, in that order." (source: description AC 2)
- [SOCIAL] AC: "The rotating line sits under the stats row, scrolls with the page and cycles through its messages." (source: description AC 3)
- [PACK-DETAIL] AC: "The Open button stays at the bottom of the screen." (source: description AC 4)
- [NAV] AC: "Tapping "Open · [price]" opens the Buy Bottom Sheet for this pack on top of the page. Until it is delivered, it opens a placeholder." (source: description AC 5)
- [PACK-DETAIL] AC: "After a few seconds of inactivity, "See more" appears under the Open button. Tapping it scrolls the page down to the next section. It disappears when the user scrolls." (source: description AC 6)
- [PACK-DETAIL] AC: ""Just opened" scrolls horizontally, most recent pull first." (source: description AC 7)
- [PACK-DETAIL] AC: "Each card in "Just opened" and "In this pack" is the Card List Item from GAC-83." (source: description AC 8)
- [PACK-DETAIL] AC: ""Cards pulled since last epic" shows each rarity below Epic with its colour dot, name and count." (source: description AC 9)
- [PACK-DETAIL] AC: ""Odds by rarity" shows each rarity with its colour dot, name, odds and value range." (source: description AC 10)
- [PACK-DETAIL] AC: ""In this pack" shows the cards in two columns. More cards load as the user scrolls, with skeleton tiles at the bottom while they load, until every card is shown." (source: description AC 11)
- [NAV] AC: "Tapping a Card List Item opens the card details page for that card: the version for a card the user doesn't own, or the card in their Collection if the card is theirs. Until these pages are delivered, it opens a placeholder." (source: description AC 12)
- [NAV] AC: "The back arrow returns the user to the screen they came from." (source: description AC 13)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 14, Analytics)
- [PACK-DETAIL] Loading: while loading, each block shows a skeleton and the Open button is disabled until the price loads. (source: description, states AC 1)
- [PACK-DETAIL] If the pack data fails to load, an error message per Design is shown and the Open button is disabled. (source: description, states AC 2)
- [PACK-DETAIL] If the pack is unavailable (machine closed, out of balance, sold out), a message per Design says so and the Open button is disabled. (source: description, states AC 3)
- [PACK-DETAIL] A rarity that is low or empty shows as Collector Crypt reports it. (source: description, states AC 4)
- [PACK-DETAIL] If a stat can't load (buyback rate, avg. card value, top card), it shows "-". (source: description, states AC 5)
- [PACK-DETAIL] If "Just opened" or "In this pack" fails to load, that section shows an error message per Design and the rest of the page stays usable. (source: description, states AC 6)
- [PACK-DETAIL] If loading more cards fails, the cards already shown stay and an error message per Design is shown. (source: description, states AC 7)
- [PACK-DETAIL] If the pack art fails to load, a neutral placeholder image is shown. (source: description, states AC 8)
- [PACK-DETAIL] Missing slab images and Insured Values follow the Card List Item rules in GAC-83. (source: description, states AC 9)

Open questions / ambiguities:

- Edouard Bougon: confirm the Collector Crypt API provides the pack's cards (Top card, "In this pack") and its recent pulls ("Just opened"). If not, mock them and point to an Advanced story.
- Edouard Bougon: can the counts per rarity since the last Epic come from Collector Crypt, or do they need the Collectible API (Advanced)?
- Amanda Mahoney-Fernandes: "Cards pulled since last epic" needs a total (all cards pulled since the last Epic). Add it to the design.
- Amanda Mahoney-Fernandes: placement of the partner disclaimer "All information about these packs is provided by our Partner", requested by Legal.
- Amanda Mahoney-Fernandes: order and timing of the rotating line, and how many seconds of inactivity before "See more" appears.
- Amanda Mahoney-Fernandes: the "Just opened" and "In this pack" tiles in the design show "[category] · #[number] · [year]" on the second line; align them on "[year] [card set]" (GAC-83).
- Amanda Mahoney-Fernandes: views are out of v1; propose an alternative message for the rotating line instead of "[n] viewed · 24H", with a data source we have.
- Benoit Mulocher: check with Legal (Megan Au) whether the page can show a "Provably fair" line linking to Collector Crypt's VRF verifier.
- The "Spinning packs wheel" is listed under Out of scope but flagged "(BACK IN THE SCOPE)", and AC 2 names "the pack wheel". GAC-81 says the bigger wheel on pack detail "comes with its own story".
- "Cards pulled since last epic" here shows counts per rarity, with no Legal review banner, while the same concept in GAC-73 and GAC-87 is flagged for Legal review.
- Analytics events are not defined.

Out of scope stated:

- Spinning packs wheel (neighbouring packs around the pack art): separate story, annotated "(BACK IN THE SCOPE)".
- The Buy Bottom Sheet itself (GAC-77). Turbo (GAC-107).
- Card details pages (GAC-85, GAC-90).
- Real data for the counts since the last Epic: separate story.
- Real data for the pull line (friends, then other MetaMask Social users): separate Social story.
- Real data for the "Opened by" line (GAC-69).

## GAC-89: As a MetaMask User, I want to be able to filter and sort cards in my collection

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-75, GAC-74, GAC-90. No Figma link. Comments: 0.
- Attachments not read: 6 images (Screenshots 2026-11-30 at 11.39.18, 11.39.24, 11.39.30, 11.39.35, 11.39.41, 11.39.51).

Rules:

- [COLLECTION] The filters and sort of the Collection tab (GAC-75). The user can narrow their cards to a category and a price range, and sort them by date, value, rarity, grade or name. The line under the search bar shows the price range and sort applied. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: cards, categories, Insured Values, rarity, grades. (source: description, Scope)
- [COLLECTION] Category filter: "All", then the categories the user holds cards in (placement per Design). (source: description, Scope)
- [COLLECTION] "Price range" bottom sheet, opened from the filter button: All prices, Under $100, $100-$500, Over $500, one choice at a time, with a check on the selected one. (source: description, Scope; AC 3)
- [COLLECTION] "Sort cards" bottom sheet, opened from the sort button: Newest, Oldest, Highest value, Lowest value, Rarity, Grade, A-Z, one choice at a time, with a check on the selected one. (source: description, Scope; AC 4)
- [COLLECTION] Category: each card belongs to one category (for example Pokémon, One Piece, Sports). Only categories the user holds at least one card in are offered, after "All". Order: the same category order as on the Packs tab (GAC-74). (source: description, Business rule 1)
- [COLLECTION] Price ranges: based on the card's Insured Value. Under $100 is below $100. $100-$500 includes both $100 and $500. Over $500 is above $500. In the user's Portfolio currency, as the values on the tiles. (source: description, Business rule 2)
- [COLLECTION] Default: All categories, All prices and Newest, which is the GAC-75 order. (source: description, Business rule 3)
- [COLLECTION] Tapping an option applies it and closes the sheet. Closing the sheet with the close icon keeps the previous choice. (source: description, Business rule 4)
- [COLLECTION] Filter and sort line format: "[price range] · [sort]", for example "All prices · Newest" or "Under $100 · Highest value". (source: description, Business rule 5)
- [COLLECTION] Active state: the filter button turns white when the price range is not "All prices". The sort button turns white when the sort is not "Newest". (source: description, Business rule 6; AC 9)
- [COLLECTION] Sort Newest and Oldest: by the date the card was received or opened. (source: description, Business rule 7)
- [COLLECTION] Sort Highest value and Lowest value: by Insured Value. (source: description, Business rule 7)
- [COLLECTION] Sort Rarity: rarest first (Epic, Rare, Uncommon, Common). (source: description, Business rule 7)
- [COLLECTION] Sort Grade: highest grade first. (source: description, Business rule 7)
- [COLLECTION] Sort A-Z: by card name. (source: description, Business rule 7)
- [COLLECTION] Ties in any sort: newest first. (source: description, Business rule 7)
- [COLLECTION] Category, filter, sort and search combine. Changing one keeps the others. (source: description, Business rule 8; AC 10)
- [COLLECTION] Category, filter and sort reset to their defaults when the user leaves the Collection tab. (source: description, Business rule 9; AC 11)
- [COLLECTION] AC: "The category filter shows "All" first, then only the categories the user holds cards in, in the Packs tab order. "All" is selected by default." (source: description AC 1)
- [COLLECTION] AC: "Selecting a category shows only that category's cards. Selecting "All" shows every card again." (source: description AC 2)
- [COLLECTION] AC: "Tapping the filter button opens the "Price range" sheet with All prices, Under $100, $100-$500 and Over $500, the current choice checked." (source: description AC 3)
- [COLLECTION] AC: "Tapping the sort button opens the "Sort cards" sheet with Newest, Oldest, Highest value, Lowest value, Rarity, Grade and A-Z, the current choice checked." (source: description AC 4)
- [COLLECTION] AC: "Tapping an option applies it, closes the sheet and updates the grid." (source: description AC 5)
- [COLLECTION] AC: "Closing a sheet with the close icon keeps the previous choice." (source: description AC 6)
- [COLLECTION] AC: "The grid shows only cards in the selected category and price range, ordered by the selected sort, following the business rule above." (source: description AC 7)
- [COLLECTION] AC: "The filter and sort line updates to the applied price range and sort." (source: description AC 8)
- [COLLECTION] AC: "The filter button turns white while a price range other than "All prices" is applied. The sort button turns white while a sort other than "Newest" is applied." (source: description AC 9)
- [COLLECTION] AC: "Category, filter, sort and search combine, and stay when one of them changes." (source: description AC 10)
- [COLLECTION] AC: "Leaving the Collection tab resets the category, filter and sort." (source: description AC 11)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 12, Analytics)
- [COLLECTION] While the grid reloads after a choice, skeleton tiles are shown. (source: description, states AC 1)
- [COLLECTION] When no card matches the category, the price range and the search, a message per Design is shown. The search bar, the category filter, the filter and sort line and both buttons stay visible. (source: description, states AC 2)
- [COLLECTION] If the Collector Crypt API fails, the error state of GAC-75 is shown. (source: description, states AC 3)
- [COLLECTION] A card with no Insured Value comes last in Highest value and Lowest value, and is only shown under "All prices". (source: description, states AC 4)
- [COLLECTION] A card with no grade comes last in Grade. (source: description, states AC 5)
- [COLLECTION] The design shows the search bar staying pinned under the tabs when the list scrolls, and some pills reading "Buyback" without the hours left; both belong to GAC-75. GAC-75's rule ("Buyback · [n]h left") applies. (source: description, Notes)
- [COLLECTION] The design shows the P&L and the chart, which stay hidden in Core (see GAC-75). (source: description, Notes)

Open questions / ambiguities:

- Corey Janssen: the category filter is missing from the design. Add it back and define its placement (chips like the Packs tab, or inside the filter sheet).
- Corey Janssen: design the message shown when no card matches.
- Edouard Bougon: does Collector Crypt give each card's category, or is it derived (for example from the pack it was pulled from)?
- Price range thresholds ($100, $500) are stated in dollars but applied "in the user's Portfolio currency"; no conversion rule for the thresholds or labels is given.
- "Grade: highest grade first" does not say how grades from different graders (PSA, CGC, Beckett) compare.
- Search is not reset on leaving the tab per the wording (only category, filter and sort are listed).
- Analytics events are not defined.

Out of scope stated:

- The Collection tab, its value, search and grid (GAC-75).
- The card details page (GAC-90).

## GAC-90: As a MetaMask User, I want to get all details linked to my cards in a Card Details page

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-91 (To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-91, GAC-78, GAC-92, GAC-75, GAC-93, GAC-94, GAC-95, GAC-96, GAC-85, GAC-83, GAC-84, GAC-88. No Figma link.
- Attachments not read: 2 images (Screenshots 2026-11-30 at 12.02.41, 12.02.47) and 2 videos (Screen Recordings 2026-11-16 at 11.13.06, 11.16.13).
- Note: the body was updated twice on 2026-11-30.

Rules:

- [CARD-DETAIL] The details page for a card the user owns: the slab, its key details, its buyback offer while the window is open, then card details, grading, vault and token information. (source: description, Description)
- [CARD-DETAIL] From this page the user can accept the buyback, replay the reveal or transfer the card through the primary button, share the card, and open the card actions (transfer, redeem, marketplace, replay reveal). Each action comes with its own story. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: card details, Insured Value, buyback offer and window, grading, vault and token details. Mock data: none. (source: description, Scope)
- [CARD-DETAIL] Header: back arrow, Share icon, "…" menu (Card actions). (source: description, Scope)
- [CARD-DETAIL] Slab image (spin and zoom in GAC-91). (source: description, Scope)
- [CARD-DETAIL] Card Detail Block, as defined in GAC-78: card name, "[year] [card set]", "[grader] [grade] · [rarity]", stats row (Year, Market value, Grade), background glow in the rarity colour. (source: description, Scope)
- [BUYBACK] Buyback area, while the buyback window is open: "Buyback offer", its amount with the time left ("[n]h left"), and the line "Set when you opened this pack. Replaying the reveal doesn't change it." (source: description, Scope)
- [CARD-DETAIL] Section "Card details": Market value, Year. (source: description, Scope)
- [CARD-DETAIL] Section "Grading": grading company, grading ID, grade, grade population, total population, parallel, authentication. (source: description, Scope)
- [CARD-DETAIL] Section "Vault": vault, vault ID, location. (source: description, Scope)
- [CARD-DETAIL] Section "Token details": token ID, owner, blockchain, token standard. (source: description, Scope)
- [CARD-DETAIL] Sticky primary button, by state, as defined in GAC-92: "Accept buyback · [amount]" (window open), "Replay reveal" (window closed, card pulled by the user) or "Transfer" (window closed, card not pulled by the user). A "See more" hint appears under it after a few seconds of inactivity. (source: description, Scope; comment by Benoit Mulocher on 2026-11-30 06:02)
- [CARD-DETAIL] "Card actions" bottom sheet: Transfer, Redeem, Marketplace, Replay reveal, filtered by the rules in GAC-92. (source: description, Scope)
- [CARD-DETAIL] Market value: the card's Insured Value from Collector Crypt. Currency to confirm, same open question as on the revealed card (GAC-78). (source: description, Business rule 1)
- [BUYBACK] Buyback offer: a percentage of the card's Insured Value, set per pack by Collector Crypt. It is set when the pack was opened, and replaying the reveal doesn't change it. (source: description, Business rule 2)
- [BUYBACK] Buyback window: 72 hours from the pack opening. While it is open, the buyback area is shown with the time left, same rule as the "Buyback · [n]h left" pill on the Collection tile (GAC-75): hours left, then minutes under one hour. The primary button and the top right menu follow the rules in GAC-92. (source: description, Business rule 3)
- [CARD-DETAIL] Grading, vault and token details: shown as Collector Crypt and the card's on-chain record provide them. (source: description, Business rule 4)
- [CARD-DETAIL] Long values (token ID, owner, vault location): cut to one line with an ellipsis. (source: description, Business rule 5; AC 9)
- [CARD-DETAIL] "See more": after a few seconds of inactivity, a "See more" hint appears under the primary button. Tapping it scrolls the page down to the next section. It disappears when the user scrolls. (source: description, Business rule 6; AC 10)
- [OTHER] Money format: follows the MetaMask Content Design Style Guide. (source: description, Business rule 7)
- [NAV] AC: "The page opens from a card in the Collection (GAC-75) and from any Card List Item showing a card the user owns (GAC-83, GAC-84, GAC-88)." (source: description AC 1)
- [CARD-DETAIL] AC: "The page shows the slab, the Card Detail Block, the buyback area while the window is open, and the Card details, Grading, Vault and Token details sections, in that order." (source: description AC 2)
- [BUYBACK] AC: "The buyback area shows the offer amount with the time left, as "[n]h left", then "[n]m left" under one hour." (source: description AC 3)
- [CARD-DETAIL] AC: "One primary button stays at the bottom of the screen. Its label, and what the top right menu shows, follow the rules in GAC-92." (source: description AC 4)
- [BUYBACK] AC: "Once the buyback window has closed, the buyback area is hidden." (source: description AC 5)
- [NAV] AC: "Tapping "Replay reveal" or "Transfer" opens its own screen. Until they are delivered, each opens a placeholder." (source: description AC 6)
- [CARD-DETAIL] AC: "Tapping "…" opens the "Card actions" bottom sheet with Transfer ("Send this card to a Solana address"), Redeem ("Get the physical slab shipped to you"), Marketplace ("Browse cards on Collector Crypt") and Replay reveal, filtered by the rules in GAC-92. Each opens its own screen. Until they are delivered, each opens a placeholder." (source: description AC 7)
- [NAV] AC: "Tapping the Share icon opens the share sheet. Until it is delivered, it opens a placeholder." (source: description AC 8)
- [NAV] AC: "The back arrow returns the user to the screen they came from." (source: description AC 11)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 12, Analytics)
- [CARD-DETAIL] Loading: while loading, a skeleton is shown for the slab, the Card Detail Block and each section. (source: description, states AC 1)
- [CARD-DETAIL] If the card details fail to load, an error message per Design says the card is safe in the Collection. The back arrow returns the user to the screen they came from. (source: description, states AC 2)
- [CARD-DETAIL] If a value is missing (stat, grading, vault or token field), it shows "-". (source: description, states AC 3)
- [BUYBACK] If the buyback offer is unavailable, the buyback area is hidden and the primary button follows the closed-window rules in GAC-92. (source: description, states AC 4)
- [CARD-DETAIL] If the slab image fails to load, a neutral placeholder image is shown and the page stays usable. (source: description, states AC 5)
- [BUYBACK] If the window closes while the page is open, the buyback area disappears and the primary button switches to its closed-window state. (source: description, states AC 6)
- [CARD-DETAIL] Pricing, Pricing details and the value history chart are removed from this page. The value history comes with a separate story. (source: description, Notes; comment by Benoit Mulocher on 2026-11-30 09:25)
- [SOCIAL] Post on Social is out of v1; the Post on Social icon is removed. (source: description, Notes; comment by Benoit Mulocher on 2026-11-30 09:25)
- [CARD-DETAIL] Top right menu rule: no "Replay reveal" in the menu when it is the primary button, and neither "Replay reveal" nor "Transfer" when "Transfer" is the primary button. (source: comment by Benoit Mulocher on 2026-11-30 06:02)
- [BUYBACK] "Accept buyback" on this page is a swipe with no confirmation screen (see GAC-92), not a tap opening a confirmation. (source: comment by Benoit Mulocher on 2026-11-30 06:02)
- [CARD-DETAIL] Stats row order: Year, Market value, Grade. (source: comment by Benoit Mulocher on 2026-11-30 09:25)

Open questions / ambiguities:

- Benoit Mulocher: check with Collector Crypt that the buyback offer is set when the pack is opened and does not move with the daily Insured Value updates.
- Corey Janssen: add the time left to the buyback area in the design.
- Corey Janssen: the design shows "See more" from the start and wraps long values onto several lines; this story keeps "See more" after a few seconds of inactivity, and an ellipsis on long values.
- Corey Janssen: how many seconds of inactivity before "See more" appears.
- Market value currency (USD or Portfolio currency) is unresolved (same as GAC-78).
- Proposal to merge GAC-91 and GAC-92 into this ticket (comment 2026-11-12) and idea to swipe left or right to switch card (comment 2026-11-17): neither is decided.
- Analytics events are not defined.

Out of scope stated:

- Spin and zoom on the slab (GAC-91). The buyback sale and the primary button rules (GAC-92). Replay of the reveal (GAC-93). Transfer to another Solana wallet (GAC-94). Redemption "coming soon" (GAC-95). Marketplace "coming soon" (GAC-96).
- Share sheet: separate story. Card value history chart: separate story.
- Card details page for a card the user doesn't own (GAC-85).

## GAC-91: As a MetaMask User I want to be able to spin the card and zoom in in the card details page

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-78 (To Do), GAC-118 (Card Zoom in, To Do), GAC-85 (To Do), GAC-117 (Card Rotation, Done), GAC-90 (To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). No Figma link. Comments: 0.
- Attachments not read: 1 video (Screen Recording 2026-11-30 at 11.47.23.mov).

Rules:

- [CARD-DETAIL] On every screen that shows a single slab, the user can turn it over to see the back and pinch to zoom in on the card. It applies to the revealed card after opening a pack (GAC-78), the card details page for a card they own (GAC-90), and the card details page for a card they don't own (GAC-85). (source: description, Description; Scope)
- [API] Core layer story. Real data from Collector Crypt: front and back images of the slab. (source: description, Scope)
- [CARD-DETAIL] Spin: a horizontal swipe on the slab turns it around its vertical axis. The slab follows the finger and, on release, snaps to the nearest side (front or back). A second swipe turns it back. (source: description, Business rule 1)
- [CARD-DETAIL] Back of the slab: the back image provided by Collector Crypt (grader's label with its certificate code, and the back of the card). (source: description, Business rule 2)
- [CARD-DETAIL] Zoom: pinching out on the slab zooms in, up to a maximum set by Design. While zoomed, dragging with one finger moves around the card. When the user lifts their fingers, the slab returns to its normal size. (source: description, Business rule 3)
- [CARD-DETAIL] Spin and zoom only affect the slab. The rest of the screen (details, stats, buttons) doesn't move. (source: description, Business rule 4)
- [REVEAL] On the revealed card, spinning or zooming never triggers the buyback or the keep action: those stay on their own buttons. (source: description, Business rule 5)
- [CARD-DETAIL] AC: "On the revealed card, the card details page for a card the user owns and the card details page for a card they don't own, a horizontal swipe on the slab turns it over to the back." (source: description AC 1)
- [CARD-DETAIL] AC: "A second horizontal swipe turns it back to the front." (source: description AC 2)
- [CARD-DETAIL] AC: "During the swipe, the slab follows the finger. On release, it snaps to the nearest side." (source: description AC 3)
- [CARD-DETAIL] AC: "Pinching out on the slab zooms in, up to the maximum set by Design." (source: description AC 4)
- [CARD-DETAIL] AC: "While zoomed, dragging with one finger moves around the card." (source: description AC 5)
- [CARD-DETAIL] AC: "Lifting the fingers returns the slab to its normal size." (source: description AC 6)
- [CARD-DETAIL] AC: "Spinning or zooming doesn't move the rest of the screen and never triggers the buyback or keep action." (source: description AC 7)
- [CARD-DETAIL] AC: "Uses the card rotation from GAC-117 and the card zoom-in from GAC-118. Until they're delivered, placeholders are used and the story can be closed." (source: description AC 8)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 9, Analytics)
- [CARD-DETAIL] If the back image is missing or fails to load, the slab can't be turned over and the swipe does nothing. Zoom still works. (source: description, states AC 1)
- [CARD-DETAIL] If the front image fails to load, the screen's own missing-image state applies (see GAC-78 and GAC-90) and spin and zoom are disabled. (source: description, states AC 2)
- [CARD-DETAIL] While the higher-resolution image loads during a zoom, the current image stays shown, then sharpens. (source: description, states AC 3)
- [CARD-DETAIL] The design shows a press-and-hold zoom. The story uses pinch to zoom instead. (source: description, Notes)
- [CARD-DETAIL] Card List Item tiles in rows and grids have no spin or zoom. (source: description, Out of scope)

Open questions / ambiguities:

- Edouard Bougon: does Collector Crypt provide a back image for each slab, and in high enough resolution for zoom? If no back images exist, the spin is disabled for all cards.
- Danna Windsor: maximum zoom level and the snap timing of the spin.
- Potential gesture conflict not addressed: on the revealed card the "Accept buyback" control is a horizontal swipe (GAC-78) and the slab spin is also a horizontal swipe; the ticket only says each stays on its own element.
- GAC-85 and the older GAC-90 text mention a "Show back" control on the slab; this story defines a swipe instead and does not mention "Show back".
- Analytics events are not defined.

Out of scope stated:

- The screens themselves and their content (GAC-78, GAC-90, GAC-85).
- Card List Item tiles in rows and grids (no spin or zoom there).

## GAC-92: As a MetaMask User, I want to be able to sell my card through the Buyback mechanism (within the 72h window) from my Card Details Page

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-79, GAC-78, GAC-77, GAC-74, GAC-90, GAC-91, GAC-122, GAC-75. No Figma link. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [BUYBACK] From the card details page of a card they own, the user sells the card back to Collector Crypt with the "Accept buyback" swipe, as long as the 72-hour buyback window is open. (source: description, Description)
- [BUYBACK] The page then shows the sold state (SOLD ribbon, USDC received, updated balance) and offers to open the same pack again or to discover packs. (source: description, Description)
- [CARD-DETAIL] Outside the buyback window, the primary button becomes "Replay reveal" or "Transfer", depending on how the user got the card. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: buyback offer and window, sale amount, the card's pack and how the card was obtained. Balance from the wallet. (source: description, Scope)
- [BUYBACK] Sold state on the same page, as on the sold screen (GAC-79): SOLD ribbon on the slab, USDC balance pill, "You received [amount] USDC", then "Open again" or "Discover packs". (source: description, Scope)
- [BUYBACK] Buyback window: open for 72 hours from the pack opening. The offer is a percentage of the card's Insured Value, set per pack by Collector Crypt, shown in USD and paid in USDC on Solana. (source: description, Business rule 1)
- [BUYBACK] Accept buyback: the user swipes the button to the right to confirm, as on the revealed card (GAC-78). A tap alone does nothing. No confirmation screen. (source: description, Business rule 2)
- [BUYBACK] Sold state: same rules as the sold screen in GAC-79 (amount actually received in USDC, updated USDC on Solana balance, SOLD ribbon). It plays on the card details page instead of after the reveal. (source: description, Business rule 3)
- [NAV] After the sale, if the card's pack is known and open: "Open again" opens the Buy Bottom Sheet for that pack (GAC-77). (source: description, Business rule 4)
- [NAV] After the sale, otherwise (pack unknown, for example a card bought elsewhere or received, or pack closed): the button reads "Discover packs" and opens the Packs tab (GAC-74). (source: description, Business rule 4)
- [NAV] After the sale, the back arrow returns to the Collection. The sold card is no longer in the grid or in the collection value. (source: description, Business rule 4)
- [CARD-DETAIL] Primary button, buyback window open: "Accept buyback · [amount]". (source: description, Business rule 5)
- [CARD-DETAIL] Primary button, window closed, card pulled by the user from a pack: "Replay reveal". "Replay reveal" is removed from the top right menu. (source: description, Business rule 5)
- [CARD-DETAIL] Primary button, window closed, card not pulled by the user (for example received by transfer): "Transfer". Neither "Transfer" nor "Replay reveal" shows in the top right menu. (source: description, Business rule 5)
- [OTHER] Money format: follows the MetaMask Content Design Style Guide. (source: description, Business rule 6)
- [BUYBACK] AC: "While the buyback window is open, the card details page shows "Accept buyback · [amount]" with the live offer, in USD." (source: description AC 1)
- [BUYBACK] AC: "Swiping it to the right sells the card back, with no confirmation screen. A tap alone does nothing." (source: description AC 2)
- [BUYBACK] AC: "After the sale, the page shows the SOLD ribbon on the slab, the USDC balance pill with the updated balance, and "You received [amount] USDC" with the amount actually received." (source: description AC 3)
- [NAV] AC: "If the card's pack is known and open, the button reads "Open again" and opens the Buy Bottom Sheet for that pack. Until it is delivered, a placeholder opens." (source: description AC 4)
- [NAV] AC: "Otherwise, the button reads "Discover packs" and opens the Packs tab." (source: description AC 5)
- [COLLECTION] AC: "After the sale, the back arrow returns to the Collection, where the sold card no longer appears and the collection value no longer counts it." (source: description AC 6)
- [CARD-DETAIL] AC: "Window closed, card pulled by the user: the primary button reads "Replay reveal" and the top right menu doesn't show "Replay reveal"." (source: description AC 7)
- [CARD-DETAIL] AC: "Window closed, card not pulled by the user: the primary button reads "Transfer" and the top right menu shows neither "Transfer" nor "Replay reveal"." (source: description AC 8)
- [BUYBACK] AC: "Uses the USDC to balance and SOLD banner animation from GAC-122. Until it's delivered, a placeholder is used and the story can be closed." (source: description AC 9)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 10, Analytics)
- [BUYBACK] After the swipe, the button shows a loader and can't be swiped again, so the card can't be sold twice. (source: description, states AC 1)
- [BUYBACK] If the sale is slow to confirm, the loader stays until it confirms, then the sold state shows. (source: description, states AC 2)
- [BUYBACK] If the sale fails, an error message per Design is shown and the user stays on the card details page with the button available again. (source: description, states AC 3)
- [BUYBACK] If the window closes while the page is open, the button switches to the closed-window state. (source: description, states AC 4)
- [BUYBACK] If the card was already sold, the sold state shows. (source: description, states AC 5)
- [BUYBACK] Creative dependency: GAC-122 (USDC to balance and SOLD banner), handoff 11 Dec. (source: description, Dependencies)

Open questions / ambiguities:

- Edouard Bougon: can we know a card's pack (to offer "Open again") and whether it is open? If not, "Discover packs" is always shown.
- Edouard Bougon: can we tell whether the card was pulled by the user from a pack or received (for example by transfer)?
- Edouard Bougon: if a user receives a card whose buyback window is still open, can they sell it back?
- Corey Janssen: the SOLD ribbon is missing from the sold state on the card details page in the design.
- With "Transfer" as primary button, the Card actions menu shows neither Transfer nor Replay reveal, so only Redeem and Marketplace remain; this is implied, not stated.
- Analytics events are not defined.

Out of scope stated:

- The card details page, its sections and "See more" (GAC-90).
- Selling back from the revealed card after opening (GAC-78, GAC-79).
- What "Replay reveal" and "Transfer" do: separate stories.
- Spin and zoom on the slab (GAC-91).

## GAC-93: As a MetaMask User, I want to be able to replay the Reveal flow for my cards

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). The ticket is vague; the only rule is in the summary. Related rules live in GAC-90 and GAC-92 ("Replay reveal" button; "Replaying the reveal doesn't change" the buyback offer).

Rules:

- [REVEAL] Vague: the user can replay the Reveal flow for their cards. No AC is given. (source: summary)

## GAC-94: As a MetaMak User, I want to be able to transfer my card to another Solana Wallet

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: blocks GAC-96 (To Do); blocks GAC-95 (To Do). Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [TRANSFER] Vague: the user can transfer their card to another Solana wallet. No AC is given. (source: summary)
- [CARD-DETAIL] This story "Needs to include the implementation of the Bottom Sheet when the user clicks on the three dots at the top right corner of the card details page" (the "Card actions" bottom sheet of GAC-90). (source: description)

Open questions / ambiguities:

- No acceptance criteria: destination address validation, fees, confirmation and error states are not specified.

## GAC-95: As a MetaMask User, I want to be able to Redeem my card to my physical address

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: is blocked by GAC-94 (To Do). Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). GAC-90 describes this as Redemption ("coming soon") and gives the action copy "Get the physical slab shipped to you".

Rules:

- [REDEEM] Vague: the user can redeem their card to their physical address. No AC is given. (source: summary)

Open questions / ambiguities:

- The summary describes a real redemption; GAC-90 refers to GAC-95 as "Redemption ("coming soon")". The scope (real flow or coming-soon screen) is not specified here.

## GAC-96: As a MetaMask User, I want to be able to list my card on a Secondary Marketplace

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: is blocked by GAC-94 (To Do). Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). GAC-72 and GAC-90 refer to GAC-96 as the Market / Marketplace "Coming Soon" screen, with the action copy "Browse cards on Collector Crypt".

Rules:

- [MARKETPLACE] Vague: the user can list their card on a Secondary Marketplace. No AC is given. (source: summary)

Open questions / ambiguities:

- The summary describes listing a card; GAC-72 and GAC-90 treat GAC-96 as a "Coming Soon" screen. The scope is not specified here.

## GAC-97: As a MetaMask User, I want to choose the pack I'll open after buying

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-129 (Pack Selection, To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-100, GAC-77, GAC-98, GAC-99, GAC-81, GAC-129, GAC-139. No Figma link. Comments: 0.
- Attachments not read: 2 videos (Screen Recordings 2026-11-17 at 15.24.06, 15.25.47).

Rules:

- [PACK-SELECT] After a purchase, the user chooses which pack to open on a pack selection wheel titled "Tap a pack or take a spin". (source: description, Description; Scope)
- [PACK-SELECT] The chosen pack moves to the centre (and grows) and the slash screen follows. (source: description, Description; Scope)
- [PACK-SELECT] The wheel shows once per purchase, before the first pack is opened. When the user bought several packs, the next packs go straight to the slash. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: the confirmed purchase. Pack art: v1 assets from the Design team. (source: description, Scope)
- [PACK-SELECT] The wheel is shown after the purchase is confirmed in the Buy Bottom Sheet. (source: description, Scope)
- [PACK-SELECT] Horizontal wheel of the purchased pack's art, the same art repeated, that the user can spin with a swipe. (source: description, Scope)
- [PACK-SELECT] "Skip" (top right), see GAC-100. (source: description, Scope)
- [PACK-SELECT] When it shows: once per purchase, after the purchase is confirmed and before the first pack is opened, whatever the number of packs bought (1 to the purchase limit). For the next packs of the same purchase, the wheel is skipped and each pack goes straight to the slash screen. (source: description, Business rule 1)
- [PACK-SELECT] "Skip reveals" on in the Buy Bottom Sheet: the wheel is not shown. (source: description, Business rule 2; AC 6)
- [PACK-SELECT] The choice doesn't change the outcome: the card in each pack is fixed when the user signs the purchase (Collector Crypt's VRF). Picking one pack over another changes nothing, and no copy or animation suggests that a pack is luckier than another. (source: description, Business rule 3)
- [PACK-SELECT] The wheel shows the purchased pack's art repeated. The number of packs on the wheel is decorative and doesn't reflect the number bought. (source: description, Business rule 4)
- [PACK-SELECT] Spin: a swipe spins the wheel, which slows down and stops with a pack in the centre. Tapping the pack in the centre chooses it. Tapping a pack on the side brings it to the centre without choosing it. (source: description, Business rule 5)
- [PACK-SELECT] AC: "After the purchase is confirmed, the pack selection wheel opens with the title "Tap a pack or take a spin" and the purchased pack's art." (source: description AC 1)
- [PACK-SELECT] AC: "Swiping spins the wheel. It slows down and stops with a pack in the centre." (source: description AC 2)
- [PACK-SELECT] AC: "Tapping the pack in the centre chooses it: it grows, then the slash screen opens. Until the slash screen is delivered, a placeholder opens." (source: description AC 3)
- [PACK-SELECT] AC: "Tapping a pack on the side brings it to the centre without choosing it. A second tap, once it's in the centre, chooses it." (source: description AC 4)
- [PACK-SELECT] AC: "For a purchase of several packs, the wheel shows before the first pack only. The next packs open straight on the slash screen." (source: description AC 5)
- [PACK-SELECT] AC: "With "Skip reveals" on, the wheel is not shown." (source: description AC 6)
- [PACK-SELECT] AC: "No copy or animation suggests that one pack is better than another." (source: description AC 7)
- [PACK-SELECT] AC: ""Skip" shows top right. No close icon." (source: description AC 8)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 9, Analytics)
- [PACK-SELECT] AC: "Uses the pack selection animation from GAC-129. Until it's delivered, a placeholder is used and the story can be closed." (source: description AC 10)
- [PACK-SELECT] If the pack art fails to load, the wheel shows a neutral placeholder pack and stays usable. (source: description, states AC 1)
- [PACK-SELECT] If the purchase fails, the wheel is not shown. The Buy Bottom Sheet handles the error (GAC-77). (source: description, states AC 2)
- [PACK-SELECT] Creative dependency: GAC-129 (Pack Selection), handoff 18 Dec. The Replit must show the side-pack tap behaviour (brought to the centre, chosen on a second tap). (source: description, Dependencies)

Open questions / ambiguities:

- Edouard Bougon: if the user leaves the app before opening every pack, are the remaining packs opened automatically and their cards added to the Collection? Opening is a second transaction on Collector Crypt's side. See GAC-139 (not in a sprint, not read).
- Danna Windsor: sound and haptic on the spin and on the choice.
- Scope says "Skip" is top right; the Out of scope list says ""Skip" (top left, from the slash screen): GAC-100". GAC-98 and GAC-100 say top right.
- Analytics events are not defined.

Out of scope stated:

- The Buy Bottom Sheet and the purchase (GAC-77). The slash screen (GAC-98). The step-by-step reveal (GAC-99). "Skip" (GAC-100). The Pack Wheel on the Collectibles home (GAC-81).

## GAC-98: As a MetaMask User, I want to be able to Slash the packs I selected

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-128 (Pack Opening, To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-99, GAC-97, GAC-100, GAC-78, GAC-128. No Figma link. Comments: 0.
- Attachments not read: 4 videos (Screen Recordings 2026-11-19 at 11.18.52, 11.19.33, 11.19.56, 11.20.26).

Rules:

- [OPEN] The slash screen: the user opens the pack they chose by slashing it with a finger. The pack splits along the line of the gesture, then the step-by-step reveal starts. Each pack of a purchase gets its own slash, unless the user skips. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: the card pulled from the pack (its rarity sets the colour after the cut). Pack art: v1 assets from the Design team. (source: description, Scope)
- [OPEN] Slash screen with the title "Slash the screen to open your pack" and the pack art in the centre. "Skip" (top right). (source: description, Scope; AC 1)
- [OPEN] Slash gesture: a swipe across the pack, in any direction. (source: description, Scope)
- [OPEN] Cut animation: the pack splits along the line of the swipe, with a neutral white light from the cut (average movement). (source: description, Scope)
- [OPEN] Hint animation showing the swipe after a few seconds of inactivity. (source: description, Scope)
- [OPEN] The slash decides nothing: the card in each pack is fixed when the user signs the purchase (Collector Crypt's VRF). Slashing faster, slower or in another direction changes nothing. (source: description, Business rule 1)
- [OPEN] Gesture: a swipe across the pack in any direction opens it, and the cut follows the AVERAGE line of the finger. A tap doesn't open the pack. (source: description, Business rule 2)
- [OPEN] Inactivity: after a few seconds without a slash, a hint animation shows the swipe. "Skip" stays available. (source: description, Business rule 3)
- [OPEN] Light after the cut: neutral white, whatever the card. The rarity colour only appears on the Rarity step of the step-by-step reveal (GAC-99), so the slash never hints at the outcome. (source: description, Business rule 4)
- [OPEN] First pack of a purchase: the slash screen opens after the pack selection wheel. Next packs of the same purchase: the slash screen opens straight after the user's choice on the previous card. (source: description, Business rule 5)
- [OPEN] "Skip reveals" on in the Buy Bottom Sheet: the slash screen is not shown. (source: description, Business rule 6; AC 9)
- [OPEN] AC: "The slash screen shows the title "Slash the screen to open your pack", the pack art in the centre and "Skip" top right. No close icon." (source: description AC 1)
- [OPEN] AC: "A swipe across the pack, in any direction, cuts it along the AVERAGE line of the swipe and plays the cut animation." (source: description AC 2)
- [OPEN] AC: "A tap on the pack does nothing." (source: description AC 3)
- [OPEN] AC: "When the cut ends, the light stays neutral white, then the step-by-step reveal starts. Until it is delivered, a placeholder opens." (source: description AC 4)
- [OPEN] AC: "Uses the pack opening animation from GAC-128. Until it's delivered, a placeholder is used and the story can be closed." (source: description AC 5)
- [OPEN] AC: "After a few seconds without a slash, a hint animation shows the swipe." (source: description AC 6)
- [OPEN] AC: ""Skip" stays available on this screen." (source: description AC 7)
- [BATCH] AC: "For a purchase of several packs, each pack gets its own slash screen, after the user's choice on the previous card." (source: description AC 8)
- [OPEN] AC: "With "Skip reveals" toggle on, the slash screen is not shown." (source: description AC 9)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 10, Analytics)
- [OPEN] If the pack art fails to load, a neutral placeholder pack is shown and the slash still works. (source: description, states AC 1)
- [OPEN] If the card pulled can't be loaded after the cut, an error message per Design says the card is safe in the Collection. (source: description, states AC 2)
- [OPEN] Creative dependency: GAC-128 (Pack Opening), handoff 18 Dec. (source: description, Dependencies)

Open questions / ambiguities:

- Danna Windsor: the hint animation that shows the swipe after a few seconds of inactivity, and how many seconds.
- Danna Windsor: sound and haptic on the cut.
- Corey Janssen: do we need an alternative to the swipe for accessibility (for example a button or a tap)?
- Internal inconsistency: the Scope data line says the card's "rarity sets the colour after the cut", while Business rule 4 and AC 4 say the light after the cut stays neutral white whatever the card.
- Analytics events are not defined.

Out of scope stated:

- The pack selection wheel (GAC-97). The step-by-step reveal (GAC-99). "Skip" and what it skips (GAC-100). The revealed card and its choices (GAC-78).

## GAC-99: As a MetaMask User, I want to see my card revealed step by step after opening a pack

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-128 (Pack Opening, To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-78, GAC-98, GAC-100, GAC-107, GAC-128. No Figma link. Comments: 0.
- Attachments not read: 4 videos (Screen Recordings 2026-11-19 at 11.18.52, 11.19.33, 11.19.56, 11.20.26; same file names as GAC-98).

Rules:

- [REVEAL] After the slash, the card is revealed in steps: its year, its grade, then its rarity, before the card itself appears and lands on the revealed card screen. (source: description, Description)
- [REVEAL] The light stays neutral until the rarity step, then takes the rarity colour. Every pack of a purchase gets its own reveal, unless the user skips. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: year, grader and grade, rarity, card image. (source: description, Scope)
- [REVEAL] Step-by-step reveal after the slash: "Year", then "Grade", then "Rarity", each with its value. (source: description, Scope; AC 1)
- [REVEAL] The slab turning, back facing, during the steps, then its front appearing blurred and sharpening. Inline note: "FOLLOW THE VALIDATED ANIMATION". (source: description, Scope)
- [REVEAL] "Skip" (top right), available during the whole reveal. (source: description, Scope; AC 9)
- [REVEAL] The reveal decides nothing: the card is fixed when the user signs the purchase (Collector Crypt's VRF). (source: description, Business rule 1)
- [REVEAL] Steps, always in this order: Year (as "2020"), Grade (grader and grade, as "PSA GEM-MT 10" or "CGC PRISTINE 10"), Rarity (tier name in the tier colour, as "Epic"). Then the card appears. (source: description, Business rule 2)
- [REVEAL] Every card goes through the three steps, whatever its rarity. A step whose value is missing (year or grade) is skipped. (source: description, Business rule 3; AC 3, AC 4)
- [REVEAL] Rarity: always provided by Collector Crypt, one of Epic, Rare, Uncommon, Common. Colours come from the Design tier ladder. (source: description, Business rule 4)
- [REVEAL] Effects: during the Year and Grade steps, the light stays neutral white whatever the card. When the Rarity step appears, the light takes the rarity colour and keeps it as the card appears, matching the background glow of the revealed card (GAC-78). (source: description, Business rule 5)
- [REVEAL] Taps during the reveal are ignored. Only "Skip" shortens it. (source: description, Business rule 6)
- [BATCH] Several packs: each pack's reveal plays after its own slash. (source: description, Business rule 7)
- [REVEAL] "Skip reveals" on in the Buy Bottom Sheet: no reveal plays. (source: description, Business rule 8)
- [REVEAL] AC: "After the slash, the reveal shows "Year", then "Grade", then "Rarity", each with the card's value, in that order." (source: description AC 1)
- [REVEAL] AC: ""Rarity" shows the tier name in its tier colour." (source: description AC 2)
- [REVEAL] AC: "Every card goes through the three steps, whatever its rarity." (source: description AC 3)
- [REVEAL] AC: "If the year or the grade is missing, that step is skipped and the reveal continues." (source: description AC 4)
- [REVEAL] AC: "During the Year and Grade steps, the light is neutral white, whatever the card." (source: description AC 5)
- [REVEAL] AC: "When the Rarity step appears, the light switches to the card's rarity colour and keeps it until the revealed card screen. The rings and intensity of the effects follow the rarity, as in the design." (source: description AC 6)
- [REVEAL] AC: "After the "Rarity" step, the front of the card appears blurred, sharpens, then the revealed card screen opens. Until it is delivered, a placeholder opens." (source: description AC 7)
- [REVEAL] AC: "Tapping the screen during the reveal does nothing." (source: description AC 8)
- [REVEAL] AC: ""Skip" stays available top right during the whole reveal." (source: description AC 9)
- [BATCH] AC: "For a purchase of several packs, each pack's reveal plays after its own slash." (source: description AC 10)
- [REVEAL] AC: "With "Skip reveals" on, no reveal plays." (source: description AC 11)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 12, Analytics)
- [REVEAL] AC: "Uses the pack opening animations by rarity from GAC-128. Until they're delivered, a placeholder is used and the story can be closed." (source: description AC 13)
- [REVEAL] If the card data can't be loaded, an error message per Design says the card is safe in the Collection. (source: description, states AC 1)
- [REVEAL] If the card image fails to load, a neutral placeholder slab is shown and the reveal continues. (source: description, states AC 2)
- [REVEAL] Creative dependency: GAC-128 (Pack Opening, per-rarity versions), handoff 18 Dec. (source: description, Dependencies)

Open questions / ambiguities:

- Corey Janssen: the "Rarity" step is missing from the Replit since the latest version (it shows Year, then Grade, then the card). Add it back after Grade, with the light switching to the rarity colour at that step.
- Danna Windsor: the Uncommon reveal is glitched in the Replit.
- Danna Windsor: duration of each step and of the whole reveal, sound and haptic for each step and for each rarity.
- Benoit Mulocher, Megan Au: the reveal shows the rarity in a dedicated step before the card appears, with the light in the rarity colour. Confirm it is fine with the Legal review of reveal animations.
- Analytics events are not defined.

Out of scope stated:

- The slash screen (GAC-98). "Skip" and what it skips (GAC-100). The revealed card screen and its choices (GAC-78). Turbo, Commons sold automatically (GAC-107).

## GAC-100: As a MetaMask User, I want to be able to Skip the Reveal Flow once it started

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-97, GAC-98, GAC-99, GAC-78, GAC-103, GAC-77, GAC-107. No Figma link. Comments: 0.
- Attachments not read: 1 video (Screen Recording 2026-11-19 at 14.28.43.mov).

Rules:

- [REVEAL] "Skip" lets the user jump past the opening flow at any point: the pack selection wheel, the slash screen or the step-by-step reveal. (source: description, Description)
- [REVEAL] With one pack, the user lands on the revealed card. With several packs, Skip skips every remaining pack and the user lands on the batch summary. (source: description, Description)
- [REVEAL] The same destination rule applies when "Skip reveals" is turned on in the Buy Bottom Sheet. (source: description, Description; Scope)
- [API] Core layer story. Real data from Collector Crypt: the cards pulled from the purchase. (source: description, Scope)
- [REVEAL] Skip decides nothing: the cards are fixed when the user signs the purchase (Collector Crypt's VRF). Skipping only removes the animations. (source: description, Business rule 1)
- [REVEAL] Where Skip shows: top right on the pack selection wheel (GAC-97), the slash screen (GAC-98) and every step of the reveal (GAC-99). Not on the revealed card or the batch summary. No close icon on these screens. (source: description, Business rule 2)
- [REVEAL] Destination, purchase of one pack: the revealed card screen for that card (GAC-78). (source: description, Business rule 3)
- [BATCH] Destination, purchase of several packs: every remaining pack is skipped, whatever pack the user is on, and the user lands on the batch summary (GAC-103). There is no "skip this pack only". (source: description, Business rule 3)
- [REVEAL] "Skip reveals" on in the Buy Bottom Sheet (GAC-77): no wheel, slash or reveal plays, and the user lands on the same destination as above. This rule is defined here and GAC-77 points to it. (source: description, Business rule 4)
- [BATCH] Cards already shown before the Skip keep the choice the user made on them (sold back or kept). (source: description, Business rule 5; AC 6)
- [REVEAL] AC: ""Skip" shows top right on the pack selection wheel, the slash screen and every step of the reveal." (source: description AC 1)
- [REVEAL] AC: ""Skip" doesn't show on the revealed card or the batch summary." (source: description AC 2)
- [REVEAL] AC: "Purchase of one pack: tapping "Skip" at any point opens the revealed card screen for that card. Until it is delivered, a placeholder opens." (source: description AC 3)
- [BATCH] AC: "Purchase of several packs: tapping "Skip" at any point skips every remaining pack and opens the batch summary. Until it is delivered, a placeholder opens." (source: description AC 4)
- [REVEAL] AC: "With "Skip reveals" on in the Buy Bottom Sheet, the user lands on the same destination without any wheel, slash or reveal." (source: description AC 5)
- [REVEAL] AC: "Tapping "Skip" again while the destination loads does nothing." (source: description AC 7)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 8, Analytics)
- [REVEAL] After "Skip", while the cards load, a loader is shown, then the destination opens. (source: description, states AC 1)
- [REVEAL] If the cards can't be loaded, an error message per Design says the cards are safe in the Collection. (source: description, states AC 2)
- [REVEAL] Rationale: usability testing (October 2026) showed that in bulk openings most users open a few packs, then want to skip all the remaining ones. That is why Skip skips every remaining pack. (source: description, Notes)

Open questions / ambiguities:

- Edouard Bougon: when the user skips, are all remaining packs still opened on Collector Crypt's side, so the cards land in the Collection and their 72-hour buyback windows start?
- Analytics events are not defined.

Out of scope stated:

- The Buy Bottom Sheet and its "Skip reveals" toggle (GAC-77). The wheel, slash screen and reveal (GAC-97, GAC-98, GAC-99). The revealed card screen (GAC-78). The batch summary (GAC-103). Commons sold automatically with "Auto-buyback for Commons" (GAC-107).

## GAC-101: As a MetaMask User, I want to see my card go to my Collection when I keep it from a single pack buy

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 3 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles, description-review.
- Links: relates to GAC-119 (Single Card to Collection, In Progress); relates to GAC-123 (UI Elements, To Do). Confluence "Collectible features by layer", Confluence "Business Rules and Data Sources", PRD (Google Doc, not read), Collector Crypt Gacha API docs, Replit "Gacha-North-Star-Remix" (source of truth). Referenced tickets: GAC-78, GAC-75, GAC-64, GAC-102, GAC-103, GAC-83. No Figma link.
- Attachments not read: 2 videos (Screen Recording 2026-11-16 at 10.53.48.mov, Screen Recording 2026-11-30 at 14.25.00.mov).
- Note: the body was updated on 2026-11-30.

Rules:

- [COLLECTION] When the user keeps the card they pulled from a single pack, they see it go to their Collection: the button confirms the card was added; the Collection tab appears with its value updating and the new card first; and the user stays on the Collection tab. (source: description, Description)
- [REVEAL] The keep moment has the same weight as the sell-back moment, so the reveal never favours one outcome. (source: description, Description)
- [API] Core layer story. Real data from Collector Crypt: the card and the collection value before and after. Mock data: none. (source: description, Scope)
- [REVEAL] Triggers: "Keep card" and the system back gesture on the revealed card (GAC-78), single pack buy only. (source: description, Scope)
- [REVEAL] Sequence step 1: "Keep card" button shows a short loader "Keeping card…", then "✓ Added to collection". (source: description, Scope; AC 1)
- [BUYBACK] Sequence step 2: "Accept buyback" is replaced by the line "72h to accept buyback". (source: description, Scope; AC 2)
- [COLLECTION] Sequence step 3: the Collection tab (GAC-75) with the collection value updating to its new amount and the kept card first in the grid. (source: description, Scope)
- [REVEAL] Timing: "✓ Added to collection" stays for about 2 seconds, then the Collection tab opens. (source: description, Business rule 1)
- [PORTFOLIO-VALUE] Collection value: same rule as GAC-64. It animates from the value before the card was kept to the value after. Money format follows the MetaMask Content Design Style Guide. (source: description, Business rule 2)
- [BUYBACK] Keeping the card does not close the buyback offer. It stays open until the 72-hour window from the pack opening closes, shown on the revealed card as "72h to accept buyback" and on the Collection tile as the "Buyback · [n]h left" pill. (source: description, Business rule 3)
- [REVEAL] Sounds and haptic: a sound as the card lands in the Collection with a soft haptic pulse, then a flip-clock and starry sound as the value updates, with no haptic. Both follow the phone's silent mode and haptic settings. (source: description, Business rule 4)
- [REVEAL] AC: "Tapping "Keep card" on the revealed card shows "Keeping card…" on the button, then "✓ Added to collection"." (source: description AC 1)
- [BUYBACK] AC: "At the same time, "Accept buyback" is replaced by the line "72h to accept buyback"." (source: description AC 2)
- [COLLECTION] AC: "About 2 seconds later, the Collection tab opens with the kept card first in the grid, showing its "Buyback · [n]h left" pill." (source: description AC 3)
- [PORTFOLIO-VALUE] AC: "The collection value animates from its previous amount to the new amount, with the flip-clock and starry sound." (source: description AC 4)
- [REVEAL] AC: "As the card lands in the Collection, the landing sound plays with a soft haptic pulse." (source: description AC 5)
- [NAV] AC: "The system back gesture on the revealed card plays the same sequence." (source: description AC 6)
- [REVEAL] AC: "With the phone on silent, no sound plays. With haptics off, no haptic plays." (source: description AC 7)
- [COLLECTION] AC: "The P&L and chart stay hidden on the Collection tab, as in GAC-75." (source: description AC 8)
- [REVEAL] AC: "Uses the card-to-collection animation from GAC-119 and the collection value tick-up from GAC-123. Until they're delivered, placeholders are used and the story can be closed." (source: description AC 9)
- [ANALYTICS] AC: "Analytics events fire as listed below." No event is defined ("To be edited with the Data Team (Edouard Bougon)"). (source: description AC 10, Analytics)
- [REVEAL] If keeping the card fails, an error message per Design is shown and the user stays on the revealed card with both buttons available. (source: description, states AC 1)
- [PORTFOLIO-VALUE] If the collection value can't load, the value shows "-" without the update animation, and the sequence continues. (source: description, states AC 2)
- [COLLECTION] If the card's slab image fails to load, the Collection tile shows the neutral placeholder from the Card List Item rules (GAC-83). (source: description, states AC 3)
- [COLLECTION] The design shows the collection value in whole dollars and the P&L and chart. The style guide applies to the value, and the P&L and chart stay hidden in Core. (source: description, Notes)
- [REVEAL] Creative dependencies: GAC-119 (Single Card to Collection, handoff 4 Dec) and GAC-123 (UI Elements, collection value tick-up, handoff 11 Dec). (source: description, Dependencies)

Open questions / ambiguities:

- Danna Windsor: improved card-to-collection animation (in progress), and the exact duration of the "Added to collection" state ("about 2 seconds").
- Danna Windsor: landing, flip-clock and starry sounds, and the haptic pulse (not in the animation timeline yet).
- The line "72h to accept buyback" is a fixed "72h" string, while the same window is shown elsewhere as remaining time "[n]h left".
- GAC-78 says "Keep card" returns the user to the screen they started from until GAC-101 is delivered; after GAC-101 the user lands on the Collection tab. "If keeping the card fails": what "keeping" does technically is not specified (the card already belongs to the user per GAC-78).
- Analytics events are not defined.

Out of scope stated:

- Keeping cards in a multi-pack purchase and at the batch summary (GAC-102, GAC-103).
- The revealed card screen and its buttons (GAC-78). The Collection tab itself (GAC-75).

## GAC-102: As a MetaMask User, I want to get a cool view of the cards I pulled as a batch

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: none. Comments: 1.
- Attachments not read: none (0 attachments).
- Description: empty (null).

Rules:

- [BATCH] Vague: the user gets a "cool view" of the cards pulled as a batch. No AC is given. (source: summary)
- [BATCH] This ticket is "To be merged in GAC-103". (source: comment by Benoit Mulocher on 2026-11-12)

## GAC-103: As a MetaMask USer, I want to get a detailed summary of the batch of cards I pulled

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). Other tickets depend on it: GAC-77 (with "Skip reveals" on and several packs the user goes straight to the batch summary), GAC-100 (Skip on several packs lands on the batch summary; no Skip button on the batch summary).

Rules:

- [BATCH] Vague: the user gets a detailed summary of the batch of cards pulled. No AC is given. (source: summary)

## GAC-104: As a MetaMAsk User, I want to get an history of the cards I pulled and Sold

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). GAC-75 refers to it as "History (sales and purchases), behind the History icon".

Rules:

- [HISTORY] Vague: the user gets a history of the cards they pulled and sold. No AC is given. (source: summary)

## GAC-105: As a MetaMask User, I want to get an historical vision on my Collection total value

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). GAC-64 and GAC-75 refer to it as the collection value history / chart, hidden in Core.

Rules:

- [PORTFOLIO-VALUE] Vague: the user gets a historical view of their Collection total value. No AC is given. (source: summary)

## GAC-106: As a MetaMask User, I want to get through the 2-animated-screens Onboarding flow on my first interaction with MetaMask Collectibles

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). The first-entry rule is specified in GAC-64, GAC-67, GAC-71 and GAC-72.

Rules:

- [ONBOARDING] The onboarding flow has 2 animated screens and is shown on the user's first interaction with MetaMask Collectibles. No AC is given. (source: summary)

## GAC-107: As a MetaMask User, I want to be able to automatically sell the Common Cards I pull

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null). Related rules in GAC-77: the toggle is labelled "Auto-buyback for Commons" (Turbo), is off each time the sheet opens, and its info sheet must use the pack's buyback rate, not a fixed 85%.

Rules:

- [AUTO-SELL] Vague: the user can automatically sell the Common cards they pull. No AC is given. (source: summary)

## GAC-108: As a MetaMask User, I want to be able to browse Collectibles through the Explore page

- Status: To Do. Type: Story. Sprint: Collectibles Sprint 4 (future). Parent: GAC-62 (MetaMask Collectibles - Core). Labels: collectibles.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null).

Rules:

- [NAV] Vague: the user can browse Collectibles through the Explore page. No AC is given. (source: summary)

## GAC-109: Provide Data Service / Hooks for Collectible API and Social based on TanStack Query

- Status: In Progress. Type: Task. Sprint: Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: none.
- Links: none. Comments: 1 (2026-12-01: "1 PR is merged, 2nd one in merging process - CI errors, hopefully merged today").
- Attachments not read: none (0 attachments).
- Description: empty (null).

Rules:

- [INFRA] Provide a data service and hooks for the Collectible API and the Social API, based on TanStack Query. No AC is given. (source: summary)

## GAC-110: Add new events in Segment Repository

- Status: To Do. Type: Task. Sprint: Collectibles Sprint 2. Parent: GAC-23 (MetaMask Collectibles - Analytics). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).
- Description: empty (null).

Rules:

- [ANALYTICS] Vague: add the new Collectibles events to the Segment repository. No event name, property or trigger is listed. (source: summary)

Open questions / ambiguities:

- Every story says "Analytics events fire as listed below" with no list; this ticket does not provide the list either. The analytics event catalogue is unspecified across the whole sprint scope.

## GAC-111: Setup Launch Darkly flag for MM Collectible

- Status: Done. Type: Task. Sprint: Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [INFRA] The Collectibles feature flag is a LaunchDarkly flag; Francis Nepomuceno creates it if it does not already exist. The flag name is not given. (source: summary; description)

## GAC-113: Remove Social Cue in MM Home Page below packs (not replaced with anything)

- Status: Done. Type: Task. Sprint: Collectibles Sprint 2. Parent: GAC-62 (MetaMask Collectibles - Core). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [MM-HOME] Remove the social cue on the MetaMask Home Page below packs; it is not replaced with anything. (source: summary)
- [MM-HOME] Below each pack on the Home tile there are only 2 lines: Pack Name, Pack Price. (source: description)

Open questions / ambiguities:

- "Only 2 lines" below the pack does not mention the pack counter with its flame (GAC-67). Whether the counter is above or on the art, or removed, is not stated.

## GAC-114: Create collectibles-asset repository to synchronize assets to MetaMask CDN (S3)

- Status: Ready For QA. Type: Task. Sprint: Collectibles Sprint 2. Parent: GAC-3 (Technical Foundations). Labels: none.
- Links: GitHub PR https://github.com/MetaMask/collectibles-assets/pull/1 (not opened); blocked by APIPLAT-2757 (comment). Comments: 2.
- Attachments not read: none (0 attachments).

Rules:

- [INFRA] Create a `collectibles-assets` repository that synchronizes assets to the MetaMask CDN (S3). (source: summary; description)
- [INFRA] Deployment needs these values: `AWS_REGION`, `AWS_ROLE_ARN`, `S3_BUCKET`, `S3_PATH_PREFIX` (S3 secret, key and path). (source: description)
- [INFRA] Blocked by APIPLAT-2757. It is "Blocking Art in app - workaround in place until this is unblocked". (source: comments by Benoit Mulocher on 2026-11-26 and 2026-12-01)

## GAC-140: List available pack types with activity and Epic streaks

- Status: In Review. Type: Task. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/pack-types. (source: description)
- [API] Build the catalogue from eligible partner machines and MetaMask's category and visibility policy. (source: description)
- [API] Every pack includes openings and purchase volume for the requested interval, even when sorted by price. (source: description)
- [API] The list includes "activity and Epic streaks" per pack type. (source: summary)

Open questions / ambiguities:

- Response fields, interval parameter values, sort keys, pagination and auth are not specified in the ticket. "Epic streaks" is not defined.

## GAC-141: Rank the highest-value cards actually opened

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/greatest-hits. (source: description)
- [API] Rank indexed openings of discoverable pack types by the card's insured value recorded at opening. (source: description)
- [API] A valuable card still in a machine's pool cannot qualify. (source: description)

Open questions / ambiguities:

- Limit (top N), time window, pagination and fields are not specified. GAC-84 leaves the window "to decide" (latest pulls of all time or last 7 days).

## GAC-142: Expose MetaMask categories for discoverable packs

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/pack-categories. (source: description)
- [API] Return ordered categories and a pack-type-to-category lookup for the current eligible catalogue. (source: description)
- [API] MetaMask owns the category assignments. (source: description)

## GAC-145: Count openings since a pack type's last Epic

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/pack-types/{packType}/since-last-epic. (source: description)
- [API] Count subsequent indexed openings for the specified pack type on the active network. (source: description)

Open questions / ambiguities:

- The count is over "indexed openings", while GAC-73 and GAC-88 require "every card pulled from the pack counts, whatever the venue". Whether the index covers all venues is not stated. A per-rarity breakdown (needed by GAC-88) is not mentioned.

## GAC-146: Find the latest opening of each card

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/cards/last-opened. (source: description)
- [API] For each chain-qualified card ID, identify the latest pack opening and its recorded recipient. (source: description)
- [API] A later transfer or sale does not change who opened it. (source: description)

## GAC-147: Read the verified lifecycle of one pack

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/packs/{packId}. (source: description)
- [API] Look up one purchase by its canonical pack ID and return the indexed stages known so far, including its delivery and buyback when available. (source: description)

## GAC-148: Page a wallet's received pack history

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/wallets/{address}/packs, paginated ("Page a wallet's received pack history"). (source: summary; description)
- [HISTORY] Attribute history to the pack recipient, including gifts. The payer can be a different wallet. (source: description)

Open questions / ambiguities:

- Page size, cursor format and sort order are not specified.

## GAC-149: Read activity and settlements for one wallet

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/wallets/{address}/stats. (source: description)
- [API] Return verified spend, openings, Epic pulls, unlocked species and buyback activity. (source: description)
- [API] Spend follows the buyer, with recipient fallback for verified fiat-rail purchases. (source: description)

Open questions / ambiguities:

- Attribution differs from GAC-148 on purpose (spend follows the buyer here, history follows the recipient there); units (USD or USDC base units) are not specified.

## GAC-150: Combine activity across a user's wallets

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/wallets/summary. (source: description)
- [API] Sum spend, openings and Epic pulls across the supplied wallets. (source: description)
- [POKEDEX] Count each unlocked species once across the whole set of wallets. (source: description)

## GAC-151: Compute multiple Social profile summaries in one read

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: POST /v1/wallets/summary/batch. (source: description)
- [SOCIAL] Let Social supply named groups of wallets and receive one independent summary per group. (source: description)
- [SOCIAL] Social owns the identity-to-wallet mapping. (source: description)

## GAC-152: Read lifetime Pokédex progress across wallets

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/pokedex. (source: description)
- [POKEDEX] Return the species catalogue, including locked species, with merged pull counts and first and last opening dates. (source: description)
- [POKEDEX] A buyback does not revoke a species. (source: description)
- [POKEDEX] Progress is lifetime and merged across the supplied wallets. (source: summary)

Open questions / ambiguities:

- GAC-75 AC says "No Gachadex icon is shown" on the Collection tab; no in-sprint front-end story defines where Pokédex progress is displayed.

## GAC-153: Read the Pokédex for a large Social profile

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: POST /v1/pokedex. (source: description)
- [POKEDEX] Provide the same lifetime progress and species rules as the GET operation, for profiles whose address list is too large for a URL. (source: description)

## GAC-154: Rank wallets by spend, openings, Epic pulls or Pokédex progress

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Endpoint: GET /v1/leaderboard. (source: description)
- [LEADERBOARD] Rank individual addresses by the selected metric: spend, openings, Epic pulls or Pokédex progress. (source: summary; description)
- [LEADERBOARD] Volume uses verified purchase spend. (source: description)
- [LEADERBOARD] Pokédex uses distinct species unlocked. (source: description)

Open questions / ambiguities:

- The leaderboard ranks "individual addresses", while GAC-86 asks for a leaderboard of "MetaMask Users" and GAC-150/151 aggregate wallets per user or profile. Time window, limit and pagination are not specified.

## GAC-155: Relay the supported Pack Partner operations for Mobile

- Status: In Review. Type: Story. Sprint: Collectibles Sprint 2. Parent: GAC-63 (MetaMask Collectibles - Advanced). Labels: none.
- Links: none. Comments: 0.
- Attachments not read: none (0 attachments).

Rules:

- [API] Give Mobile authenticated access to the 13 Pack Partner operations listed below. (source: description)
- [API] Route each allowed method and path to its configured upstream. Only the listed methods and paths are allowed. (source: description)
- [SNAP-SECURITY] The partner remains responsible for live inventory, eligibility and transaction preparation; Mobile signs locally. (source: description)
- [API] GET /v1/pack-partner/machines: read the partner's machine catalogue. (source: description, Relayed operations 1)
- [API] GET /v1/pack-partner/status: read partner operating status and stock. (source: description, Relayed operations 2)
- [API] GET /v1/pack-partner/getAllWinners: read the partner's recent opening feed. (source: description, Relayed operations 3)
- [API] GET /v1/pack-partner/getNfts: browse cards in a pack's inventory. (source: description, Relayed operations 4)
- [API] GET /v1/pack-partner/pack/status: reconcile a pack operation using its original memo. (source: description, Relayed operations 5)
- [API] GET /v1/pack-partner/buyback/available: check whether a card has a current buyback offer. (source: description, Relayed operations 6)
- [API] GET /v1/pack-partner/buyback/check: reconcile a buyback using its memo. (source: description, Relayed operations 7)
- [API] GET /v1/pack-partner/cards/{wallet}: read the partner's current card inventory for a wallet. (source: description, Relayed operations 8)
- [API] POST /v1/pack-partner/generatePack: prepare a single pack purchase. (source: description, Relayed operations 9)
- [API] POST /v1/pack-partner/generateYoloPacks: prepare a batch of pack purchases. (source: description, Relayed operations 10)
- [API] POST /v1/pack-partner/submitTransaction: submit a transaction already signed by the wallet. (source: description, Relayed operations 11)
- [API] POST /v1/pack-partner/openPack: request delivery of a purchased pack. (source: description, Relayed operations 12)
- [API] POST /v1/pack-partner/buyback: prepare the sale of a specific NFT. (source: description, Relayed operations 13)

Open questions / ambiguities:

- The authentication mechanism for Mobile is not specified ("authenticated access"). Rate limits, error mapping and timeouts are not specified.
- This relay sits in the Advanced epic (GAC-63), while every Core story states "MetaMask Mobile and the Collector Crypt API only, no middleware". The canceled GAC-26 was the earlier proxy route.

# Rules from Confluence pages linked by the tickets

Two Confluence pages are linked in the References of almost every described story (GAC-64, 67, 71, 72, 73, 74, 75, 77, 78, 79, 81, 83, 84, 85, 87, 88, 89, 90, 91, 92, 97, 98, 99, 100, 101). Both were read in full. They are older than most ticket bodies, so where a ticket body or a later comment differs, the ticket is more recent. Rules are attributed as "GAC-xx via Confluence <title>".

## Confluence: Business Rules and Data Sources

- Page id 402113134598, space EO, author Edouard Bougon, last modified 17 Nov 2026 (before the 19 Nov design change and before Social went out of v1).
- Not read: the "Screenshot" column of the table is empty in the text export, so any image in it was not read. No Figma link is given (the "Design status + link" column only says TBD or IN PROGRESS).

Rules:

- [PORTFOLIO-VALUE] Home Screen, Balance split: "The sum of the insured values of the Collector Crypt cards." Data source: a field on each card; the insured value can be updated by CollectorCrypt; sum on client side or Account API is an open choice. Question: "Only on USD ?". Priority P1. (source: GAC-64 via Confluence Business Rules and Data Sources)
- [MM-HOME] Home Collectibles section: "The most purchased/opened packs, sorted in descending order, since the past seven days." Data source: all users via Gacha API, MM users via Social with custom API. Question: "Is it relevant for only 30 packs, and few change". Priority P0. (source: GAC-65 via Confluence Business Rules and Data Sources)
- [MM-HOME] Pack counter: "The total number of packs opened since the past seven days." Data source: all users via Gacha API, MM users via Social with custom API. Questions: "What does the flame represent?" and "Is it an indicator based on actual data?". Priority P0. (source: GAC-68 via Confluence Business Rules and Data Sources)
- [SOCIAL] Social cue per pack: "Users we follow who have already purchased this pack at least once. Friend and the top buyer." Data source: Social API. Question: what to display if no one has purchased it yet. Linked to GAC-69 (not in a sprint). (source: GAC-67 via Confluence Business Rules and Data Sources)
- [PURCHASE] "Buy a pack from MetaMask Home Page" (GAC-70) is fully covered: opening the sheet with the pack selected from Home is GAC-67 (the "Open" button) and GAC-77 (the sheet); back to Home after the purchase is GAC-78 ("Keep card" and close) and GAC-79 ("Done", close, and "Buy again" reopening the sheet on the starting screen). (source: GAC-67, GAC-77, GAC-78, GAC-79 via Confluence Business Rules and Data Sources)
- [NAV] Trade Quick Actions "+" button entry: P0, no creative design need. (source: GAC-71 via Confluence Business Rules and Data Sources)
- [ONBOARDING] Onboarding is a "2-animated-screens Onboarding flow on my first interaction with MetaMask Collectibles"; creative design needed: YES; priority P1. (source: GAC-106 via Confluence Business Rules and Data Sources)
- [NAV] "The Bottom Nav Bar (no longer in the mix)". Tabs story is P0. (source: GAC-72 via Confluence Business Rules and Data Sources)
- [DISCOVERY] Popular Packs wheel: "The most purchased/opened packs, sorted in descending order, since the past seven days." Data source: Gacha API (all users) or Social with custom API (MM users). Buying a pack from the top wheel is covered by GAC-81. Priority P1. (source: GAC-81 via Confluence Business Rules and Data Sources)
- [DISCOVERY] Views per day on the wheel: "We don't track this information, so there's no data source for now." Marked "Need rework". (source: GAC-81 via Confluence Business Rules and Data Sources)
- [DISCOVERY] Just Opened: "The most recently opened cards, without filtering by category or level. Real-time feed. Animation to display new cards." Data source: CollectorCrypt API with interval pull; ask CollectorCrypt for the stream without pack filter. Volume note: "Average of 5 cards reveal / secondes". Priority P1. (source: GAC-83 via Confluence Business Rules and Data Sources)
- [SOCIAL] Popular with your friends: "The packs most frequently opened by people we follow." Data source: Social API. Question: what to display if there is no one. (This is the old social version of GAC-73, now GAC-112 and GAC-80.) (source: GAC-73 via Confluence Business Rules and Data Sources)
- [DISCOVERY] Greatest Hits: "The most valuable cards, sorted in descending order." Data source idea: the CollectorCrypt API `getNFT`, which returns all cards ordered by insured value descending, with the remark "Will be always the same list". Questions: live refresh, on which timeframe, for all packs. The story title on this page is "the highest valuable collectibles pulled in the past 7 days, sorted by value". Priority P1. (source: GAC-84 via Confluence Business Rules and Data Sources)
- [CARD-DETAIL] Card that is not mine: show "When and by who this card has been open for the last time." Data source: Gacha API. (source: GAC-85 via Confluence Business Rules and Data Sources)
- [LEADERBOARD] Leaderboard: "Leaderboard by volume by default". Categories: users who have purchased the most packs by volume, descending; users who have pulled the most Epic cards, descending. Data source: Social API (with custom logic for Epic). Priority P1. (source: GAC-86 via Confluence Business Rules and Data Sources)
- [LEADERBOARD] Leaderboard by Pokédex completion and leaderboard by badges unlocked are "Moved to phase 2". (source: GAC-86 via Confluence Business Rules and Data Sources)
- [PACK-LIST] Packs list: "The list of all packs available on CollectorCrypt." Default sorting order: "Price - lowest first, category - same order than top filtering row, order of category - popularity (Pokemon first)". Data source: CollectorCrypt API. Priority P0. (source: GAC-74 via Confluence Business Rules and Data Sources)
- [PACK-LIST] Packs filter: "Filter by price range", client side. Packs sort: "Sort by featured or price (ascending or descending)"; price is client-side from Collector Crypt; trending is "Social API or Hardcoded ?"; "sorting options to be refined". Priority P1. (source: GAC-87 via Confluence Business Rules and Data Sources)
- [PACK-DETAIL] Pack detail data sources: Just Opened uses the Collector Crypt API pull `getAllWinners` filtered by pack type; "Pulled since last epic" is "The nb card open since the last epic card revealed" from the Gacha API; stats on cards revealed come from the Gacha API; odds and "In this pack" come from the Collector Crypt API. Priority P1. (source: GAC-88 via Confluence Business Rules and Data Sources)
- [PORTFOLIO-VALUE] Collection balance: "The sum of the insured values of all cards in the user's collection at a given time." Client side, or Account API. Priority P0. (source: GAC-75 via Confluence Business Rules and Data Sources)
- [COLLECTION] P&L definition (no story): "The difference between the total insured value of all cards in the user's history and the total amount spent on packs." Open questions: whether to show users they are losing money, whether to include cards received or bought on a marketplace, how to handle insured value changes. (source: GAC-75 via Confluence Business Rules and Data Sources)
- [PORTFOLIO-VALUE] Collection value history: "The history of the user's portfolio value." Limitation: no data if the user transfers or receives an NFT, or if CollectorCrypt updates the insured value. Open questions on NFT transfers and Turbo buybacks. Priority P2. (source: GAC-105 via Confluence Business Rules and Data Sources)
- [COLLECTION] Collection list: "The list of cards the user owns (whether purchased through Gacha, bought on a marketplace, or received from another address). Only CollectorCrypt cards !!" Data source: Collector Crypt Asset API. GAC-76 is integrated in GAC-75. Priority P0. (source: GAC-75 via Confluence Business Rules and Data Sources)
- [COLLECTION] Collection filter and sort: filter cards by category (client side); sort by the most recently purchased, opened, or received from another address, using the CollectorCrypt API `${CC_API}/cards/${owner}/?page=1&step=${PAGE_SIZE}&orderBy=dateDesc` with other orderBy values `lastTransferredAtAsc`, `lastTransferredAtDesc`, `priceAsc`, `priceDesc`; sort by insured value ascending or descending (client side). Priority P1. (source: GAC-89 via Confluence Business Rules and Data Sources)
- [CARD-DETAIL] Card detail (mine): "All available data for a card. Buyback option, if available." Data source: Collector Crypt Asset API. Priority P1. (source: GAC-90 via Confluence Business Rules and Data Sources)
- [HISTORY] Sales list ("The cards we've sold back using Collector Crypt's buyback option") is REMOVED. History: "The history of all cards purchased through Gacha", data source Social API with custom logic, priority P2. Open questions: also show cards bought on marketplaces or received; only MetaMask Gacha. (source: GAC-104 via Confluence Business Rules and Data Sources)
- [NAV] Explore page entry: priority P2. (source: GAC-108 via Confluence Business Rules and Data Sources)
- [OTHER] P0 scope listed on the page: Home Collectibles section (with placeholders for pack art), Trade Quick Action "+" menu, Popular with your friends section, Packs page (not the sort and filter bottom sheets), Collection value number and list of cards, Buy Bottom Sheet, Revealed Card screen, Post Buyback screen. (source: GAC-67, GAC-71, GAC-73, GAC-74, GAC-75, GAC-77, GAC-78, GAC-79 via Confluence Business Rules and Data Sources)
- [BATCH] P1 scope includes a Batch Summary screen with four states: no card sold; one card sold; one or multiple cards selected for selling; all cards sold. (source: GAC-103 via Confluence Business Rules and Data Sources)
- [CARD-DETAIL] P1 scope for "Card is mine": Buyback screen, End of Reveal Replay screen, top corner menu with a bottom sheet, Transfer screens, Redemption "Coming Soon" screen, Marketplace "Coming Soon" screens (same as the Market tab). (source: GAC-90, GAC-92, GAC-93, GAC-94, GAC-95, GAC-96 via Confluence Business Rules and Data Sources)
- [OTHER] Phase 2: Rewards badge notification after the reveal. (source: Confluence Business Rules and Data Sources, no ticket)

Open questions / ambiguities (from the page):

- Creative Design deliverable format is undecided: code, .mp4 or Rive.
- Whether the Home balance is USD only.
- The page calls the backend "Gacha API"; tickets call it "Collectible API".

## Confluence: Collectible features by layer: Core, Social, Advanced

- Page id 402128109686, space EO, author Edouard Bougon, last modified 19 Nov 2026.
- Not read: several dates in the timeline section render as empty in the text export (date macros), so start dates and target dates are missing except "Feb 3rd" and "early April".

Rules:

- [INFRA] Core layer, technical: "MetaMask Mobile side only, integrated with the CollectorCrypt APIs. Zero middleware: no API, no database, no indexation. It depends on CollectorCrypt API only." Product focus: only the buy, buyback and reveal experience. (source: all Core stories, for example GAC-67 and GAC-77, via Confluence Collectible features by layer)
- [API] Advanced layer, technical: the new Collectible API is MetaMask's reference for Collectible data. It indexes the full on-chain history of CollectorCrypt for every wallet, with a backfill, and keeps it up to date. It owns every Collectible business rule: history, statistics, Pokédex, and the scores behind every Collectible leaderboard. (source: GAC-140 to GAC-154 via Confluence Collectible features by layer)
- [API] The Collectible API serves two consumers. Mobile: history, statistics and the Pokédex per wallet. Social: a NATS stream of pack openings for the feed, plus leaderboard scores, feed history and the profile Pokédex for a profile's wallets. (source: GAC-148 to GAC-154 via Confluence Collectible features by layer)
- [SOCIAL] Social builds on Collectible API data; it does not compute or index anything Collectible itself. It ranks profiles but does not compute their scores. It keeps no Collectible business rule and no Collectible history for its leaderboards. It imports past packs only to show them in the feed. No new public API beyond Feed V2, except the Pokédex per profile. (source: GAC-151, GAC-153, GAC-154 via Confluence Collectible features by layer)
- [INFRA] Dependencies: Core depends on nothing new and ships alone. Advanced depends on Core only for the Mobile screens that display it. Social depends on Advanced and cannot launch before the Collectible API. (source: Confluence Collectible features by layer)
- [OTHER] Feature matrix, Core (Mobile and CollectorCrypt API): Home balance split (sum of insured values); Just Opened recent cards feed, all packs; Greatest Hits most valuable cards; Packs list of all packs; Packs filter by price range; Packs sort by price or featured; Pack detail basic info and pack switch; Pack detail Just Opened for this pack; Pack detail odds; Pack detail "In this pack"; Collection balance; Collection list of owned cards; Collection filter by category; Collection sort (recent, insured value); Collection card detail and buyback option. (source: GAC-64, GAC-83, GAC-84, GAC-74, GAC-87, GAC-88, GAC-75, GAC-89, GAC-90 via Confluence Collectible features by layer)
- [OTHER] Feature matrix, Advanced (Collectible API): Pokédex progress per address; Collection sales (cards sold back); Collection purchase history; cards pulled since the last epic; most opened packs over 7 days (ranking, trending sort); packs opened over 7 days per pack ("flame"); stats on cards revealed (by rarity, last 24 h); Greatest Hits last time a card was opened, and by whom. (source: GAC-152, GAC-104, GAC-148, GAC-145, GAC-65, GAC-68, GAC-146 via Confluence Collectible features by layer)
- [OTHER] Feature matrix, Social (Social API): friends and top buyer who purchased this pack (MetaMask users only); friend who most recently opened an epic in this pack; Popular with your friends; post (share a pack opening); feed; leaderboard by volume (default), by most Epic cards pulled and by Pokédex completion, all with scores from the Collectible API; profile Pokédex merged across linked wallets, served by the Collectible API. (source: GAC-86, GAC-154 via Confluence Collectible features by layer)
- [OTHER] Recommendation dated 19 November 2026: "Deliver v1 Without social for Feb 3rd", then refine Social integration for a v1.5, estimated early April. Estimates: Core 1.5 months front only; Advanced 6 weeks; Social 6 to 8 weeks. (source: Confluence Collectible features by layer)

# Cross-ticket contradictions or overlaps

Each item names the tickets, quotes what each says and, where the tickets themselves give one, the most recent statement. No item is resolved here; "latest" only means the most recent dated statement on Jira.

## Navigation and layout

1. Navigation model inside the experience. GAC-72 body and ticked ACs: "three buttons Packs, Collection and Market below the hero carousel", and "On Packs, Collection and Market opened from the main page, the back arrow returns to the main page." GAC-72 comment of 2026-11-25: "tabs at the top replace the three buttons", four tabs "Popular, Packs, Collection, Marketplace", and "on any tab, [back] returns to where the user came from before entering the experience ... Switching tabs is not added to the back history." GAC-74, GAC-75, GAC-81, GAC-83 and GAC-84 bodies assume tabs. GAC-64 AC ("On the Collection tab opened from this line, the back arrow returns to the MetaMask Home Page") matches the tab model. Latest: tabs (2026-11-25), but the GAC-72 body was never updated and GAC-72 is Done.
2. Third destination label. GAC-72 title and body: "Market". GAC-72 comments of 2026-11-23 and 2026-11-25: "Marketplace". GAC-96 summary: "Secondary Marketplace".
3. Header title. GAC-72 comment: "Header title: "Collectibles" on every tab (the design shows the tab name, we keep "Collectibles")". The design (Replit, source of truth) shows the tab name. Ticket and design differ by the ticket's own admission.
4. Main page sections. GAC-72 body: "header, hero carousel, the three buttons, "Just opened", "Popular with your friends", "Greatest hits"". GAC-72 comment of 2026-11-23: "Popular with your friends" becomes a non-social "Popular today" section. GAC-73: the section is "Epic vs Odds" and "replaces "Popular with your friends"", while "The current design still shows the social version ("Popular today")". Three different names for the same slot.
5. Scope of the Sprint 2 goal versus tab count. Sprint 2 goal: "Core structure of Collectibles Experience (Collectibles, Packs, and Collection tabs)" (three tabs, the first called Collectibles). GAC-72 comment: four tabs, the first called Popular.

## Home tile and pack tiles

6. Home tile content. GAC-67 body AC: "Each tile shows the pack art, the pack counter, the pack name, the social cue and an "Open · [price]" button." GAC-67 comment of 2026-11-19: "no more "Open · [price]" button. The price shows as plain text ("$25") under the social cue". GAC-67 comment of 2026-11-23: the social cue "is removed from the tile. It will most likely be replaced by the pack's top card value". GAC-113 (Done): "Remove Social Cue ... (not replaced with anything)" and "Below packs only 2 lines: Pack Name, Pack Price". GAC-74 note: "the pack's expected value may take the place of the social cue". Latest delivered statement: GAC-113, two lines, nothing replaces the cue. The fate of the pack counter and flame on the Home tile is not restated in GAC-113.
7. "Open · [price]" button across lists. Home tile: no button, price as plain text (GAC-67 comment 2026-11-19). Packs tab tile: "an "Open · [price]" button" (GAC-74 body, updated 2026-11-25). Pack Wheel: "Open · [price]" button (GAC-81). GAC-73 says its tile "is the Pack List Item from the Home Page", so it inherits the Home variant. The same pack tile has two specifications.
8. Tap target that opens the Buy Bottom Sheet from Home. GAC-67 body: tapping "Open · [price]". GAC-67 comment: "Tapping the price opens the Buy Bottom Sheet for now (open decision with Jason)".
9. Empty state copy for pack lists. GAC-67 body, GAC-74 and GAC-87: "No packs available right now". GAC-67 comment of 2026-11-23 and GAC-73: "No packs available" with "Check back soon or browse other packs." GAC-81: on API failure or no pack, "the wheel shows a skeleton and the Open button is disabled" (no message). GAC-83 and GAC-84: skeleton tiles on failure.
10. Which packs are eligible. GAC-74: "every public Collector Crypt pack whose machine is open, including MetaMask packs." GAC-67 comment of 2026-11-19 and GAC-73: only "Approved Machines" (approved by Collector Crypt), removable "within 2 business days", list "updatable without an app release". GAC-140: "eligible partner machines and MetaMask's category and visibility policy". Confluence: "The list of all packs available on CollectorCrypt."
11. Popularity metric: purchased or opened. GAC-67, GAC-81 and GAC-65: "top 10 ... packs sold over the past 7 days" / "most purchased". Pack counter in GAC-67 and GAC-68: "packs opened over the past 7 days". GAC-87 "Most popular" sorts "by the pack counter" (opened), not by sales. Confluence: "most purchased/opened". GAC-140 returns both "openings and purchase volume".
12. Flame meaning. GAC-67 and GAC-74: one popularity flame when the 7-day counter is "20,000 or more". GAC-73: one to three flames by Epic ratio, "specific to this section and ... not the popularity flame". Two flame systems can appear on the same tile type.

## Buy Bottom Sheet (GAC-77 body versus its own later comments, and versus other tickets)

13. Quantity controls. Body: stepper "− / +" and chips "1 pack", "2 packs", "5 packs", "Max ([n])". Comment 2026-11-24: "Quick buttons: 1 pack, 5 packs, 10 packs, Max", a new slider, and "We keep the + and − buttons". Comment 2026-11-25 (Corey Janssen): "no +/- as discussed in sync on 11/25". Body ACs about the minus and plus buttons are then void.
14. Max chip and limit. Body: "The Max chip shows the number, as in "Max (43)"" and limit "10, 15 or 20, to confirm". Comment 2026-11-23: "Max chip: shows "Max" without a number". Comment 2026-12-01: "Max = 20". The body example "Max (43)" exceeds every candidate limit.
15. Total and fees. Body: "Total: pack price × number of packs ... No fee is added and Solana network fees are not shown." Comment 2026-11-19 (Corey Janssen): network fee in a Fees sheet, total unchanged. Comment 2026-11-23: "Total on the sheet = number of packs × pack price + fees" with a Fees sheet (Network fee, MetaMask fee 0%, Bridge fee). Comment 2026-11-24 (stated as replacing the previous one): no Fees line; "Total" is tappable and opens "Price details" with "Packs price", "Bridge fees" and "Total (packs price + Bridge fees)". Network fee is in none of the final rows. Latest: 2026-11-24.
16. Network fee payer wording. Body: "if the user holds no SOL, Collector Crypt pays the network fee". Corey Janssen: row reads "Covered by Collector Crypt". Benoit Mulocher: "$0, marked "Paid by Collector Crypt"". GAC-32: "capped user-paid SOL fees, or zero when sponsored".
17. Payment method. Body and Out of scope: "Fixed on USDC on Solana, no selector", ""Pay with" ... Tapping it does nothing", MetaPay is "a separate story". Comment 2026-12-01: "MetaPay included → when user click on USDC, it opens MetaPay bottom sheet to select the currency".
18. Add Funds destination. Body: ""Add Funds" opens Quick Buy for USDC on Solana". Comment 2026-12-01: "Clicking on Add Funds opens MetaPay to complete the payment covering the missing funds with another currency or via On-Ramp".
19. Balance format on "Pay with". Body: "USDC 1,094.67 available". Comment 2026-11-23: "USDC ($950.22)".
20. Loader label. Body AC: "it shows a loader and "Buying"". Comments 2026-11-19 and 2026-11-23: "Opening" / "Opening...".
21. Entry point list. Body lists "Popular with your friends" as an entry point; that section is out of v1 (GAC-73).

## Buyback, sold state and labels

22. Sold screen CTA label. GAC-79 body (updated 2026-11-25) and GAC-92: "Open again" ("The design shows "Open another pack". The label stays "Open again""). GAC-77 comment of 2026-11-23: "the sold screen button is "Open another pack"". Confluence: "Buy again" and "Done". Latest: "Open again" (2026-11-25).
23. CTA on someone else's card. GAC-85 and GAC-77 body: "Buy pack". GAC-77 comment of 2026-11-23: ""Buy pack" on someone else's card is now "Open pack"".
24. Is the buyback offer live or fixed. GAC-78 AC: "shows the live buyback offer". GAC-90: "It is set when the pack was opened, and replaying the reveal doesn't change it", with an open point to check that it "doesn't move with the daily Insured Value updates". GAC-64 and GAC-78: Insured Values update daily and the offer is "a percentage of the card's Insured Value".
25. Buyback time display. GAC-75 and GAC-90: "Buyback · [n]h left", then "[n]m left" under one hour. GAC-101: a fixed line "72h to accept buyback" on the revealed card. GAC-89 note: the design shows pills "reading "Buyback" without the hours left".
26. Buyback percentage. GAC-77 comment: must come "from the pack's buyback rate, not a fixed 85%". GAC-78, GAC-79, GAC-92: "set per pack by Collector Crypt". No ticket states a number; any hardcoded 85% contradicts GAC-77.
27. Buyback eligibility for received cards. GAC-75 shows the pill for any card whose window "(72 hours from the pack opening)" is open, whatever its origin. GAC-92 open point: "if a user receives a card whose buyback window is still open, can they sell it back?" Unresolved.
28. Keep card destination. GAC-78: "Tapping "Keep card" returns the user to the screen they started from", then after GAC-101 "the user lands on the Collection". Confluence: GAC-78 "("Keep card" and close)", while GAC-78 AC says "There is no close button."

## Card tiles, card details and currency

29. Card Detail Block. GAC-78 (2026-11-25): "no header line", subtitle "[year] [card set]", "[grader] [grade] · [rarity]" as plain text, no chips; changes "carry over to GAC-79 and GAC-90". GAC-85: block has a "header line such as "One Piece · Exalted pack", card name, chips, stats row".
30. Card details sections. GAC-90 (2026-11-30): sections are Buyback offer, Card details, Grading, Vault, Token details; "Pricing, Pricing details and the value history chart are removed". GAC-85 AC: "Pricing, Pricing details, Grading, Vault, Token details", plus Value history with inline removal notes.
31. Turning the slab. GAC-85: slab with "Show back" (a control). GAC-91: "a horizontal swipe on the slab turns it over"; design "press-and-hold zoom" replaced by pinch.
32. Currency of card values. GAC-64 and GAC-75: Insured Values are converted to the user's Portfolio currency. GAC-74: the currency switch applies to "the Portfolio total and the cards' Insured Value". GAC-78 and GAC-90: Market value (the same Insured Value) is "Currency to confirm". GAC-83 Card List Item example: "$55 · CGC 10" with no currency rule. GAC-89: price range thresholds in dollars applied "in the user's Portfolio currency". Pack prices and buyback amounts are always USD (GAC-74, GAC-78).
33. Name of the valuation. GAC-64, GAC-75, GAC-83: "Insured Value". GAC-78 and GAC-90: labelled "Market value" (pending Legal confirmation). GAC-88: "Insured Value / Market Value".
34. Card List Item second line. GAC-83: "[year] [card set]". The design (per GAC-83, GAC-84, GAC-88 open points): "[category] · #[number] · [year]".

## Reveal flow

35. Light after the slash. GAC-98 Scope: the pulled card's "rarity sets the colour after the cut". GAC-98 Business rule and AC: "Light after the cut: neutral white, whatever the card." GAC-99 agrees with neutral white until the Rarity step.
36. Skip position. GAC-97 Out of scope: ""Skip" (top left, from the slash screen)". GAC-97 Scope, GAC-98, GAC-99, GAC-100: top right.
37. Rarity step. GAC-99 requires Year, Grade, Rarity. The design (per GAC-99 open point) shows "Year, then Grade, then the card".
38. Pack wheel on pack detail. GAC-81: "A bigger version on the pack detail page comes with its own story." GAC-88: listed out of scope with the note "(BACK IN THE SCOPE)", and AC 2 starts with "the pack wheel".
39. Rotating social line. GAC-81 (2026-11-30): "removed ... nothing replaces it". GAC-88 scope and AC: the rotating line "sits under the stats row, scrolls with the page and cycles through its messages."

## Data rules: Core tickets versus Advanced (API) tickets

40. Greatest hits. GAC-84 (Core, this story): "the 20 cards with the highest Insured Value across Collector Crypt's whole inventory". GAC-141 (API): "Rank indexed openings ... A valuable card still in a machine's pool cannot qualify." GAC-84 target rule: among cards pulled, "latest pulls of all time or the last 7 days (to decide)". Confluence title: "pulled in the past 7 days". GAC-141 states no window and no limit.
41. Since last Epic. GAC-73 and GAC-88: "every card pulled from the pack counts, whatever the venue", with per-rarity counts on pack detail. GAC-145: "Count subsequent indexed openings for the specified pack type on the active network", one count, no per-rarity breakdown.
42. Missing Epic odds. GAC-73: such a pack "is not shown". GAC-87: such a pack "comes last in Epic vs Odds".
43. Leaderboard subject and metrics. GAC-86 (Core epic, Sprint 4): leaderboard of "MetaMask Users", categories "Volume spent, Epic pulled, tbd." GAC-154: ranks "individual addresses" by "spend, openings, Epic pulls or Pokédex progress". Confluence: Pokédex leaderboard "Moved to phase 2", and leaderboards belong to the Social layer.
44. Attribution of activity. GAC-148: history is attributed "to the pack recipient, including gifts. The payer can be a different wallet." GAC-149: "Spend follows the buyer, with recipient fallback for verified fiat-rail purchases." Stated as two rules; a gifted pack appears in the recipient's history and in the payer's spend.
45. Core "no middleware" versus the relay. Every Core story: "MetaMask Mobile and the Collector Crypt API only, no middleware". GAC-155 (In Review): Mobile reaches 13 Pack Partner operations through a MetaMask relay at /v1/pack-partner/\*. GAC-26 (the earlier proxy route with "server-side API key injection") is Canceled. GAC-29 expects "mocked API responses", and the Sprint 2 goal says "Mock APIs for Collectible API and Social API".
46. Pokédex naming and display. GAC-152 and GAC-153: "Pokédex". GAC-75 AC: "No Gachadex icon is shown." No in-sprint Mobile story displays Pokédex progress.
47. Layer placement. GAC-86 (leaderboard) sits under the Core epic GAC-62, while the layer page places leaderboards in Social with scores from Advanced. GAC-65 and GAC-68 sit under Advanced, consistent with the layer page.

## Collection

48. Loading model. GAC-75: "The whole collection loaded at once, no pagination ... Scrolling never triggers a new load", "Max 3 call for the biggest holders". Confluence: the CollectorCrypt cards API is paged (`page`, `step`). GAC-88 "In this pack" uses infinite scroll. Different list loading rules by screen.
49. History icon. GAC-75: "History icon (visible, not clickable)" and History is out of scope (GAC-104). GAC-104 is In Review in Sprint 2 with no description, so it is unclear what was delivered.
50. Pinned elements. GAC-75 comment of 2026-11-30: the collection value scrolls away; search bar, filter and sort line and both buttons stay pinned. GAC-89 note says the pinned search bar "belongs to GAC-75". Consistent, but the rule lives only in a comment.

## Recurring gaps (same thing left open in many tickets)

51. Analytics. Every described story has the AC "Analytics events fire as listed below" and the section "To be edited with the Data Team (Edouard Bougon)". GAC-110 ("Add new events in Segment Repository") has no description. No event is specified anywhere in the sprint scope.
52. Onboarding. GAC-64, GAC-67, GAC-71, GAC-72 all require first-entry onboarding "from any entry point", shown once. GAC-106 (the onboarding itself) has no description and sits in Sprint 4, so until then every entry point "goes straight to where they were going".
53. Legal reviews pending (Megan Au): Insured Value in total balance (GAC-64); the "Epic vs Odds" gauge and sort (GAC-73, GAC-87); Watches packs at launch (GAC-74); 18+ text and required age (GAC-77); the "Market value" label (GAC-78); rarity step in the reveal (GAC-99); "Provably fair" line (GAC-88); partner disclaimer placement (GAC-81, GAC-88).
54. "A few seconds of inactivity" for the "See more" hint (GAC-85, GAC-88, GAC-90) and the slash hint (GAC-98): the number of seconds is not specified in any ticket.
