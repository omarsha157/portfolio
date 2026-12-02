---
title: Self-managing app
slug: self-managing
order: 1
status: Idea
tagline: "An app that fixes its own problems, with its own AI."
summary: "An idea for an app that looks after itself. When something breaks, the job a developer would normally do (finding the problem, understanding it and fixing it) is done by an AI running on a computer you own. Every fix is tested on a practice copy first, and can be undone on its own."
description: "An idea that may be developed: a normal app whose problems are found and fixed by an AI running on a computer you own, instead of waiting for a developer. Every fix is tested first and can be undone."
script: src/selfmanaging/page.js
draft: true
---

## The problem

Every app breaks sometimes. When it does, someone has to notice, report it, and wait for a developer to find the time to work out what went wrong and fix it. That can take hours or days, and in the meantime customers are stuck.

AI can already write fixes, but the usual way to use it means sending your code and your customers' problems to another company's servers, and paying for every request.

## See it in action

<!-- mock:flow -->

## What makes it different

- **Your app stays normal.** It's online and used like any other app. Customers don't see anything different, except that problems get fixed faster.
- **The AI is yours.** It runs on a computer in your own building, not in the cloud. Your code and your customers' data never go to another company.
- **It does a developer's job, not a guess.** It doesn't just patch things blindly. It makes the problem happen again first, so it knows exactly what's wrong, and only then writes a fix.
- **It can't break things quietly.** Every fix is tried on a practice copy and has to pass every check the app already has. If things get worse after a fix goes live, the old version goes back automatically.

## Powerful, but on your own hardware

AI you run yourself doesn't have to be second-best. With the right setup, such as an open model like DeepSeek on top-end NVIDIA H200 hardware, it can compete with the big cloud services. The trade-off is cost: instead of a bill for every request, you pay up front for a machine strong enough to run it.

## What it would need to prove

If it's built, the test is simple: of the problems it's given, how many does it fix correctly, how many does it get wrong, and how many can't it solve? And how long does each fix take compared with a person?

## Open questions

- Which problems can it handle alone, and which still need a person?
- When does owning the hardware cost less than paying a cloud AI?
- A fix can pass every check and still be wrong. How much checking is enough before it goes live?
- How quickly can it tell that a fix made things worse?
