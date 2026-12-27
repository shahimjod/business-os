"use client";
import { useEffect, useMemo, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { t } from "@orbit/core/i18n";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@orbit/ui";
import { switchOrgAction } from "@/app/(app)/actions";
import type { ShownOrg } from "./shown-org";

const STORAGE_KEY = "orbit-active-org";
const SWITCHING = "switching"; // matches no organization, so every other tab waits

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

/** Blocks the other tabs before the session changes; the shell that shows the result announces the organization. */
export async function switchOrg(tenantId: string): Promise<void> {
  announceOrg(SWITCHING);
  try {
    await switchOrgAction(tenantId);
  } catch (e) {
    unstable_rethrow(e); // the redirect of a successful switch
    window.location.reload(); // failed, or the answer was lost: show and announce what the session says
  }
}

/**
 * All tabs share one session: `stale` while this page shows another organization than the one it would save into,
 * because another tab said so or because the server refused a write (`org.refuse`).
 */
export function useStaleOrg(tenantId: string): { stale: boolean; outdated: boolean; org: ShownOrg } {
  const router = useRouter();
  const [stale, setStale] = useState(false);
  const [refused, setRefused] = useState<{ org: ShownOrg; outdated?: boolean }>();
  // A new object per organization: a late refusal of the one shown before does not block this one.
  const org = useMemo(() => {
    const shown: ShownOrg = { tenantId, refuse: (outdated) => setRefused({ org: shown, outdated }) };
    return shown;
  }, [tenantId]);
  useEffect(() => {
    const before = announcedOrg();
    announceOrg(tenantId); // login and invitations change the organization too
    // Two pages disagree: this one may have been loading during a switch, so ask the server again.
    if (before !== null && before !== SWITCHING && before !== tenantId) router.refresh();
    const check = () => {
      const announced = announcedOrg();
      setStale(announced !== null && announced !== tenantId);
    };
    // Only a switch back in another tab releases a page the server refused.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return; // null: everything was cleared
      check();
      if (announcedOrg() === tenantId) setRefused(undefined);
    };
    check();
    window.addEventListener("storage", onStorage);
    // A frozen tab or a page restored by the browser may have missed the storage event.
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [tenantId, router]);
  const mine = refused?.org === org ? refused : undefined;
  return { stale: stale || !!mine, outdated: !!mine?.outdated, org };
}

/** Blocks a stale page. What was typed stays: switching back closes the dialog. */
export function StaleOrgDialog({ open, orgName, outdated }: { open: boolean; orgName: string; outdated: boolean }) {
  return (
    <Dialog open={open}>
      {/* No close button: the page must not be used until it shows the active organization. */}
      <DialogContent role="alertdialog" className="[&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t(outdated ? "shell.outdated.title" : "shell.staleOrg.title")}</DialogTitle>
          <DialogDescription>{outdated ? t("shell.outdated.body") : t("shell.staleOrg.body", { name: orgName })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={() => window.location.reload()}>{t("shell.staleOrg.reload")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
