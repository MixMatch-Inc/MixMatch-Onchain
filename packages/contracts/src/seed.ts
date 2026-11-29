import type { Artist, Circle, City, Drop, Opportunity, Person } from "./types";

// All people below are fictional demo accounts. Artists are real, used only as taste references.
export const cities: City[] = [
  { slug: "lagos", name: "Lagos", blurb: "Mainland to Island. Where it breaks first." },
  { slug: "abuja", name: "Abuja", blurb: "Alté, hip-hop and a calmer pulse." },
  { slug: "port-harcourt", name: "Port Harcourt", blurb: "Rap, drill, and the city that keeps scoring." },
  { slug: "ibadan", name: "Ibadan", blurb: "Producers' town. Fuji roots, left-field futures." },
];

export const artists: Artist[] = [
  { id: "burna", name: "Burna Boy", scenes: ["Afro-fusion"], popularity: 0.95 },
  { id: "tems", name: "Tems", scenes: ["Alté", "R&B"], popularity: 0.9 },
  { id: "asake", name: "Asake", scenes: ["Street-pop", "Amapiano"], popularity: 0.92 },
  { id: "ayra", name: "Ayra Starr", scenes: ["Afropop"], popularity: 0.9 },
  { id: "rema", name: "Rema", scenes: ["Afrorave"], popularity: 0.92 },
  { id: "fela", name: "Fela Kuti", scenes: ["Afrobeat"], popularity: 0.7 },
  { id: "amaarae", name: "Amaarae", scenes: ["Alté"], popularity: 0.55 },
  { id: "santino", name: "Cruel Santino", scenes: ["Alté"], popularity: 0.38 },
  { id: "odumodu", name: "Odumodublvck", scenes: ["Rap", "Street-pop"], popularity: 0.5 },
  { id: "sdc", name: "Show Dem Camp", scenes: ["Rap"], popularity: 0.35 },
  { id: "santi", name: "Santi", scenes: ["Alté"], popularity: 0.3 },
  { id: "ckay", name: "CKay", scenes: ["Afro-fusion"], popularity: 0.8 },
  { id: "adekunle", name: "Adekunle Gold", scenes: ["Afro-pop", "Alté"], popularity: 0.72 },
  { id: "lojay", name: "Lojay", scenes: ["Afro-R&B"], popularity: 0.6 },
  { id: "wizkid", name: "Wizkid", scenes: ["Afro-fusion"], popularity: 0.95 },
  { id: "pheelz", name: "Pheelz", scenes: ["Afropop", "Production"], popularity: 0.55 },
  { id: "bnxn", name: "BNXN", scenes: ["Afro-R&B"], popularity: 0.55 },
  { id: "kabza", name: "Kabza De Small", scenes: ["Amapiano"], popularity: 0.65 },
];

