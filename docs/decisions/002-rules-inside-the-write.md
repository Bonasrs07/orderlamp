# 2. The rule lives inside the write

**Context.** Two waiters open the same table. Two cashiers charge the same bill. Reading first and writing later leaves a gap between the two, and D1 has no interactive transactions.

**Decision.** Each of these actions is one statement whose condition is the rule, backed by unique indexes. Zero rows changed means it was refused, and only then does the code read again to explain why. A payment carries an id created by the screen, so a retry is recognized.

**Cost.** Some SQL is longer than a chain of simple calls. The tests send the requests at the same time to keep it honest.
