const isProduction = typeof window !== "undefined" && !import.meta.env.DEV;

export const logger = {
  error: (message: string, error?: unknown) => {
    if (!isProduction) {
      console.error(message, error);
    }
    // Production: send to monitoring service (Sentry-ready)
    if (isProduction && typeof window !== "undefined") {
      const w = window as unknown as { Sentry?: { captureException: (e: unknown, ctx?: unknown) => void } };
      if (w.Sentry && error instanceof Error) {
        w.Sentry.captureException(error, { extra: { message } });
      }
    }
  },
  warn: (message: string, data?: unknown) => {
    if (!isProduction) {
      console.warn(message, data);
    }
  },
  info: (message: string, data?: unknown) => {
    if (!isProduction) {
      console.log(message, data);
    }
  },
};

// Global error boundary for uncaught errors
if (typeof window !== "undefined" && isProduction) {
  window.addEventListener("error", (event) => {
    const w = window as unknown as { Sentry?: { captureException: (e: unknown) => void } };
    if (w.Sentry) {
      w.Sentry.captureException(event.error);
    }
  });

  window.addEventListener("unhandledrejection", (event) => {
    const w = window as unknown as { Sentry?: { captureException: (e: unknown) => void } };
    if (w.Sentry) {
      w.Sentry.captureException(event.reason);
    }
  });
}
