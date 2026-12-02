import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 3,
      retryDelay: (n) => Math.min(10_000, 1000 * 2 ** n) * (0.75 + Math.random() * 0.5), // backoff with jitter
      refetchOnWindowFocus: false,
    },
  },
});
