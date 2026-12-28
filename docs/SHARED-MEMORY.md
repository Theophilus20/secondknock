# Best use of shared memory

Most shared memory fills up with whatever people tried. For repair work that is a problem, because the popular fix is often the one that brings the customer back a week later.

In Secondknock a memory has to earn its place. A technician's fix starts private. After 14 days the customer or the technician says whether it held. If it did, a second person reads the exact text and approves it, and only then does the app call `memory_promote`. From that moment every technician is offered it, with its record beside it: "Held 9 of 11 times, checked after 14 days".

Trust also runs backwards. Meko can't take a shared memory back, so each memory carries a reference that ties it to its follow-ups in Postgres. If a shared fix starts coming back, it drops from advice to warning on the next search, for everyone, and nothing has to be deleted.

The same join protects the pool from memories nobody checked. Meko learns from conversations by itself, and those notes have no outcome. Secondknock shows them as rejected, with the reason, under "Why this advice?".
