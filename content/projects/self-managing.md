---
title: Self-managing app
slug: self-managing
order: 1
status: Idea
tagline: "An app that fixes its own problems, using an AI on your own hardware."
summary: "An idea for an app that looks after itself. When something breaks, the job a developer would normally do (finding the problem, understanding it and fixing it) is done by an AI running on a computer you own. Every fix is tested on a separate copy of the app first, and can be rolled back automatically."
description: "An idea that may be developed: a normal app whose problems are found and fixed by an AI running on a computer you own, instead of waiting for a developer. Every fix is tested first and can be undone."
script: src/selfmanaging/page.js
draft: true
---

## The problem

Every app breaks sometimes. When it does, someone has to notice, report it, and wait for a developer to find the time to work out what went wrong and fix it. That can take hours or days, and in the meantime customers are affected.

AI can already write fixes, but the usual way to use it means sending your code and your customers' problems to another company's servers, and paying for every request.

## How it works

<!-- mock:flow -->

## What makes it different

- **The app itself is unchanged.** It is hosted and used like any other app. The only difference customers see is that problems are fixed faster.
- **The AI runs on your own hardware.** Not in the cloud. Your code and your customers' data are never sent to another company.
- **It diagnoses before it fixes.** It reproduces each problem first, so the cause is confirmed before any fix is written.
- **Every fix is verified and reversible.** Each fix is tested on a separate copy of the app and must pass every existing check. If a released fix makes things worse, the previous version is restored automatically.

## Powerful, but on your own hardware

An AI run on your own hardware need not be less capable. With the right setup, such as an open model like DeepSeek on top-end NVIDIA H200 hardware, it can compete with the big cloud services. The trade-off is cost: instead of a bill for every request, you pay up front for a machine strong enough to run it.

## What it would need to prove

If it is built, success would be measured simply: of the problems it is given, how many it fixes correctly, how many it gets wrong, how many it cannot solve, and how long each fix takes compared with a developer.

## Open questions

- Which problems can it handle alone, and which still need a person?
- When does owning the hardware cost less than paying a cloud AI?
- A fix can pass every check and still be wrong. How much checking is enough before it goes live?
- How quickly can it tell that a fix made things worse?
