import type { AppRouter } from "@hornet/api";
import { environmentManager, QueryCache, QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { toast } from "sonner";

export const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext<AppRouter>();

function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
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

    if (response.status !== 401 || skipRefresh) {
      return response;
    }

    const refreshResponse = await fetch(`${trpcUrl}/auth.refresh`, {
      method: "POST",
      credentials: "include",
      headers: {
        "content-type": "application/json",
      },
      body: "{}",
    });

    if (!refreshResponse.ok) {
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
