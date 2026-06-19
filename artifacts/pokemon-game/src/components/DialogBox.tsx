import { useEffect, useState, useRef } from "react";
import { useGame } from "../context/GameContext";

interface DialogBoxProps {
  onDismiss?: () => void;
}

export default function DialogBox({ onDismiss }: DialogBoxProps) {
  const { dialogQueue, dismissDialog } = useGame();
  const [displayText, setDisplayText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentText = dialogQueue[0] || "";

  useEffect(() => {
    if (!currentText) {
      setDisplayText("");
      return;
    }
    setIsTyping(true);
    setDisplayText("");
    let i = 0;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      i++;
      setDisplayText(currentText.slice(0, i));
      if (i >= currentText.length) {
        setIsTyping(false);
        if (timerRef.current) clearInterval(timerRef.current);
      }
    }, 22);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentText]);

  const handleAdvance = () => {
    if (isTyping) {
      setDisplayText(currentText);
      setIsTyping(false);
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    dismissDialog();
    onDismiss?.();
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "z" || e.key === "Z") {
        handleAdvance();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isTyping, currentText]);

  if (!currentText) return null;

  return (
    <div
      className="dialog-box"
      onClick={handleAdvance}
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        height: "64px",
        background: "white",
        border: "3px solid #2d2d2d",
        borderRadius: "4px 4px 0 0",
        padding: "8px 16px",
        fontFamily: '"Press Start 2P", monospace',
        fontSize: "10px",
        lineHeight: "18px",
        color: "#1a1a1a",
        zIndex: 100,
        cursor: "pointer",
        userSelect: "none",
        imageRendering: "pixelated",
      }}
    >
      <span>{displayText}</span>
      {!isTyping && (
        <span
          style={{
            position: "absolute",
            bottom: "8px",
            right: "12px",
            animation: "blink 0.6s steps(1) infinite",
          }}
        >
          ▼
        </span>
      )}
    </div>
  );
}
