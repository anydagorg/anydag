---
title: ADR 6 CSV before integrations
tags: [decision]
---
**Status:** accepted.

**Context.** Customers use several accounting tools. An integration with each means separate credentials, mappings and failures.

**Decision.** Ship a documented CSV export first. Revisit direct integrations once we know which two tools matter most.

**Consequences.** Some manual importing remains, and support will get questions about spreadsheets that mangle dates, so the file's formats are written down beside the download. The column layout becomes a contract: new columns go at the end, and nothing is renamed without notice.

See [[Invoice export]] and [[Candidate review]].
