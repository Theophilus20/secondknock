/** The daily job from the command line, for a server with its own scheduler. */
import { sweep } from "../src/lib/agents/foreman";
import { openDue } from "../src/lib/agents/second-knock";
import { memoryFor } from "../src/lib/memory";
import { open } from "./setup";

const { db, memory } = await open();
const opened = await openDue(db);
const { saved, changed } = await sweep(db, (id) => memoryFor(db, id));
console.log(`${opened} follow-ups opened, ${saved} fixes saved to memory, ${changed.length} states changed.`);
await memory.close();
await db.close();
