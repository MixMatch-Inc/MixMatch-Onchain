# 02 — Product Definition (MVP)

**One line:** MixMatch is where Nigerian music people find their sound, their scene, and their next gig.

## Concepts
- **Soundprint** — your musical identity: a shareable, visual profile built from first-party inputs (artists you love, current obsession, scenes, moods, roles). Not imported from Spotify.
- **Discover** — people + music, always routed through a person or scene ("Because you and Tobi both rate Ayra Starr").
- **Circles** — communities, city × sound (e.g. *Lagos Alté Collective*, *Abuja Amapiano Heads*), with drops (track shares), events and norms.
- **Opportunities** — structured briefs: DJ sets, features, studio sessions, bookings. Fee range, city, date, roles.
- **Mix Drop** — a weekly (Friday 6pm WAT) curated drop: 7 tracks chosen from your Circles + a person worth meeting. Recurring ritual.

## Personas (MVP)
Ada (fan, 21, Lagos), Dele (producer, 25, Ibadan), DJ Kemi (DJ, 28, Abuja), Promoter Tunde (organises nights).

## Journeys
1. **Fan:** landing → onboarding (pick city, 5+ artists, moods, intent) → Soundprint reveal → Discover → join 2 Circles → Mix Drop Friday.
2. **Creator:** onboarding with role → creator profile (tracks as embed links, availability, rate card) → get discovered → apply to Opportunity.
3. **Promoter:** post Opportunity → shortlist applicants → message (WhatsApp deep link at MVP) → confirm; payment/deposit in Phase 3.

## MVP scope
In: auth (email OTP), onboarding, Soundprint, Discover (people/music), Circles (join, drops), creator profile, Opportunities (browse/apply/post), Mix Drop (generated weekly), reporting/blocking, 18+ gate.
Out (later): streaming import, in-app audio hosting, payments/escrow, Stellar, native apps, DMs (use WhatsApp link-out first), ticketing.

## Information architecture
`/` landing · `/onboarding` · `/discover` · `/soundprint` (own) · `/u/[handle]` (creator profile / public soundprint) · `/circles` · `/circles/[slug]` · `/opportunities` · `/drop` (Mix Drop) · `/settings`.
Nav (mobile bottom bar): Discover · Circles · Drop · Gigs · Me. Desktop: left rail.

## Success metrics
Activation: finished Soundprint + joined a Circle in session 1. Retention: Mix Drop open rate Friday. Marketplace: applications per Opportunity ≥ 5, time to fill.

## Assumptions (documented, changeable)
18+; English with Naija Pidgin microcopy in moments of delight only; WAT timezone; NGN pricing; no native app at launch.
