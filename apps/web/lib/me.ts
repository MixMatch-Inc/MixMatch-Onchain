"use client";
import { useEffect, useState } from "react";
import type { Artist, Mood, Person } from "@mixmatch/contracts";

/** Signed-out visitors can build a Soundprint locally. It is a draft: only an account persists anything on the server. */
export type Draft = { city: string; artists: string[]; moods: Mood[]; intent: string[] };
const KEY = "mm.soundprint.draft.v2";
export function saveDraft(s: Draft) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable (private mode): the draft just isn't kept */ } }
export function readDraft(): Draft | null { try { const r = localStorage.getItem(KEY); return r ? (JSON.parse(r) as Draft) : null; } catch { return null; } }
export function clearDraft() { try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ } }

export function draftToPerson(d: Draft, artists: Artist[]): Person {
  const scene = new Map(artists.map((a) => [a.name, a.scenes]));
  const freq = new Map<string, number>(); for (const a of d.artists) for (const s of scene.get(a) ?? []) freq.set(s, (freq.get(s) ?? 0) + 1);
  return { handle: "you", name: "You", city: d.city, roles: ["fan"], bio: "", artists: d.artists, moods: d.moods, scenes: [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([s]) => s),
    anthem: { title: "", artist: "" }, obsession: "", seed: 7 + d.artists.length * 13, circles: [], since: "", intent: d.intent as Person["intent"] };
}
export function useDraft(artists: Artist[]): Person | null {
  const [p, set] = useState<Person | null>(null);
  useEffect(() => { const d = readDraft(); if (d && d.artists.length) set(draftToPerson(d, artists)); }, [artists]);
  return p;
}
