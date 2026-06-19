import React, { useState } from "react";
import { useGame } from "../context/GameContext";

function SaveView({ onClose }: { onClose: () => void }) {
  const { player } = useGame();
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    try {
      localStorage.setItem("game_save", JSON.stringify({
        name: player.name, gender: player.gender,
        x: player.x, y: player.y, mapId: player.mapId,
        money: player.money, badges: player.badges, steps: player.steps,
        bag: player.bag, timestamp: Date.now(),
      }));
      setSaved(true);
    } catch (_) {}
  };

  return (
    <div style={{ padding: 12 }}>
      <div style={heading}>SAVE</div>
      <div style={{ fontFamily: '"Press Start 2P", monospace', fontSize: 8, lineHeight: "22px", color: "#444", marginBottom: 12 }}>
        <div>{player.name}</div>
        <div style={{ color: "#666" }}>Mapa: {player.mapId.replace("MAP_","").replace(/_/g," ")}</div>
        <div style={{ color: "#666" }}>Dinheiro: ♦{player.money}</div>
        <div style={{ color: "#666" }}>Passos: {player.steps}</div>
        <div style={{ color: "#666" }}>Insígnias: {player.badges}</div>
      </div>
      {saved
        ? <div style={{ fontFamily: '"Press Start 2P", monospace', fontSize: 9, color: "#48a848", marginBottom: 12, padding: 8, background: "#e8f8e8", border: "2px solid #48a848", borderRadius: 4, textAlign: "center" }}>Jogo salvo!</div>
        : <button onClick={handleSave} style={btnGreen}>SALVAR JOGO</button>
      }
      <button onClick={onClose} style={{ ...btnGray, marginTop: 8, width: "100%" }}>FECHAR</button>
    </div>
  );
}

function StatsView() {
  const { player } = useGame();
  return (
    <div style={{ padding: 12 }}>
      <div style={heading}>STATUS</div>
      {[
        ["Jogador", player.name],
        ["Local", player.mapId.replace("MAP_","").replace(/_/g," ")],
        ["Dinheiro", `♦${player.money}`],
        ["Passos", String(player.steps)],
        ["Insígnias", `${player.badges}/8`],
      ].map(([k, v]) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", fontFamily: '"Press Start 2P", monospace', fontSize: 8, padding: "6px 0", borderBottom: "1px solid #eee", color: "#444" }}>
          <span style={{ color: "#888" }}>{k}</span><span>{v}</span>
        </div>
      ))}
    </div>
  );
}

export default function MenuScene() {
  const { setScene, player } = useGame();
  const [tab, setTab] = useState<"stats" | "save">("stats");

  return (
    <div style={{ width: "100%", height: "100%", background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: '"Press Start 2P", monospace' }}>
      <div style={{ background: "#f8f8f0", border: "4px solid #2d2d2d", borderRadius: 8, width: "min(340px,90vw)", maxHeight: "90vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }}>
        {/* Header */}
        <div style={{ background: "#2d2d2d", padding: "8px 12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 10, color: "white" }}>{player.name}</span>
          <div style={{ display: "flex", gap: 4 }}>
            {(["stats","save"] as const).map(t => (
              <button key={t} onClick={() => setTab(t)} style={{ fontFamily: '"Press Start 2P", monospace', fontSize: 7, padding: "4px 8px", background: tab === t ? "#48a848" : "#555", color: "white", border: "none", borderRadius: 3, cursor: "pointer" }}>
                {t === "stats" ? "STATUS" : "SALVAR"}
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto" }}>
          {tab === "stats" && <StatsView />}
          {tab === "save" && <SaveView onClose={() => setTab("stats")} />}
        </div>

        {/* Footer */}
        <div style={{ padding: "8px 12px", borderTop: "2px solid #e0e0e0", display: "flex", gap: 8 }}>
          <button onClick={() => setScene("editor")} style={{ ...btnEditor, flex: 1 }}>🗺 EDITOR</button>
          <button onClick={() => setScene("overworld")} style={{ ...btnClose, flex: 1 }}>✕ FECHAR</button>
        </div>
      </div>
    </div>
  );
}

const heading: React.CSSProperties = { fontFamily: '"Press Start 2P", monospace', fontSize: 10, marginBottom: 12, color: "#2d2d2d" };
const btnGreen: React.CSSProperties = { fontFamily: '"Press Start 2P", monospace', fontSize: 9, padding: "10px 20px", background: "#48a848", color: "white", border: "2px solid #2d7a2d", borderRadius: 4, cursor: "pointer", width: "100%", marginBottom: 8 };
const btnGray: React.CSSProperties = { fontFamily: '"Press Start 2P", monospace', fontSize: 8, padding: "8px 16px", background: "#888", color: "white", border: "2px solid #555", borderRadius: 4, cursor: "pointer" };
const btnEditor: React.CSSProperties = { fontFamily: '"Press Start 2P", monospace', fontSize: 8, padding: 10, background: "#2a4a8a", color: "white", border: "2px solid #1a2a6a", borderRadius: 4, cursor: "pointer" };
const btnClose: React.CSSProperties = { fontFamily: '"Press Start 2P", monospace', fontSize: 8, padding: 10, background: "#e04020", color: "white", border: "2px solid #a02000", borderRadius: 4, cursor: "pointer" };
