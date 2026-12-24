"use client";
import { useEffect, useState } from "react";
import { t } from "@orbit/core/i18n";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@orbit/ui";
import { switchOrgAction } from "@/app/(app)/actions";

const STORAGE_KEY = "orbit-active-org";

function announceOrg(tenantId: string) {
  try {
    localStorage.setItem(STORAGE_KEY, tenantId);
  } catch {
    // storage blocked: tabs cannot tell each other
  }
}

function announcedOrg(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Tells the other tabs before the session changes, so they know even if this tab is closed during the switch. */
export function switchOrg(tenantId: string): Promise<void> {
  announceOrg(tenantId);
  return switchOrgAction(tenantId);
}

/**
 * All tabs share one session, so after a switch elsewhere this page would save into an organization it does not show.
 * Blocks the page while that is the case. What was typed stays: switching back closes the dialog.
 */
export function StaleOrgDialog({ tenantId, orgName }: { tenantId: string; orgName: string }) {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    announceOrg(tenantId); // login and invitations change the organization too
    const check = () => {
      const announced = announcedOrg();
      setStale(announced !== null && announced !== tenantId);
    };
    window.addEventListener("storage", check);
    // A frozen tab or a page restored by the browser may have missed the storage event.
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("storage", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [tenantId]);
  return (
    <Dialog open={stale}>
      {/* No close button: the page must not be used until it shows the active organization. */}
      <DialogContent className="[&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t("shell.staleOrg.title")}</DialogTitle>
          <DialogDescription>{t("shell.staleOrg.body", { name: orgName })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={() => window.location.reload()}>{t("shell.staleOrg.reload")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
