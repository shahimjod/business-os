"use client";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { t } from "@orbit/core/i18n";
import {
  Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger, FormField, Input, focusRing,
} from "@orbit/ui";
import type { ActionResult } from "../../lib/action-result";
import { useToast } from "../toaster";

export type BuiltInView = { label: string; query: string };
/** `query` is the URL query string (no "?") the view opens with. */
export type MenuView = { id: string; name: string; shared: boolean; mine: boolean; query: string };

type Item = { kind: "builtin" | "saved"; id: string; label: string; query: string; shared?: boolean };
type Entry = Item | { kind: "divider" };

/** Browser storage that may be blocked (private mode, policy): every access is guarded. */
export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const storageKey = (scope: string, module: string) => `orbit.view.${scope}.${module}`;
const attempt = <T,>(f: () => T): T | null => {
  try {
    return f();
  } catch {
    return null;
  }
};
export const remember = (store: KeyValueStore | undefined, key: string, query: string) =>
  attempt(() => (query ? store?.setItem(key, query) : store?.removeItem(key)));
/** Opens the last-used view when the list URL has no filter; a blocked store does nothing. */
export function restoreLastView(store: KeyValueStore | undefined, key: string, currentQuery: string, replace: (query: string) => void): void {
  if (currentQuery !== "") return;
  const last = attempt(() => store?.getItem(key));
  if (last) replace(last);
}

/** Pure layout of the menu: built-ins, a divider, then saved views by name; `active` is the entry that matches the URL. */
export function viewsMenuModel(p: { builtIns: BuiltInView[]; views: MenuView[]; currentQuery: string }): { entries: Entry[]; activeId: string | null; active: string | null } {
  const saved = [...p.views].sort((a, b) => a.name.localeCompare(b.name));
  const entries: Entry[] = [
    ...p.builtIns.map((b) => ({ kind: "builtin" as const, id: `b:${b.query}`, ...b })),
    ...(saved.length ? [{ kind: "divider" as const }] : []),
    ...saved.map((v) => ({ kind: "saved" as const, id: `v:${v.id}`, label: v.name, query: v.query, shared: v.shared })),
  ];
  const hit = entries.find((e): e is Item => e.kind !== "divider" && e.query === p.currentQuery);
  return { entries, activeId: hit?.id ?? null, active: hit?.label ?? null };
}

export function SaveViewForm(props: { canShare: boolean; pending?: boolean; error?: string; onSubmit(name: string, shared: boolean): void }) {
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) props.onSubmit(name.trim(), props.canShare && shared);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <FormField label={t("views.name")} error={props.error}>
        {(p) => <Input {...p} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required aria-required />}
      </FormField>
      {props.canShare && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className={`size-4 accent-(--accent) ${focusRing}`} />
          {t("views.share")}
        </label>
      )}
      <DialogFooter>
        <Button type="submit" disabled={props.pending || !name.trim()}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}

function ManageRow(props: { view: MenuView; onRename(id: string, name: string): Promise<void>; onDelete(id: string): Promise<void> }) {
  const [name, setName] = useState(props.view.name);
  const [pending, start] = useTransition();
  return (
    <li className="flex items-center gap-2">
      <Input aria-label={t("views.name")} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      <Button variant="secondary" disabled={pending || !name.trim() || name.trim() === props.view.name} onClick={() => start(() => props.onRename(props.view.id, name.trim()))}>
        {t("views.rename")}
      </Button>
      <Button variant="ghost" disabled={pending} onClick={() => start(() => props.onDelete(props.view.id))}>{t("views.delete")}</Button>
    </li>
  );
}

/** Saved-views dropdown for a list page. The last view picked per module is remembered in localStorage `orbit.view.<module>`. */
export function ViewsMenu(props: {
  module: string;
  /** Tenant and user, so remembered views never leak between accounts sharing a browser. */
  scope: string;
  builtIns: BuiltInView[];
  views: MenuView[];
  currentQuery: string;
  canShare: boolean;
  onSave(name: string, shared: boolean): Promise<ActionResult<unknown>>;
  onRename(id: string, name: string): Promise<ActionResult<unknown>>;
  onDelete(id: string): Promise<ActionResult<unknown>>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const key = storageKey(props.scope, props.module);
  const store = typeof window === "undefined" ? undefined : attempt(() => window.localStorage) ?? undefined;
  const [saving, setSaving] = useState(false);
  const [managing, setManaging] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const model = viewsMenuModel(props);
  const mine = props.views.filter((v) => v.mine);

  const open = (query: string) => router.push(query ? `${pathname}?${query}` : pathname);
  const pick = (query: string) => {
    remember(store, key, query);
    open(query);
  };
  // Reopen the last-used view when the list is opened without any filter. The address decides, not `currentQuery`:
  // that one is also empty when every filter of a link is unreadable.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    restoreLastView(store, key, window.location.search, (q) => router.replace(`${pathname}?${q}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const done = (r: ActionResult<unknown>, ok: string): boolean => {
    if (!r.ok) {
      toast({ title: r.toast ?? t("errors.conflict"), tone: "danger" });
      return false;
    }
    toast({ title: ok });
    router.refresh();
    return true;
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary">{model.active ?? t("views.menu")}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {model.entries.map((e, i) =>
            e.kind === "divider" ? (
              <DropdownMenuSeparator key={`d${i}`} />
            ) : (
              <DropdownMenuItem key={e.id} onSelect={() => pick(e.query)}>
                <span className="inline-flex size-4 items-center">{model.activeId === e.id && <Check aria-hidden className="size-4" />}</span>
                {e.label}
                {e.shared && <span className="ml-auto text-xs text-text-muted">{t("views.shared")}</span>}
              </DropdownMenuItem>
            ),
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSaving(true)}>{t("views.save")}</DropdownMenuItem>
          {mine.length > 0 && <DropdownMenuItem onSelect={() => setManaging(true)}>{t("views.manage")}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={saving} onOpenChange={(o) => { setSaving(o); setError(undefined); }}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("views.save")}</DialogTitle>
            <DialogDescription className="sr-only">{t("views.save")}</DialogDescription>
          </DialogHeader>
          {saving && (
            <SaveViewForm
              canShare={props.canShare}
              pending={pending}
              error={error}
              onSubmit={(name, shared) =>
                start(async () => {
                  const r = await props.onSave(name, shared);
                  if (!r.ok) return setError(r.toast ?? r.fieldErrors?.name ?? t("errors.conflict"));
                  setSaving(false);
                  done(r, t("views.saved"));
                })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={managing} onOpenChange={setManaging}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("views.manage")}</DialogTitle>
            <DialogDescription className="sr-only">{t("views.manage")}</DialogDescription>
          </DialogHeader>
          {mine.length === 0 ? (
            <p className="text-sm text-text-muted">{t("views.empty")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {mine.map((v) => (
                <ManageRow
                  key={v.id}
                  view={v}
                  onRename={async (id, name) => void done(await props.onRename(id, name), t("views.renamed"))}
                  onDelete={async (id) => {
                    if (done(await props.onDelete(id), t("views.deleted"))) {
                      if (attempt(() => store?.getItem(key)) === v.query) remember(store, key, "");
                    }
                  }}
                />
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
