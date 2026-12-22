// One request to Claude through the Anthropic SDK, for the Claude-powered
// regulars: used by the Worker's routes (worker/src/regulars.ts) and by the
// blind model test (bin/voice-test.ts), so both make the same call.
//
// The reply is constrained to a JSON schema. Haiku answers without thinking;
// the larger models cannot switch it off, so they think at low effort. There
// are no retries: a line that does not come is simply not said.

import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';

export interface TalkCall {
  readonly model: string;
  readonly system: string;
  readonly user: string;
  readonly schema: Record<string, unknown>;
  readonly maxTokens: number;
  readonly timeoutMs: number;
}

export interface TalkResult {
  /** The parsed reply; null when the model stopped for any reason but a finished answer. */
  readonly output: unknown;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** Thrown when a call failed before anything could have been billed (the API answered with an error status). */
export class NothingBilled extends Error {}

/** `apiKey` undefined: the SDK finds its own credentials (the environment, or an `ant auth login` profile). */
export type Talk = (apiKey: string | undefined, call: TalkCall) => Promise<TalkResult>;

/** One Messages request through the Anthropic SDK. Haiku answers without thinking; the larger models cannot, so they think at low effort. */
export const anthropicTalk: Talk = async (apiKey, call) => {
  const client = new Anthropic({ ...(apiKey !== undefined ? { apiKey } : {}), maxRetries: 0, timeout: call.timeoutMs });
  try {
    const response = await client.messages.parse({
      model: call.model,
      max_tokens: call.maxTokens,
      system: call.system,
      messages: [{ role: 'user', content: call.user }],
      ...(call.model.startsWith('claude-haiku') ? { thinking: { type: 'disabled' as const } } : {}),
      output_config: { effort: 'low', format: jsonSchemaOutputFormat(call.schema as Parameters<typeof jsonSchemaOutputFormat>[0]) },
    });
    return {
      output: response.stop_reason === 'end_turn' ? (response.parsed_output ?? null) : null,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  } catch (err) {
    if (err instanceof Anthropic.APIError && typeof err.status === 'number') throw new NothingBilled(`api ${err.status}`);
    throw err;
  }
};
