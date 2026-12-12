"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("captionforge-theme", next ? "dark" : "light");
    setDark(next);
  };
  return <button type="button" onClick={toggle} aria-label="Toggle dark mode" className="rounded-full border p-2">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>;
}
