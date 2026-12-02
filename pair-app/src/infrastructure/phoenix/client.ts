import { createPhoenixClient } from "@ellipsis-labs/rise";

/** One Phoenix SDK client per app. Exchange metadata loads once and is retried if it fails. */
export function createPhoenixGateway(rpcUrl: string) {
  const client = createPhoenixClient({ rpcUrl, exchangeMetadata: { stream: false } });
  let ready: Promise<unknown> | null = null;
  return {
    client,
    ready: () => (ready ??= client.exchange.ready().catch((e: unknown) => { ready = null; throw e; })),
    dispose: () => client.dispose(),
  };
}
export type PhoenixGateway = ReturnType<typeof createPhoenixGateway>;
