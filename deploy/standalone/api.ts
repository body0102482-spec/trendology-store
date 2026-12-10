// Standalone (Hostinger VPS / Dokploy) replacement for client/src/api.ts.
// The Muse build uses @hatch/space-sdk's createActionClient; this shim
// speaks the same wire protocol to deploy/server.ts instead:
//   POST /actions  { action, args }  ->  { data }  |  { error }
// build-client.ts copies this file over src/api.ts in the standalone bundle.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiResponse<_C, _K> = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiRequest<_C, _K> = any;

async function callAction(action: string, args: unknown): Promise<unknown> {
  const response = await fetch("/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args: args ?? {} }),
  });
  const body: unknown = await response.json().catch(() => null);
  if (
    !response.ok ||
    (body !== null &&
      typeof body === "object" &&
      "error" in body &&
      (body as { error?: unknown }).error)
  ) {
    const message =
      body !== null &&
      typeof body === "object" &&
      typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : "حصلت مشكلة في الاتصال بالسيرفر — جرّب تاني.";
    throw new Error(message);
  }
  return (body as { data?: unknown } | null)?.data;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const api: any = new Proxy(
  {},
  {
    get(_target, name) {
      if (typeof name !== "string") return undefined;
      if (name === "then" || name === "catch" || name === "finally") {
        return undefined;
      }
      return (args: unknown) => callAction(name, args);
    },
  },
);
