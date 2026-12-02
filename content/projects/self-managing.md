---
title: Self-managing app
slug: self-managing
order: 1
status: Idea
tagline: "An app on its own server that fixes and updates itself with a local AI."
summary: "An idea for an app that looks after itself without sending anything to the cloud. The app would run on a local server, and a local AI model on the same machine would have one job: turning the app's errors and pending updates into tested changes. Nothing would ship without passing the tests and a trial run."
description: "An idea that may be developed: a self-hosted app whose maintenance (bug fixes and updates) is done by a local AI model on the same server, with every change tested and reversible."
draft: true
---

## Problem

A self-hosted app still needs looking after: errors have to be noticed, reproduced and fixed, and dependencies and the app itself have to be updated without breaking anything. Handing that to a cloud AI means sending the code, logs and errors off the machine and paying for every call. The question is how much of that upkeep a local model on the same server could do on its own, while every change stays tested, reviewable and reversible.

## The idea

- **Local server**: the app and everything that maintains it run on one machine. No code, logs or errors leave it.
- **Local AI, for maintenance only**: the model is not part of the app and serves no users. It is only called when something needs fixing or updating.
- **Small model, narrow job**: a local model is much weaker than a cloud one, so its job is kept small: one error or one update at a time, with the tests doing the judging.

## How it would work

1. **Error or update in**: a runtime error is captured with enough context to reproduce it, or an update becomes available.
2. **Reproduce first**: before any fix, a test is written that fails because of the bug. No failing test, no fix.
3. **Change on a branch**: the local model proposes the fix or update as a change on its own branch, never as a direct edit to the running app.
4. **Tests**: the new test and the existing suite must pass on the server.
5. **Trial run**: the change runs in a separate copy of the app before it replaces the live one.
6. **Rollback**: if the live app gets worse after the change, it goes back to the previous version.

## What it would need to prove

If it is built, the measure is simple: of the problems it is given, how many it fixes correctly, how many it fixes wrongly, and how many it cannot solve, along with how long each fix takes and how much load it puts on the server. With a local model there is no per-fix bill, so time and load are the cost.

## Open questions

- A local model is much weaker than a cloud one. Which kinds of bugs and updates are within its reach, and which are not?
- A generated test can pass for the wrong reason, and a green test run is not proof that a fix is right. How much checking is enough before a change goes live?
- How does it tell that the live app got worse after a change, quickly enough to roll back?
