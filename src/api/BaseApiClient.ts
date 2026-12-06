import { fetchJson, readErrorStatus, readResponseStatus } from "./httpClient";

/**
 * Base API client providing shared bounded JSON fetch and HTTP status helpers.
 */
export abstract class BaseApiClient {
  protected readonly fetchImpl: typeof fetch;
  protected readonly baseUrl: string;

  constructor(
    baseUrl = "",
    fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.fetchImpl = fetchImpl;
  }

  protected resolveUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return `${this.baseUrl}${normalizedPath}`;
  }

  protected getJson<T = unknown>(
    path: string,
    options?: Parameters<typeof fetchJson>[2],
  ): Promise<T> {
    return fetchJson(this.fetchImpl, this.resolveUrl(path), options) as Promise<T>;
  }

  static readResponseStatus(value: unknown): number | null {
    return readResponseStatus(value);
  }

  static readErrorStatus(err: unknown): number | null {
    return readErrorStatus(err);
  }
}
