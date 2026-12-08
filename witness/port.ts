// The one place the PORT of the environment is read: a value from outside is refused unless it is an integer from 0 to 65535.
export function parsePort(env: Record<string, string | undefined>): number {
  const port = env.PORT ?? "8787";
  if (!/^\d+$/.test(port) || Number(port) > 65535) throw new Error(`PORT must be an integer from 0 to 65535, got ${JSON.stringify(port)}`);
  return Number(port);
}
