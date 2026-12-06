interface CloudflareFetcher {
  fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
}

interface CloudflareWorkerEnv {
  ASSETS: CloudflareFetcher;
  ADSBAO_BACKEND: CloudflareFetcher;
}
