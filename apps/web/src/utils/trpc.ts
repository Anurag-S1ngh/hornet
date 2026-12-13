import type { AppRouter } from "@hornet/api";
import { environmentManager, QueryCache, QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { toast } from "sonner";

export const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext<AppRouter>();

/** 4xx answers (not found, forbidden, invalid id) will not change on retry; only retry the rest. */
function isClientError(error: unknown) {
  const status = (error as { data?: { httpStatus?: unknown } } | null)?.data?.httpStatus;
  return typeof status === "number" && status >= 400 && status < 500;
}

export function isUnauthorized(error: unknown) {
  const data = (error as { data?: { code?: unknown; httpStatus?: unknown } } | null)?.data;
  return data?.code === "UNAUTHORIZED" || data?.httpStatus === 401;
}

/**
 * A batched response is 207 when some calls in it failed. An expired access token then shows up
 * as an UNAUTHORIZED entry inside the body rather than as a plain 401.
 */
export async function hasUnauthorizedEntry(response: Response) {
  if (response.status !== 207) return false;
  try {
    const body: unknown = await response.clone().json();
    const entries = Array.isArray(body) ? body : [body];
    return entries.some(
      (entry) =>
        (entry as { error?: { data?: { code?: unknown } } } | null)?.error?.data?.code ===
        "UNAUTHORIZED",
    );
  } catch {
    return false;
  }
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => !isClientError(error) && failureCount < 3,
      },
    },
    queryCache: new QueryCache({
      onError: (error, query) => {
        // signed-out users are redirected to /login by the app shell; a toast would only alarm them
        if (isUnauthorized(error)) return;
        toast.error(error.message, {
          action: {
            label: "retry",
            onClick: () => {
              query.invalidate();
            },
          },
        });
      },
    }),
  });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient() {
  if (environmentManager.isServer()) {
    return makeQueryClient();
  }

  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

let refreshing: Promise<boolean> | null = null;

export function makeTRPCClient() {
  const serverUrl = process.env.NEXT_PUBLIC_SERVER_URL!.replace(/\/$/, "");
  const trpcUrl = `${serverUrl}/trpc`;

  const authFetch: typeof fetch = async (input, init) => {
    const retryInput =
      typeof Request !== "undefined" && input instanceof Request ? input.clone() : input;

    const requestUrl =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    const response = await fetch(input, {
      ...init,
      credentials: "include",
    });

    const skipRefresh =
      requestUrl.includes("/auth.login") ||
      requestUrl.includes("/auth.signup") ||
      requestUrl.includes("/auth.refresh");

    if (skipRefresh || (response.status !== 401 && !(await hasUnauthorizedEntry(response)))) {
      return response;
    }

    // one refresh for every request that hit the expired token at the same time: the server may
    // rotate the refresh token, and a second refresh with the old one would end the session
    refreshing ??= fetch(`${trpcUrl}/auth.refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
      .then((refreshResponse) => refreshResponse.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });

    if (!(await refreshing)) {
      return response;
    }

    return fetch(retryInput, {
      ...init,
      credentials: "include",
    });
  };

  return createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url: trpcUrl,
        fetch: authFetch,
      }),
    ],
  });
}
