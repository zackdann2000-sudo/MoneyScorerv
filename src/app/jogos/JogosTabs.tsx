"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import GamesBoard, { type ListaInicial } from "@/components/flash/GamesBoard";
import ScreenerPanel from "@/components/ScreenerPanel";

/* Duas abas na mesma rota: a lista do dia e o Screener. A âncora da Home aponta
   para /jogos?aba=screener, então a URL manda no estado inicial.

   Este é o único pedaço de /jogos que é cliente de verdade — o resto da página
   (e o HTML da lista) já vem do servidor. */
export default function JogosTabs({ initial }: { initial: ListaInicial | null }) {
  const sp = useSearchParams();
  const [aba, setAba] = useState<"jogos" | "screener">(sp.get("aba") === "screener" ? "screener" : "jogos");

  return (
    <>
      <div className="mb-3 flex gap-1.5">
        {(
          [
            ["jogos", "Jogos"],
            ["screener", "🔎 Screener"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setAba(id)}
            aria-current={aba === id ? "page" : undefined}
            className={`h-9 flex-1 rounded-xl border text-[11px] font-extrabold transition-colors ${aba === id ? "border-acc bg-acc text-black" : "border-line bg-panel text-mut"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {aba === "jogos" ? <GamesBoard mode="all" initial={initial} /> : <ScreenerPanel />}
    </>
  );
}