export const people: Person[] = [
  { handle: "amaka.o", name: "Amaka Obi", city: "lagos", roles: ["fan"], bio: "Yaba by day, Surulere by night. Collecting alté before it had a name.", artists: ["Tems", "Amaarae", "Cruel Santino", "Santi", "Burna Boy", "Lojay"], moods: ["late-night", "focus", "heartbreak"], scenes: ["Alté", "Afro-R&B"], anthem: { title: "Free Mind", artist: "Tems" }, obsession: "Anything with a bass line that walks.", seed: 11, circles: ["lagos-alte", "afro-rnb-room"], since: "Mar 2026" },
  { handle: "dele.beats", name: "Dele Adeyemi", city: "ibadan", roles: ["producer", "engineer"], bio: "Bedroom producer, Bodija. 140 BPM with a talking drum under it.", artists: ["Cruel Santino", "Santi", "Fela Kuti", "Kabza De Small", "Asake", "Pheelz"], moods: ["focus", "late-night", "road-trip"], scenes: ["Alté", "Amapiano", "Production"], anthem: { title: "Water No Get Enemy", artist: "Fela Kuti" }, obsession: "Log drum swing in Ibadan tempo.", seed: 23, available: true, rate: { from: 80000, to: 250000, unit: "per beat / session" }, tracks: [{ title: "Bodija Nights", kind: "Instrumental", year: 2026 }, { title: "Talking Drum Study No. 2", kind: "Beat tape", year: 2025 }, { title: "Last Bus to Mokola", kind: "Single (with Zainab O.)", year: 2025 }], circles: ["lagos-alte", "amapiano-heads"], since: "Jan 2026" },
  { handle: "djkemi", name: "DJ Kemi", city: "abuja", roles: ["dj"], bio: "Residencies across Wuse and Maitama. Afro-house into amapiano into whatever the room wants.", artists: ["Kabza De Small", "Asake", "Burna Boy", "Rema", "Ayra Starr", "CKay"], moods: ["pre-game", "owambe", "gym"], scenes: ["Amapiano", "Afrorave"], anthem: { title: "Sungba", artist: "Asake" }, obsession: "Edits that turn a gele into a mosh pit.", seed: 37, available: true, rate: { from: 150000, to: 600000, unit: "per 3-hour set" }, tracks: [{ title: "Wuse Warm-Up Vol. 4", kind: "Mix · 62 min", year: 2026 }, { title: "Owambe Reset", kind: "Mix · 48 min", year: 2026 }, { title: "Maitama Sunset B2B", kind: "Live recording", year: 2025 }], circles: ["amapiano-heads", "abuja-after-hours"], since: "Feb 2026" },
  { handle: "tobi.writes", name: "Tobi Fashola", city: "lagos", roles: ["songwriter", "vocalist"], bio: "Songwriter with a notebook full of hooks and a day job in Ikoyi.", artists: ["Tems", "Adekunle Gold", "Lojay", "BNXN", "Ayra Starr", "Santi"], moods: ["heartbreak", "late-night", "worship"], scenes: ["Afro-R&B", "Alté"], anthem: { title: "Free Mind", artist: "Tems" }, obsession: "Hooks that arrive in the second verse.", seed: 41, available: true, rate: { from: 60000, to: 180000, unit: "per topline / feature" }, circles: ["afro-rnb-room", "lagos-alte"], since: "Feb 2026" },
  { handle: "zainab.sings", name: "Zainab Olamide", city: "ibadan", roles: ["vocalist"], bio: "Voice first, genre second. Ibadan to wherever the session is.", artists: ["Tems", "Lojay", "Fela Kuti", "Amaarae", "Burna Boy"], moods: ["late-night", "worship", "focus"], scenes: ["Afro-R&B", "Alté"], anthem: { title: "Free Mind", artist: "Tems" }, obsession: "Harmonies stacked until they sound like a choir of one.", seed: 52, available: false, circles: ["afro-rnb-room"], since: "Apr 2026" },
  { handle: "ph.bars", name: "Ebiere Tamuno", city: "port-harcourt", roles: ["fan", "songwriter"], bio: "Rap head from Diobu. Writes in English, Pidgin and Ijaw.", artists: ["Show Dem Camp", "Odumodublvck", "Burna Boy", "Fela Kuti"], moods: ["gym", "road-trip", "pre-game"], scenes: ["Rap", "Street-pop"], anthem: { title: "Last Last", artist: "Burna Boy" }, obsession: "Punchlines that need a second listen.", seed: 64, circles: ["ph-rap-cypher"], since: "Mar 2026" },
  { handle: "tunde.nights", name: "Tunde Bakare", city: "lagos", roles: ["promoter"], bio: "Runs a 400-cap Thursday in Lekki. Pays on time, books early.", artists: ["Asake", "Rema", "Wizkid", "Kabza De Small", "Burna Boy"], moods: ["pre-game", "owambe"], scenes: ["Amapiano", "Afrorave"], anthem: { title: "Essence", artist: "Wizkid" }, obsession: "A room that sings the second chorus back.", seed: 75, circles: ["amapiano-heads"], since: "Jan 2026" },
  { handle: "ada.keys", name: "Ada Nwosu", city: "abuja", roles: ["producer", "vocalist"], bio: "Keys, loops, and a small studio in Gwarinpa.", artists: ["Amaarae", "Cruel Santino", "Santi", "Tems", "Pheelz"], moods: ["focus", "late-night"], scenes: ["Alté", "Production"], anthem: { title: "Sad Girlz Luv Money", artist: "Amaarae" }, obsession: "Weird chord voicings on cheap synths.", seed: 86, available: true, rate: { from: 100000, to: 300000, unit: "per production" }, circles: ["abuja-after-hours", "lagos-alte"], since: "Mar 2026" },
];

