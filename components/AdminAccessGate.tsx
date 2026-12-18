"use client";

import { useEffect, useRef, useState } from "react";

export default function AdminAccessGate() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const logoClicks = useRef<{ count: number; at: number }>({ count: 0, at: 0 });

  useEffect(() => {
    const onLogoClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest("[data-captionist-logo]")) return;
      const now = Date.now();
      if (now - logoClicks.current.at > 3000) {
        logoClicks.current = { count: 1, at: now };
      } else {
        logoClicks.current = { count: logoClicks.current.count + 1, at: now };
      }
      if (logoClicks.current.count >= 7) {
        logoClicks.current = { count: 0, at: 0 };
        setOpen(true);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.altKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setOpen(true);
      }
    };

    document.addEventListener("click", onLogoClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onLogoClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": "admin-access",
        },
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error ?? "Access denied");
        return;
      }
      window.location.assign(body.redirect);
    } catch {
      setError("Access denied");
    }
  };

  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Admin access" className="fixed inset-0 z-[100] grid place-items-center bg-black/35 p-4 backdrop-blur-sm">
      <form onSubmit={submit} className="panel w-full max-w-sm p-5">
        <h2 className="text-lg font-black">Access</h2>
        {error && <p className="mt-3 rounded-lg bg-[var(--soft-accent)] p-2 text-xs text-[var(--danger)]">{error}</p>}
        <label className="mt-4 block text-xs font-bold">
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-1.5 w-full rounded-lg border border-[var(--border)] p-2.5" />
        </label>
        <label className="mt-3 block text-xs font-bold">
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} className="mt-1.5 w-full rounded-lg border border-[var(--border)] p-2.5" />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">Cancel</button>
          <button type="submit" className="rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-bold text-white">Continue</button>
        </div>
      </form>
    </div>
  );
}
