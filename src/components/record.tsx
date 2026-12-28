import type { T } from "@/lib/i18n";
import { recordText } from "@/lib/record";
import type { HeldRecord } from "@/lib/trust";

/** One block for each checked repair. Filled means it held, a struck-out red one means it came back. */
export function Record({ record, t }: { record: HeldRecord; t: T }) {
  const total = record.held + record.failed;
  const shown = Math.min(total, 24);
  const back = Math.min(record.failed, Math.round((record.failed / Math.max(total, 1)) * shown) || Number(record.failed > 0));
  return (
    <div className="record">
      <div className="blocks" aria-hidden="true">
        {total === 0 ? <i className="none" /> : Array.from({ length: shown }, (_, i) => <i key={i} className={i < shown - back ? "held" : "back"} />)}
      </div>
      <p>{recordText(record, t)}</p>
    </div>
  );
}
