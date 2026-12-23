"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Command as Cmdk } from "cmdk";
import type { SearchHit } from "@orbit/module-crm/search";
import { t } from "@orbit/core/i18n";
import { Dialog, DialogContent, DialogTitle } from "@orbit/ui";
import type { Command } from "./command-registry";
import { useRecordSearch } from "./use-record-search";

const GROUPS = [
  { kind: "company", heading: "palette.group.companies" },
  { kind: "person", heading: "palette.group.people" },
  { kind: "deal", heading: "palette.group.deals" },
] as const satisfies ReadonlyArray<{ kind: SearchHit["kind"]; heading: string }>;

export function CommandPalette({ open, onOpenChange, commands }: { open: boolean; onOpenChange: (open: boolean) => void; commands: Command[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  // Reset on every close (select, Ctrl+K, Escape), not only through the dialog callback.
  const { hits, loading } = useRecordSearch(open ? query : "");
  // Controlled so the first record hit can be selected when results arrive: cmdk only auto-selects on query change, when no hit is mounted yet.
  const [selected, setSelected] = useState("");
  if (!open && (query || selected)) {
    setQuery("");
    setSelected("");
  }
  const [seenHits, setSeenHits] = useState(hits);
  if (seenHits !== hits) {
    setSeenHits(hits);
    const first = hits[0];
    if (first && (selected === "" || (selected.startsWith("record:") && !hits.some((h) => "record:" + h.id === selected)))) setSelected("record:" + first.id);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setQuery("");
          setSelected("");
        }
        onOpenChange(o);
      }}
    >
      <DialogContent closeLabel={t("common.close")} aria-describedby={undefined} className="top-[20%] max-w-lg translate-y-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">{t("palette.title")}</DialogTitle>
        {/* `label` names the input (cmdk wires it via aria-labelledby). */}
        <Cmdk label={t("palette.label")} loop value={selected} onValueChange={setSelected} className="[&_[cmdk-label]]:sr-only">
          <Cmdk.Input
            value={query}
            onValueChange={setQuery}
            placeholder={t("palette.placeholder")}
            className="h-11 w-full border-b border-border bg-transparent px-4 pr-10 text-sm text-text outline-hidden placeholder:text-text-muted"
          />
          <Cmdk.List className="max-h-80 overflow-y-auto p-1">
            {/* Server hits (groups and items) are forceMounted: cmdk would otherwise hide a group whose item values do not match the query. They are not counted, so hide its empty state while any exist. */}
            {hits.length === 0 && !loading && <Cmdk.Empty className="px-3 py-6 text-center text-sm text-text-muted">{t("palette.empty")}</Cmdk.Empty>}
            {commands.map((c) => (
              <Cmdk.Item
                key={c.id}
                value={c.id}
                keywords={[c.label, ...(c.keywords ?? [])]}
                onSelect={() => {
                  onOpenChange(false);
                  c.perform();
                }}
                className="flex h-9 cursor-default items-center rounded-(--radius-sm) px-3 text-sm data-[selected=true]:bg-surface-2 data-[selected=true]:shadow-[inset_3px_0_0_var(--focus-ring)]"
              >
                {c.label}
              </Cmdk.Item>
            ))}
            {loading && hits.length === 0 && <Cmdk.Loading label={t("palette.searching")} className="px-3 py-2 text-sm text-text-muted">{t("palette.searching")}</Cmdk.Loading>}
            {GROUPS.map(({ kind, heading }) => {
              const group = hits.filter((h) => h.kind === kind);
              if (group.length === 0) return null;
              return (
                <Cmdk.Group key={kind} forceMount heading={t(heading)} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-text-muted">
                  {group.map((h) => (
                    <Cmdk.Item
                      key={h.id}
                      value={"record:" + h.id}
                      forceMount
                      onSelect={() => {
                        onOpenChange(false);
                        router.push(h.href);
                      }}
                      className="flex h-9 cursor-default items-center justify-between gap-3 rounded-(--radius-sm) px-3 text-sm data-[selected=true]:bg-surface-2 data-[selected=true]:shadow-[inset_3px_0_0_var(--focus-ring)]"
                    >
                      <span className="truncate">{h.label}</span>
                      {h.detail && <span className="truncate text-xs text-text-muted">{h.detail}</span>}
                    </Cmdk.Item>
                  ))}
                </Cmdk.Group>
              );
            })}
          </Cmdk.List>
        </Cmdk>
      </DialogContent>
    </Dialog>
  );
}
