---
title: Invoice export
tags: [architecture]
---
Owners want accepted invoice candidates in their accounting tool. The first version is a CSV file for a date range, one row per invoice, with the supplier, number, date, currency and total.

Open points:

- Amounts are exported as strings with a dot, never as floating-point numbers.
- A row with a rejected total is left out, and the file says how many were.
- Large ranges are built in the background and offered as a download.

The format choice is [[ADR 6 CSV before integrations]]. It reads from [[Candidate review]] and will run on the same worker as [[Document parsing]].
