/**
 * Nathara HelpDesk — entry SPA statis.
 * createRoot (bukan hydrateRoot): tidak ada SSR. StrictMode aktif.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { router } from "./route-tree";
import { ToastProvider } from "./components/ToastStack";
import "./styles.css";

const rootElement = document.getElementById("root");
if (rootElement && !rootElement.innerHTML) {
  createRoot(rootElement).render(
    <StrictMode>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </StrictMode>,
  );
}
