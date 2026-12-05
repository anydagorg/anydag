---
title: Overview
tags: [architecture]
---
The service keeps a team's documents and what can be pulled out of them. A person signs in to a workspace, uploads a document, and a background worker proposes candidates: facts found in it that somebody then accepts or rejects.

## Parts

- [[Workspaces and users]]
- [[Sign-in flow]] and [[Sessions]]
- [[Document parsing]] and [[Candidate review]]
- [[Invoice export]]

The four tables behind most of it are described in [[Data model]] and drawn on [[Documents and sign-in]]. Choices that were argued over are kept as decision records, starting with [[ADR 1 One relational database]]. Day to day, see [[How we work]].
