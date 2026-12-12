"use client";
import { useState } from "react";

export default function AdminLogin() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setError(""); const response = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }); if (response.ok) window.location.href = "/admin"; else setError((await response.json()).error ?? "Login failed"); };
  return <main className="grid min-h-screen place-items-center px-5"><form onSubmit={submit} className="panel w-full max-w-md p-6"><a href="/" className="font-bold"><span className="text-violet-600">Caption</span>Forge</a><h1 className="mt-6 text-2xl font-black">Admin sign in</h1>{error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<label className="mt-5 block text-sm font-bold">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-lg border bg-transparent p-3" required/></label><label className="mt-4 block text-sm font-bold">Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-2 w-full rounded-lg border bg-transparent p-3" required/></label><button className="mt-5 w-full rounded-lg bg-violet-600 px-4 py-3 font-bold text-white">Sign in</button></form></main>;
}
