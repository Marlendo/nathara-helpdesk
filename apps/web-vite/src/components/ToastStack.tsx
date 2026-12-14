/**
 * Addendum 0017 §3.4 — satu komponen toast untuk seluruh app.
 *
 * - `toast()` dipakai untuk konfirmasi sukses/gagal tanpa reload halaman.
 * - `redirectWithToast()` menyimpan pesan satu-kali di sessionStorage sebelum
 *   `window.location.assign`, sehingga toast H6 → /submitted tetap tampil
 *   setelah navigasi penuh (§6-R / §7.5). Provider membaca sekali saat mount.
 * - Auto-dismiss 4 dtk (ok) / 6 dtk (dang), antre maks 3 (tertua dibuang).
 * - role=status / role=alert, tombol tutup, animasi CSS hormati
 *   prefers-reduced-motion. NOL inline style.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastTone = "ok" | "dang";
type Item = { id: number; message: string; tone: ToastTone };

const STORAGE_KEY = "nh-toast-pending";
const MAX_ITEMS = 3;
const OK_MS = 4000;
const DANG_MS = 6000;

type ToastApi = {
  toast: (message: string, tone?: ToastTone) => void;
  redirectWithToast: (url: string, message: string, tone?: ToastTone) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

function takePending(): Item | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STORAGE_KEY);
    const parsed = JSON.parse(raw) as { message?: unknown; tone?: unknown };
    if (typeof parsed.message !== "string" || !parsed.message) return null;
    return {
      id: Date.now(),
      message: parsed.message,
      tone: parsed.tone === "dang" ? "dang" : "ok",
    };
  } catch {
    return null;
  }
}

function ToastItem({ item, dismiss }: { item: Item; dismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(
      () => dismiss(item.id),
      item.tone === "dang" ? DANG_MS : OK_MS,
    );
    return () => window.clearTimeout(timer);
  }, [item.id, item.tone, dismiss]);

  return (
    <div
      className="nh-toast"
      data-tone={item.tone}
      role={item.tone === "dang" ? "alert" : "status"}
    >
      <span className="nh-toast-msg">{item.message}</span>
      <button
        type="button"
        className="nh-toast-close"
        onClick={() => dismiss(item.id)}
        aria-label="Tutup notifikasi"
      >
        ×
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, tone: ToastTone = "ok") => {
    if (!message) return;
    const id = ++seq.current;
    setItems((prev) => [...prev, { id, message, tone }].slice(-MAX_ITEMS));
  }, []);

  const redirectWithToast = useCallback((url: string, message: string, tone: ToastTone = "ok") => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ message, tone }));
    } catch {
      /* sessionStorage tidak tersedia — toast hilang, redirect tetap jalan */
    }
    window.location.assign(url);
  }, []);

  // StrictMode: effect mount→cleanup→mount; takePending() menghapus key,
  // sehingga pemanggilan kedua tidak mengulang toast.
  useEffect(() => {
    const pending = takePending();
    if (pending) {
      seq.current += 1;
      setItems([{ ...pending, id: seq.current }]);
    }
  }, []);

  return (
    <ToastContext.Provider value={{ toast, redirectWithToast }}>
      {children}
      {items.length > 0 ? (
        <div className="nh-toast-stack" role="region" aria-label="Notifikasi">
          {items.map((item) => (
            <ToastItem key={item.id} item={item} dismiss={dismiss} />
          ))}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast harus dipakai di dalam ToastProvider");
  return ctx;
}