export const circles: Circle[] = [
  { slug: "lagos-alte", name: "Lagos Alté Collective", city: "lagos", sound: "Alté", blurb: "Left-of-centre Nigerian sounds. Share what you found, not what charted.", members: 2184, rules: ["Share what you love, with one line on why.", "No gatekeeping. New heads get a welcome thread.", "Credit producers and writers. Always.", "Promo goes in Friday's thread only."], next: { title: "Listening night: unreleased only", when: "Sat 8 Nov · 7pm", where: "Yaba, Lagos" }, seed: 100, lead: "amaka.o" },
  { slug: "amapiano-heads", name: "Amapiano Heads NG", city: "lagos", sound: "Amapiano", blurb: "Log drums, private-school piano and everything in between. Lagos to Abuja.", members: 3902, rules: ["Name the BPM when you post a mix.", "Edits welcome, rips are not.", "Booking asks go through Opportunities.", "Respect the DJ booth, online and off."], next: { title: "Sunday Sundowner Mix-off", when: "Sun 2 Nov · 5pm", where: "Lekki, Lagos" }, seed: 117, lead: "tunde.nights" },
  { slug: "afro-rnb-room", name: "Afro-R&B Room", city: "lagos", sound: "Afro-R&B", blurb: "Songwriters, vocalists and listeners swapping toplines and heartbreak playlists.", members: 1276, rules: ["Unfinished demos are welcome. Say so.", "Feedback is specific, kind and optional.", "Co-writes: agree splits in writing before release."], seed: 130, lead: "tobi.writes" },
  { slug: "abuja-after-hours", name: "Abuja After Hours", city: "abuja", sound: "Electronic / Alté", blurb: "The capital's underground. Late sets, small rooms.", members: 642, rules: ["Venue tips welcome, secrets are not.", "Leave the gossip at the door."], seed: 135, lead: "djkemi" },
  { slug: "ph-rap-cypher", name: "PH Rap Cypher", city: "port-harcourt", sound: "Rap", blurb: "Weekly bars, honest critique, and a standing invite to Lagos producers.", members: 893, rules: ["Cypher thread opens Mondays.", "Pidgin, English, Ijaw: all valid.", "Beef stays on the beat."], seed: 148, lead: "ph.bars" },
];

export const mixFeedback: Circle = { slug: "mix-feedback", name: "Mix Feedback Room", city: "lagos", sound: "Production", visibility: "members", blurb: "Members-only. Share works in progress and get specific, kind feedback from other producers and engineers.", members: 0, rules: ["What's shared here stays here.", "Feedback is specific and kind.", "No leaks, no re-uploads."], seed: 164 };
circles.push(mixFeedback);
export const drops: Drop[] = [
  { id: "d1", circle: "lagos-alte", by: "amaka.o", title: "Free Mind", artist: "Tems", note: "The way the bass answers the second verse. I've replayed this for a month.", saves: 214, ago: "2h" },
  { id: "d2", circle: "lagos-alte", by: "dele.beats", title: "Sad Girlz Luv Money", artist: "Amaarae", note: "Producer note: that sub only works because the hats are dry. Dry hats, people.", saves: 168, ago: "5h" },
  { id: "d3", circle: "lagos-alte", by: "ada.keys", title: "Water No Get Enemy", artist: "Fela Kuti", note: "Fela's keys voicings are the original weird chords. Study this.", saves: 131, ago: "yesterday" },
  { id: "d4", circle: "lagos-alte", by: "tobi.writes", title: "Essence", artist: "Wizkid", note: "A hook that never raises its voice and still wins the room.", saves: 97, ago: "yesterday" },
  { id: "d5", circle: "amapiano-heads", by: "djkemi", title: "Sungba", artist: "Asake", note: "Mixed this into a 112 BPM log-drum intro last night. Room lost it.", saves: 340, ago: "3h" },
  { id: "d6", circle: "amapiano-heads", by: "tunde.nights", title: "Calm Down", artist: "Rema", note: "Still the best closing record for a Thursday.", saves: 190, ago: "1d" },
  { id: "d7", circle: "afro-rnb-room", by: "tobi.writes", title: "Free Mind", artist: "Tems", note: "Topline study: count the syllables per bar.", saves: 122, ago: "4h" },
  { id: "d8", circle: "ph-rap-cypher", by: "ph.bars", title: "Last Last", artist: "Burna Boy", note: "Cypher prompt for Monday: flip this hook in Pidgin.", saves: 88, ago: "6h" },
];

export const opportunities: Opportunity[] = [
  { id: "o1", kind: "DJ set", title: "Amapiano Thursday: resident guest slot", city: "lagos", date: "Thu 13 Nov", feeMin: 150000, feeMax: 250000, by: "tunde.nights", wants: ["dj"], applicants: 12, blurb: "90 minutes, 400 cap, Lekki. Open decks after midnight." },
  { id: "o2", kind: "Feature", title: "Female vocalist for alté single", city: "abuja", date: "Rolling", feeMin: 60000, feeMax: 120000, by: "ada.keys", wants: ["vocalist"], applicants: 7, blurb: "Mid-tempo, airy, in Yoruba or English. Split on release." },
  { id: "o3", kind: "Session", title: "Mixing engineer for 4-track EP", city: "ibadan", date: "Before 30 Nov", feeMin: 200000, feeMax: 400000, by: "dele.beats", wants: ["engineer"], applicants: 3, blurb: "Stems ready. Reference: early Santi." },
  { id: "o4", kind: "Performance", title: "Live set: Abuja After Hours anniversary", city: "abuja", date: "Sat 22 Nov", feeMin: 100000, feeMax: 180000, by: "djkemi", wants: ["dj", "producer"], applicants: 9, blurb: "Two hours, small room, big sound system." },
];

export const me = people[0];
