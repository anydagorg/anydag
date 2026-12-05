---
title: Document parsing
tags: [architecture]
---
An upload is stored first and read later. The request that receives the file writes the `document` row and returns at once; a worker picks it up, extracts text and proposes candidates.

A parse can be retried safely: candidates carry the document and the position they came from, and a second run replaces the first.

Files that cannot be read are marked as such with a reason the person can act on, rather than retried forever.

Why this runs outside the request is [[ADR 4 Parse documents in a worker]]. Results land in [[Candidate review]]; limits on uploads are in [[Rate limits]].
