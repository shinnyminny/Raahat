"use client";

import { useState } from "react";

export interface RunView {
  running: boolean;
  steps: string[];
  live?: string;
  shots: { label: string; jpeg: string }[];
  error?: string;
}

export const emptyRun: RunView = { running: false, steps: [], shots: [] };

// Shows what TinyFish is doing: the live browser (agent runs) or step
// screenshots (Browser API runs), plus a step log.
export default function LiveRun({ run, title }: { run: RunView; title: string }) {
  const [shotIdx, setShotIdx] = useState<number | null>(null);
  if (!run.running && !run.steps.length && !run.error) return null;
  const shown = shotIdx ?? run.shots.length - 1;
  const shot = run.shots[shown];

  return (
    <div className="mt-5 overflow-hidden rounded-lg border border-rule bg-[#0f1530] text-slate-100">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2 text-sm">
        <span className="font-display font-semibold">{title}</span>
        <span className="text-xs text-slate-300">{run.running ? "Running on TinyFish…" : run.error ? "Stopped" : "Finished"}</span>
      </div>
      <div className="grid md:grid-cols-[1.6fr_1fr]">
        <div className="relative aspect-[16/10] bg-black/40">
          {run.live ? (
            <iframe src={run.live} title="Live view of the TinyFish browser" className="absolute inset-0 h-full w-full border-0" />
          ) : shot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`data:image/jpeg;base64,${shot.jpeg}`} alt={`Browser screenshot: ${shot.label}`} className="absolute inset-0 h-full w-full object-contain" />
          ) : (
            <div className="absolute inset-0 grid place-items-center text-sm text-slate-400">
              {run.running ? "Waiting for the browser to start…" : "No browser view"}
            </div>
          )}
          {run.shots.length > 1 && !run.live ? (
            <div className="absolute bottom-2 left-2 flex gap-1">
              {run.shots.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setShotIdx(i)}
                  className={`rounded px-2 py-0.5 text-xs ${i === shown ? "bg-white text-slate-900" : "bg-black/60 text-white"}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <ol className="max-h-72 space-y-1.5 overflow-y-auto p-4 text-sm md:max-h-none" aria-live="polite">
          {run.steps.map((s, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" aria-hidden="true" />
              <span>{s}</span>
            </li>
          ))}
          {run.error ? <li className="rounded bg-red-500/20 p-2 text-red-100">{run.error}</li> : null}
        </ol>
      </div>
    </div>
  );
}
