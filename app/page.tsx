"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, WandSparkles, Languages, ShieldCheck } from "lucide-react";
import { savePendingUploadFile } from "@/lib/pendingUpload";

export default function Home() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const openEditorWithFile = async (file: File) => {
    await savePendingUploadFile(file);
    router.push(`/upload?name=${encodeURIComponent(file.name)}&size=${file.size}`);
  };

  return (
    <main className="min-h-screen">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
        <a href="/" data-captionist-logo className="text-xl font-bold tracking-tight">
          <span className="text-[var(--primary)]">Caption</span>ist
        </a>
      </header>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-6 pb-16 pt-12 lg:grid-cols-[1.1fr_.9fr]">
        <div>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold text-violet-700 ">
            <Languages size={14} /> Hinglish • Urdu • Hindi • Punjabi • English
          </div>
          <h1 className="max-w-3xl text-5xl font-black leading-[1.05] tracking-tight sm:text-7xl">
            Captions that speak{" "}
            <span className="grad-text">your language.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-slate-600 ">
            Upload video or audio and get accurate captions in Roman, Devanagari,
            Urdu script, or English—with local language quality built in.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 text-sm text-slate-600 ">
            <span className="feature-chip">
              <ShieldCheck size={16} /> Private processing
            </span>
            <span className="feature-chip">
              <WandSparkles size={16} /> Smart correction
            </span>
          </div>
        </div>
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) void openEditorWithFile(file);
          }}
          onClick={() => inputRef.current?.click()}
          className={`upload-card ${dragging ? "upload-card-active" : ""}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="video/*,audio/*"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void openEditorWithFile(file);
            }}
          />
          <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-violet-600 text-white shadow-lg shadow-violet-600/25">
            <UploadCloud size={30} />
          </div>
          <h2 className="text-xl font-bold">Drop a video or audio file</h2>
          <p className="mt-2 text-sm text-slate-500">
            or click to browse • MP4, MOV, MP3, WAV, M4A
          </p>
          <button
            type="button"
            className="mt-6 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white  "
          >
            Choose file
          </button>
        </div>
      </section>
      <section className="border-t px-6 py-10">
        <div className="mx-auto grid max-w-7xl gap-4 sm:grid-cols-3">
          <LanguageCard
            title="Hinglish"
            example="yaar ye video bohot mast hai"
          />
          <LanguageCard
            title="Roman Urdu"
            example="yeh video bohat zabardast hai"
          />
          <LanguageCard
            title="Urdu script"
            example="یہ ویڈیو بہت بہترین ہے"
            rtl
          />
        </div>
      </section>
    </main>
  );
}

function LanguageCard({
  title,
  example,
  rtl = false,
}: {
  title: string;
  example: string;
  rtl?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-white/60 p-5 ">
      <p className="text-xs font-bold uppercase tracking-widest text-violet-600">
        {title}
      </p>
      <p
        className="mt-3 text-lg font-medium"
        dir={rtl ? "rtl" : "ltr"}
      >{`${example}`}</p>
    </div>
  );
}
