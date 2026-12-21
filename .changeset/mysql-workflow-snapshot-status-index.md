---
'@mastra/mysql': patch
---

MySQL now indexes workflow snapshot status, so recovery can list running and waiting runs without scanning every stored snapshot.
