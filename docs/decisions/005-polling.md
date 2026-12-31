# 5. Screens ask every four seconds

**Context.** The kitchen has to notice a new order soon, not instantly.

**Decision.** Visible tabs ask again every four seconds. No socket, no extra service and nothing to reconnect.

**Cost.** A dish can show up four seconds late, and an open tab makes about 900 requests an hour. The free plan allows 100,000 a day, so roughly 110 hours of open screens. A real restaurant with many devices would need live updates.
