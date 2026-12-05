---
title: Autumn release
kind: project
state: active
target: 2026-11-27
milestones:
  - Sessions moved, 2026-11-19
  - Invoice export out, 2026-11-27
tags: [release]
---
Customers can take their accepted invoices into their own accounting tool, and pruning old sessions no longer slows sign-in down.

Two things have to be true before it ships. The new sessions table is the only one being read ([[Sessions table migration]]), and a date range of invoices downloads as a file somebody can open without fixing it by hand ([[Invoice export]]).

Out of this release: direct connections to accounting tools, for the reasons in [[ADR 6 CSV before integrations]].
