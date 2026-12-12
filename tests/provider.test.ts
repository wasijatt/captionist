import { describe, expect, it, vi } from "vitest";
import { withFallback } from "../lib/providers/fallback";

describe("provider fallback", () => {
  it("falls back to the next provider", async () => {
    const failed = vi.fn().mockRejectedValue(new Error("429"));
    const healthy = vi.fn().mockResolvedValue("ok");
    await expect(withFallback([{ name: "primary", call: failed }, { name: "secondary", call: healthy }], 1)).resolves.toBe("ok");
    expect(healthy).toHaveBeenCalledOnce();
  });
});
