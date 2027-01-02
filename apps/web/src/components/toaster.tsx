"use client";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { t } from "@orbit/core/i18n";
import { Toast, ToastAction, ToastClose, ToastProvider, ToastTitle, ToastViewport } from "@orbit/ui";

export type ToastInput = { title: string; tone?: "default" | "danger"; action?: { label: string; onClick: () => void } };
type Item = ToastInput & { id: number };

const ToastContext = createContext<(toast: ToastInput) => void>(() => {});

/** Shows a toast. Toasts with an action (undo) stay longer. */
export const useToast = () => useContext(ToastContext);

let nextId = 0;

export function Toaster({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const show = useCallback((toast: ToastInput) => setItems((xs) => [...xs, { ...toast, id: ++nextId }]), []);
  const drop = (id: number) => setItems((xs) => xs.filter((x) => x.id !== id));
  return (
    <ToastContext.Provider value={show}>
      <ToastProvider label={t("common.notifications")} swipeDirection="right">
        {children}
        {items.map((x) => (
          <Toast key={x.id} tone={x.tone} duration={x.action ? 10_000 : 5_000} onOpenChange={(open) => !open && drop(x.id)}>
            <ToastTitle>{x.title}</ToastTitle>
            {x.action && (
              <ToastAction
                altText={x.action.label}
                onClick={x.action.onClick}
                className="rounded-(--radius-sm) border border-border-strong px-2 py-0.5 text-sm font-medium hover:bg-surface-2"
              >
                {x.action.label}
              </ToastAction>
            )}
            <ToastClose aria-label={t("common.dismiss")} />
          </Toast>
        ))}
        <ToastViewport />
      </ToastProvider>
    </ToastContext.Provider>
  );
}
