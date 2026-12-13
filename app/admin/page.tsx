import argon2 from "argon2";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { users, providers, jobs, settings } from "@/lib/db/schema";
import { getSession } from "@/lib/auth/session";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/admin/login");

  const email = (process.env.ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
  const existing = await db.select().from(users).limit(1);
  if (!existing.length && process.env.ADMIN_PASSWORD) {
    await db.insert(users).values({ email, passwordHash: await argon2.hash(process.env.ADMIN_PASSWORD), role: "admin" });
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

  return <main className="min-h-screen px-5 py-6"><div className="mx-auto max-w-7xl"><header className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-violet-600">CaptionForge</p><h1 className="mt-1 text-3xl font-black">Admin dashboard</h1></div><a href="/" className="rounded-lg border px-4 py-2 text-sm font-bold">View site</a></header>
    <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Jobs" value={String(recentJobs.length)} /><Metric label="Minutes" value={String(recentJobs.reduce((sum, job) => sum + job.minutesProcessed, 0))}/><Metric label="Mode" value={process.env.FREE_MODE === "false" ? "Paid" : "Free"}/><Metric label="Providers" value={String(seededProviders.length)}/></section>
    <section className="mt-6 grid gap-5 lg:grid-cols-[1fr_320px]"><div className="panel p-5"><h2 className="font-black">AI providers</h2><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="p-2">Provider</th><th>Type</th><th>Model</th><th>Status</th><th>Priority</th></tr></thead><tbody>{seededProviders.map((provider) => <tr key={provider.id} className="border-t"><td className="p-2 font-semibold">{provider.name}</td><td>{provider.type}</td><td>{provider.modelName}</td><td><span className={`rounded-full px-2 py-1 text-xs ${provider.enabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{provider.enabled ? "Enabled" : "Disabled"}</span></td><td>{provider.priority}</td></tr>)}</tbody></table></div></div><aside className="panel p-5"><h2 className="font-black">Plan controls</h2><div className="mt-4 space-y-3 text-sm"><label className="flex items-center justify-between"><span>Free mode</span><input type="checkbox" defaultChecked={process.env.FREE_MODE !== "false"}/></label><label className="block">Max file duration (minutes)<input className="mt-2 w-full rounded-lg border bg-transparent p-2" defaultValue="60"/></label><label className="block">Daily jobs<input className="mt-2 w-full rounded-lg border bg-transparent p-2" defaultValue="10"/></label><label className="block">Chunk concurrency<input className="mt-2 w-full rounded-lg border bg-transparent p-2" defaultValue="1"/></label></div></aside></section>
    <section className="panel mt-5 p-5"><h2 className="font-black">Recent jobs</h2><div className="mt-3 text-sm text-slate-500">{recentJobs.length ? recentJobs.map((job) => <div key={job.id} className="border-t py-3">{job.status} • {job.providerName ?? "No provider"} • {job.minutesProcessed} min</div>) : "No jobs recorded yet. Processing activity will appear here."}</div></section>
  </div></main>;
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="panel p-4"><p className="text-xs font-bold uppercase text-slate-500">{label}</p><p className="mt-2 text-2xl font-black">{value}</p></div>; }
