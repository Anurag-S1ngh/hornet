"use client";

import { Toaster } from "@hornet/ui/components/sonner";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { getQueryClient, makeTRPCClient, TRPCProvider } from "@/utils/trpc";

import { ThemeProvider } from "./theme-provider";

export default function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  const [trpcClient] = useState(makeTRPCClient);
  // The signed-in app is dark; the landing and auth pages stay light.
  const pathname = usePathname();
  const inApp = /^\/(dashboard|settings|w|p)(\/|$)/.test(pathname);
  const theme = inApp ? "dark" : "light";

  return (
    <ThemeProvider attribute="class" forcedTheme={theme} enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
          {children}
        </TRPCProvider>
        <ReactQueryDevtools />
      </QueryClientProvider>
      <Toaster theme={theme} richColors />
    </ThemeProvider>
  );
}
