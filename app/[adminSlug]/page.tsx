import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { jobs, providers, settings, users } from "@/lib/db/schema";
import argon2 from "argon2";
import Toggle from "@/components/Toggle";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function SecretAdminPage({
  params,
}: {
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  if (!process.env.ADMIN_ROUTE_SLUG || adminSlug !== process.env.ADMIN_ROUTE_SLUG) notFound();

  const session = await getSession();
  if (!session) notFound();

  const email = (process.env.ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
  const existing = await db.select().from(users).limit(1);
  if (!existing.length && process.env.ADMIN_PASSWORD) {
    await db.insert(users).values({
      email,
      passwordHash: await argon2.hash(process.env.ADMIN_PASSWORD),
      role: "admin",
    });
  }

  const providerRows = await db.select().from(providers);
  if (!providerRows.length) {
    await db.insert(providers).values([
      { name: "Groq Speech", type: "speech-to-text", kind: "groq", baseUrl: "https://api.groq.com/openai/v1", modelName: process.env.GROQ_STT_MODEL ?? "whisper-large-v3-turbo", priority: 100, enabled: true },
      { name: "Groq GPT OSS 120B", type: "llm", kind: "groq", baseUrl: "https://api.groq.com/openai/v1", modelName: process.env.GROQ_LLM_MODEL ?? "openai/gpt-oss-120b", priority: 100, enabled: true },
    ]);
  }

  const recentJobs = await db.select().from(jobs).orderBy(jobs.id).limit(20);
  const settingRows = await db.select().from(settings);
  const seededProviders = await db.select().from(providers);

  return (
    <main className="min-h-screen px-5 py-6">
      <div className="mx-auto max-w-7xl">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--primary)]">Captionist</p>
            <h1 className="mt-1 text-3xl font-black">Admin dashboard</h1>
          </div>
        </header>
        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Jobs" value={String(recentJobs.length)} />
          <Metric label="Minutes" value={String(recentJobs.reduce((sum, job) => sum + job.minutesProcessed, 0))} />
          <Metric label="Mode" value={process.env.FREE_MODE === "false" ? "Paid" : "Free"} />
          <Metric label="Providers" value={String(seededProviders.length)} />
        </section>
        <section className="mt-6 grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="panel p-5">
            <h2 className="font-black">AI providers</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-[var(--muted)]">
                  <tr><th className="p-2">Provider</th><th>Type</th><th>Model</th><th>Status</th><th>Priority</th></tr>
                </thead>
                <tbody>
                  {seededProviders.map((provider) => (
                    <tr key={provider.id} className="border-t border-[var(--border)]">
                      <td className="p-2 font-semibold">{provider.name}</td><td>{provider.type}</td><td>{provider.modelName}</td>
                      <td><span className={`rounded-full px-2 py-1 text-xs ${provider.enabled ? "bg-[var(--soft-accent)] text-[var(--success)]" : "bg-[var(--surface-2)] text-[var(--muted)]"}`}>{provider.enabled ? "Enabled" : "Disabled"}</span></td>
                      <td>{provider.priority}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <aside className="panel p-5">
            <h2 className="font-black">Plan controls</h2>
            <div className="mt-4 space-y-3 text-sm">
              <Toggle checked={process.env.FREE_MODE !== "false"} onChange={() => undefined} label="Free mode" />
              <label className="block">Max file duration (minutes)<input className="mt-2 w-full rounded-lg border border-[var(--border)] bg-transparent p-2" defaultValue="60" /></label>
              <label className="block">Daily jobs<input className="mt-2 w-full rounded-lg border border-[var(--border)] bg-transparent p-2" defaultValue="10" /></label>
              <label className="block">Chunk concurrency<input className="mt-2 w-full rounded-lg border border-[var(--border)] bg-transparent p-2" defaultValue="1" /></label>
            </div>
          </aside>
        </section>
        <section className="panel mt-5 p-5">
          <h2 className="font-black">Recent jobs</h2>
          <div className="mt-3 text-sm text-[var(--muted)]">
            {recentJobs.length ? recentJobs.map((job) => <div key={job.id} className="border-t border-[var(--border)] py-3">{job.status} • {job.providerName ?? "No provider"} • {job.minutesProcessed} min</div>) : "No jobs recorded yet."}
          </div>
          {settingRows.length === 0 && null}
        </section>
      </div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="panel p-4"><p className="text-xs font-bold uppercase text-[var(--muted)]">{label}</p><p className="mt-2 text-2xl font-black">{value}</p></div>;
}
