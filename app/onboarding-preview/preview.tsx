"use client";
import { useEffect, useState } from "react";
import { FirstTodayPreparation } from "@/components/first-today-preparation";
import { preparationStep } from "@/lib/first-today";

const samples = [
  {
    name: "Rowan Vale",
    profession: "Ranger",
    level: 80,
    crafting: [
      { discipline: "Huntsman", rating: 441 },
      { discipline: "Chef", rating: 213 },
    ],
  },
  {
    name: "Fenn",
    profession: "Mesmer",
    level: 64,
    crafting: [{ discipline: "Tailor", rating: 315 }],
  },
  { name: "Lumi Ash", profession: "Elementalist", level: 36 },
  {
    name: "Sable Reed",
    profession: "Guardian",
    level: 18,
    crafting: [{ discipline: "Jeweler", rating: 49 }],
  },
];

export default function Preview() {
  const [scenario, setScenario] = useState("Four characters");
  const [run, setRun] = useState(0);
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-50 flex justify-center gap-3 bg-panel p-2 text-sm">
        <label>
          Demo{" "}
          <select
            className="bg-ink p-1"
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
          >
            {["Four characters", "One character", "No roster", "Sync error"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button className="text-action underline" onClick={() => setRun((r) => r + 1)}>
          Replay
        </button>
      </div>
      <Sample
        key={scenario + run}
        scenario={scenario}
        retry={() => setScenario("Four characters")}
      />
    </>
  );
}

function Sample({ scenario, retry }: { scenario: string; retry: () => void }) {
  const [loaded, load] = useState(false);
  const [done, finish] = useState(false);
  const [choice, pick] = useState<string | null>(null);
  const [continued, proceed] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => load(true), 2200);
    return () => clearTimeout(id);
  }, []);
  const error = loaded && scenario === "Sync error";
  const roster =
    !loaded || error || scenario === "No roster"
      ? []
      : scenario === "One character"
        ? samples.slice(0, 1)
        : samples;
  useEffect(() => {
    if (!loaded || (scenario === "Four characters" && !choice)) return;
    const id = setTimeout(() => finish(true), 3000);
    return () => clearTimeout(id);
  }, [choice, loaded, scenario]);
  return (
    <FirstTodayPreparation
      step={continued ? "ready" : preparationStep(loaded, roster.length, choice, done)}
      roster={roster}
      selected={choice}
      progress={{ done: loaded ? 6 : 1, total: 10 }}
      error={error ? "The account refresh could not reach the server." : null}
      onPick={pick}
      onRetry={retry}
      onContinue={() => proceed(true)}
    />
  );
}
