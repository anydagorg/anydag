---
title: Candidate review
tags: [architecture]
---
A candidate is a proposal, never a fact, until a person decides. Its `status` is `pending`, `accepted` or `rejected`.

The review screen shows each candidate beside the passage it came from, so that deciding does not mean opening the file. Rejections are kept: a later parse of the same passage should not propose it again.

We measure the share accepted per document type. A falling share is the first sign that [[Document parsing]] has regressed, often after a change in a supplier's layout. See [[Data model]] and [[Invoice export]].
