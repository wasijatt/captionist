export async function withFallback<T>(providers: Array<{ name: string; call: () => Promise<T> }>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let providerIndex = 0; providerIndex < providers.length; providerIndex++) {
    for (let retry = 0; retry < attempts; retry++) {
      try {
        return await providers[providerIndex].call();
      } catch (error) {
        lastError = error;
        if (retry + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** retry));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All providers failed");
}
