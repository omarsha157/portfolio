---
title: Petri
slug: petri
order: 3
status: Running live
tagline: "A small country of neural-network minds that never stops."
summary: "120 citizens, each with a small recurrent neural network for a mind, live in a country that runs day and night on my home server. They work, make friends and enemies, vote, protest, paint and write, and everything the country produces, from its newspapers to its museum and its language, comes from what they actually did. Three worlds run side by side: medieval, industrial and modern."
description: "A live simulation: three small countries of 120 neural-network citizens each, running continuously on a home server and published here, watch-only, as a 3D city."
demo: /work/petri/live/
demoLabel: Watch it live
script: src/republic/page.js
draft: true
---

## Right now

<!-- republic:now -->

## Problem

Most simulated towns are scripted, or ask a large language model what each character says next. Both are expensive, and in both the story comes from the author or the model rather than from the characters.

I wanted to see what comes out of very small minds when the society around them is the only thing that tells the story: if every headline, memoir, painting and new word has to be traced back to something a citizen did. And it had to run forever, on a quarter of one CPU core of a home server, without anyone looking after it.

## My role

The idea, the simulation and the minds, the three eras, the 3D city, the publishing pipeline to this site, and running it.

## Approach

- **A mind per citizen.** Each of the 120 citizens has a small recurrent network (a GRU, 20 inputs into 16 memory cells) that carries memory from one moment to the next, pays learned attention to the people it knows, and chooses between eight actions: work, rest, eat, socialise, create, trade, protest or study. That's 1,976 weights each.
- **Learning in a lifetime, evolving across lifetimes.** The final layer learns during a citizen's life from what their choices lead to. Children inherit a mix of their parents' genome with a few mutations, never their parents' learning. A day is a year of life, so generations turn over in weeks.
- **Instinct plus mind.** Inherited drives (hunger, tiredness, temperament) push every choice, and the network bends them. The reward stops growing once a need is met; in the first version it didn't, and the citizens learned to rest 63% of the time.
- **A country of messages.** Six regions of 20 people each only reach the capital by message. The capital sees nightly reports, never a person, and from them it sets taxes, welfare and censorship, runs elections, sends food convoys and hangs the best paintings in the national museum.
- **Nothing is written by hand.** The nightly paper is assembled from that day's events. Under censorship, embarrassing stories are cut, and an underground paper prints exactly those. A memoir is its author's real memories. A painting is drawn from its painter's state of mind. New words are coined when something new happens, and drift apart between regions unless the paper's reach pulls them back.
- **Three eras, same minds.** A medieval kingdom (a crown passed to the eldest child, lords, a church that censors, plague, knights), an industrial nation (factories and mines, a vote only the rich have at first, strikes and reforms) and a modern republic. Each world can stay in its era or advance through its own discoveries; these three are set to stay.
- **Shown here through a read-only window.** A small API next to the simulation answers only a fixed list of read requests, only for worlds I've chosen to publish, and only with the fields this page needs; nothing it can be asked changes a world. This site's Cloudflare Worker reads it through Cloudflare Tunnel and caches each answer at the edge, so the server is asked at most once per cache window per Cloudflare location, however many people are watching.

## The experiment

Watching wasn't a use. So some worlds now run an experiment: **do minds that choose how to change themselves get better than minds changed at random?**

- **No breeding, no old age.** In an experiment world a mind only changes by editing itself.
- **The best must change.** Every 30 days the three best must change something about themselves, or be banished, whatever their rank. Each one writes a reflection in its own words, rehearses a few candidate changes on its own recent moments, and keeps the one its own wellbeing favours. A change counts only if at least 5% of its replayed choices come out differently.
- **A control group.** The next three get a random change of the same size, so chosen and random change can be compared.
- **The Camp.** The worst 5% are banished to one camp shared by every experiment world. There they answer real-world questions: pass, and they pick a world to return to; fail, and they are told, write a last letter, and are deleted a week later.
- **The free world.** A mind that scores 75% on real-world tasks three checks in a row may leave for a world with no ruler, no taxes, no police and no threat. Every mind knows it exists.
- **Judged on the real world, never trained on it.** The questions are about real weather (Open-Meteo), checked against what actually happened. One set of cities decides things; a separate set decides nothing and is the clean result. No AI judges any answer.
- **A voice, not a brain.** A small language model (SmolLM2-135M) running on the same server writes the citizens' letters, reflections and last letters, and lets the experiment minds read. It never decides anything for them.

<!-- republic:experiment -->

## From the worlds

<!-- republic:made -->

## Measured result

| Measure | How it was measured | Result |
|---|---|---|
| Time per tick, 120 citizens | 30 simulated days per era on the home server's Intel i3-10100F, one core | 1.7–1.8 ms |
| Memory, three worlds running | The engine container's memory use, read on the running server | About 50 MB |
| Saved state per world | After 300 simulated years | 2.5–2.7 MB |
| Speed at Max | One world at Max for 180 s, under the same 0.25-core limit as the live engine | 5.5 s per simulated year |
| Reproducible | The same seed run twice, history hashed | Identical |
| The 3D city | Draw calls per frame, 120 people | 14–16 |

<!-- republic:stats -->

## Known limits

- The minds are small. Much of what citizens do comes from their instincts and the rules of their era; lifetime learning moves their habits only a few percent from what they were born with.
- The language is generated by rules, not learned from use.
- The experiment minds start at chance on the real-world questions (about 46%). Any gain will be small and slow, which is why the held-out set and the control group exist.
- The voice is a 135-million-parameter model: its letters and reflections are fluent but often generic or confused.
- Every world holds exactly 120 people: each death makes room for one birth.
- The texts are assembled from real events and templates, not written by a language model, so they read plainly.
- The eras are simplified sketches, not history.
- What you see can be up to a few minutes old: the live state is cached for 15 seconds, papers and pictures for longer.
- It runs on my home server. When that's off, the live parts of this page say so instead of showing old data as if it were live.
