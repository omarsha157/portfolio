---
title: Self-managing app
slug: self-managing
order: 1
status: Idea
tagline: "An app whose bugs are found and fixed by a local AI instead of a developer."
summary: "An idea for an app that looks after itself. The app is a normal app, hosted and used like any other. The work a developer would normally do when it breaks, finding the bug, reproducing it and fixing it, is handed to an AI model running on a local server. Nothing would ship without passing the tests and a trial run."
description: "An idea that may be developed: a normal app whose bugs and errors are found and fixed by an AI model on a local server, doing the work a developer normally does, with every change tested and reversible."
draft: true
---

## Problem

When an app breaks, a developer has to notice the error, work out how to reproduce it, write a fix and ship it safely. Handing that to a cloud AI means sending the code and its errors to someone else's servers and paying for every call. The question is how much of that developer work an AI model on my own local server could take over, while every change stays tested, reviewable and reversible.

## The idea

- **A normal app**: the app itself is hosted and used like any other app. Nothing about it changes for its users.
- **A local AI server**: a separate server of my own runs the AI model. Its only job is the maintenance a developer would do: finding bugs and errors in the app and fixing them.
- **Small model, narrow job**: a local model is much weaker than a cloud one, so its job is kept small: one bug at a time, with the tests doing the judging.

## How it would work

1. **Error in**: when the app hits a bug or error, it is captured with enough context to reproduce it and sent to the local AI server.
2. **Reproduce first**: before any fix, a test is written that fails because of the bug. No failing test, no fix.
3. **Change on a branch**: the local model proposes the fix as a change on its own branch, never as a direct edit to the running app.
4. **Tests**: the new test and the existing suite must pass.
5. **Trial run**: the fixed version runs as a separate copy of the app before it replaces the live one.
6. **Rollback**: if the live app gets worse after the fix, it goes back to the previous version.

## What it would need to prove

If it is built, the measure is simple: of the bugs it is given, how many it fixes correctly, how many it fixes wrongly, and how many it cannot solve, along with how long each fix takes. With a local model there is no per-fix bill, so time and the local server's load are the cost.

## Open questions

- A local model is much weaker than a cloud one. Which kinds of bugs are within its reach, and which still need a developer?
- A generated test can pass for the wrong reason, and a green test run is not proof that a fix is right. How much checking is enough before a fix goes live?
- How does it tell that the live app got worse after a fix, quickly enough to roll back?
