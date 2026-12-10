// Standalone (Hostinger VPS / Dokploy) replacement for client/src/main.tsx.
// Same app, plain React Query client instead of the Muse SDK's shared one.
// build-client.ts copies this file over src/main.tsx in the standalone bundle.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: false },
  },
});

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing root element");
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <div data-generated-space-root="">
        <App />
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
