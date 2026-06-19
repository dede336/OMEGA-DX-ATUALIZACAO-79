import { useEffect } from "react";
import { GameProvider, useGame } from "./context/GameContext";
import OverworldScene from "./scenes/OverworldScene";
import MenuScene from "./scenes/MenuScene";
import EditorScene from "./scenes/EditorScene";

function GameRoot() {
  const { scene, transition } = useGame();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", handler, { passive: false });
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div style={{
      width: "100vw", height: "100dvh", overflow: "hidden",
      background: "#000", display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <div style={{
        position: "relative", width: "100%", height: "100%",
        maxWidth: "640px", maxHeight: "100dvh", overflow: "hidden",
        opacity: transition ? 0 : 1, transition: "opacity 0.3s",
        boxShadow: "0 0 40px rgba(0,0,0,0.8)",
      }}>
        {(scene === "overworld" || scene === "menu") && <OverworldScene />}
        {scene === "menu" && (
          <div style={{ position: "absolute", inset: 0, zIndex: 50 }}>
            <MenuScene />
          </div>
        )}
        {scene === "editor" && <EditorScene />}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <GameProvider>
      <GameRoot />
    </GameProvider>
  );
}
