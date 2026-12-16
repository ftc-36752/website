declare global {
  interface Window {
    // Injected by the root layout at request time (see app/layout.tsx).
    __API_URL__?: string;
  }
}

function stripTrailingSlash(url: string) {
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

/**
 * Resolve the API base URL for the current side of the app.
 *
 * - On the server (SSR) this uses `API_INTERNAL_URL`, falling back to
 *   `API_PUBLIC_URL`. Both are read at request time, not baked at build.
 * - In the browser it uses the value injected into the page by the root
 *   layout, falling back to the current origin.
 *
 * Returns an absolute URL when one is configured, otherwise an empty string so
 * callers can build a relative URL instead of throwing during prerender.
 */
export function getApiBaseUrl(): string {
  if (typeof window === "undefined") {
    const url = process.env.API_INTERNAL_URL ?? process.env.API_PUBLIC_URL;
    return url ? stripTrailingSlash(url) : "";
  }

  const injected = window.__API_URL__;
  if (injected) {
    return stripTrailingSlash(injected);
  }

  return stripTrailingSlash(window.location.origin);
}
