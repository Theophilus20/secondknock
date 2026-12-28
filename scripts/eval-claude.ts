import Anthropic from "@anthropic-ai/sdk";
import type { Fault, Ticket } from "./eval";

export interface Offer { action: string; fault: string; trusted: boolean }

export interface Evidence {
  /** The best note left, once the causes already ruled out are dropped. */
  next(ruledOut: Set<string>): Offer | null;
  avoid: Offer[];
  /** What a model is shown. */
  text: string;
}

export type Chooser = (job: {
  arm: string;
  ticket: Ticket;
  fault: Fault;
  evidence: Evidence;
  menu: Record<string, string>;
  order: (label: string) => number;
  fallback: (not: Set<string>) => string;
}) => Promise<{ action: string; followed: string | null; steps: number; inputTokens: number; outputTokens: number; ms: number }>;

const SYSTEM = `You are a repair technician choosing one repair from a fixed list. You can run bench checks to learn more, and in some jobs you can search notes from past repairs. Choose the repair most likely to last, using as few steps as you reasonably can. Finish by calling choose_repair once.`;

/** The same job, tools and list for every arm. Only the memory search differs. */
export function claudeChooser(): Chooser {
  const client = new Anthropic({ timeout: 60_000 });
  const model = process.env.SECONDKNOCK_MODEL || "claude-opus-5-6";
  return async ({ arm, ticket, fault, evidence, menu, order, fallback }) => {
    const started = Date.now();
    const ids = Object.keys(menu).sort((a, b) => order(a) - order(b));
    const noInput = { type: "object" as const, properties: {}, required: [], additionalProperties: false };
    const tools: Anthropic.Beta.BetaTool[] = [
      { name: "run_next_check", description: "Run the next bench check for this device and read the result.", strict: true, input_schema: noInput },
      {
        name: "choose_repair",
        description: "Finish by choosing one repair.",
        strict: true,
        input_schema: { type: "object", properties: { repair: { type: "string", enum: ids } }, required: ["repair"], additionalProperties: false },
      },
    ];
    if (arm !== "none") {
      tools.unshift({ name: "search_past_repairs", description: "Search notes from past repairs for this fault.", strict: true, input_schema: noInput });
    }
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      { role: "user", content: `Device: ${fault.brand} ${fault.model}\nCustomer says: ${ticket.text}\n\nRepairs:\n${ids.map((id) => `${id}: ${menu[id]}`).join("\n")}` },
    ];
    let steps = 0, inputTokens = 0, outputTokens = 0, checks = 0;
    const end = (action: string) => ({ action, followed: null, steps, inputTokens, outputTokens, ms: Date.now() - started });
    for (let turn = 0; turn < 10; turn++) {
      const reply = await client.beta.messages.create({
        model, max_tokens: 16000, system: SYSTEM, tools, messages,
        tool_choice: { type: "auto", disable_parallel_tool_use: true },
        output_config: { effort: "medium" },
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      } as Anthropic.Beta.MessageCreateParamsNonStreaming);
      inputTokens += reply.usage.input_tokens;
      outputTokens += reply.usage.output_tokens;
      if (reply.stop_reason !== "tool_use") break;
      const call = reply.content.find((b) => b.type === "tool_use")!;
      steps++;
      if (call.name === "choose_repair") return end((call.input as { repair: string }).repair);
      messages.push({ role: "assistant", content: reply.content });
      let content = evidence.text;
      if (call.name === "run_next_check") {
        checks++;
        content = checks === fault.checks ? fault.finding : checks > fault.checks ? "No more checks to run." : "Reads normal.";
      }
      messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: call.id, content }] });
    }
    return end(fallback(new Set()));
  };
}
