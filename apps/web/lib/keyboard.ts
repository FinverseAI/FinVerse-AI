/**
 * Keyboard-first operation (revamp item 93): / focuses search, ⌘K/Ctrl+K
 * opens the palette, g then d/m/a jumps to Dashboard/Market/Ask AI,
 * Esc closes overlays, ? opens the shortcut sheet. No keyboard traps:
 * handlers ignore keystrokes typed into inputs, except Esc and ⌘K.
 */
import { useEffect } from "react";

export type ShortcutHandlers = {
  onPalette?: () => void;
  onSearch?: () => void;
  onGoDashboard?: () => void;
  onGoMarket?: () => void;
  onGoAi?: () => void;
  onEscape?: () => void;
  onHelp?: () => void;
};

function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    element.isContentEditable
  );
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    let pendingG = false;
    let gTimer: ReturnType<typeof setTimeout> | undefined;
    function armG() {
      pendingG = true;
      clearTimeout(gTimer);
      gTimer = setTimeout(() => {
        pendingG = false;
      }, 1200);
    }
    function onKeyDown(event: KeyboardEvent) {
      const typing = isTyping(event.target);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        handlers.onPalette?.();
        return;
      }
      if (event.key === "Escape") {
        pendingG = false;
        handlers.onEscape?.();
        return;
      }
      if (typing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "/") {
        event.preventDefault();
        handlers.onSearch?.();
        return;
      }
      if (event.key === "?") {
        handlers.onHelp?.();
        return;
      }
      if (pendingG) {
        pendingG = false;
        clearTimeout(gTimer);
        if (event.key === "d") handlers.onGoDashboard?.();
        else if (event.key === "m") handlers.onGoMarket?.();
        else if (event.key === "a") handlers.onGoAi?.();
        return;
      }
      if (event.key === "g") armG();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      clearTimeout(gTimer);
    };
    // Handlers are stable callbacks from the shell; re-binding on change
    // keeps the latest closures without a stale-handler bug.
  }, [handlers]);
}

export const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: "⌘K / Ctrl+K", action: "Open command palette" },
  { keys: "/", action: "Focus search" },
  { keys: "g then d", action: "Go to Dashboard" },
  { keys: "g then m", action: "Go to Market" },
  { keys: "g then a", action: "Go to Ask FinVerse" },
  { keys: "Esc", action: "Close dialog, drawer or palette" },
  { keys: "?", action: "Show this shortcut list" },
];
