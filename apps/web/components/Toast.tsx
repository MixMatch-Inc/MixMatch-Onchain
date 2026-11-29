"use client";
import { createContext, useCallback, useContext, useRef, useState } from "react";

const Ctx = createContext<(msg: string, tone?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [t, set] = useState<{ msg: string; tone: "ok" | "err" } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((msg: string, tone: "ok" | "err" = "ok") => { set({ msg, tone }); clearTimeout(timer.current); timer.current = setTimeout(() => set(null), 4200); }, []);
  return (<Ctx.Provider value={show}>{children}<div className="toast-region" role="status" aria-live="polite">{t && <div className={`toast ${t.tone}`}>{t.msg}</div>}</div></Ctx.Provider>);
}
