// A time limit on work that cannot be stopped from outside: a step of a journey, a DNS lookup, a TLS handshake.

/** The error a time-out gives: its code, like a system error's, is all a message says about it. */
export const timedOut = (): Error => Object.assign(new Error("timed out"), { code: "ETIMEDOUT" });

/** The result of `work`, or an ETIMEDOUT error once timeoutMs has passed. The timer is cleared whichever comes first; `work` itself is abandoned, not stopped. */
export function within<T>(timeoutMs: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(timedOut()), timeoutMs); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
