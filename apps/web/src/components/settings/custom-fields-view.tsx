"use client";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, MoreHorizontal, Plus, X } from "lucide-react";
import type { FieldObjectType, FieldOptions, FieldType } from "@orbit/core/custom-fields";
import { t } from "@orbit/core/i18n";
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  focusRing,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type DataTableProps,
} from "@orbit/ui";
import { archiveFieldAction, createFieldAction, reorderFieldsAction, restoreFieldAction, updateFieldAction } from "@/app/(app)/settings/custom-fields/actions";
import { boundText, parseBound } from "@/app/(app)/settings/custom-fields/helpers";
import { moveId } from "@/app/(app)/settings/pipelines/helpers";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import type { ActionResult } from "@/lib/action-result";
import { CancelButton } from "./cancel-button";
import { CheckField } from "./check-field";
import { PageHeader } from "./page-states";
import { tableLabels } from "./table-labels";
import { useReturnFocus } from "@/components/use-return-focus";

export type FieldRow = { id: string; label: string; type: FieldType; helpText: string | null; required: boolean; options: FieldOptions; archived: boolean; updatedAt: string };
/** A row as the table gets it, with its place among the active fields. */
type TableRow = FieldRow & { first: boolean; last: boolean };
// Handlers reach the module-level cells through context.
type RowHandlers = { busy: boolean; move: (id: string, dir: -1 | 1) => void; edit: (f: FieldRow) => void; setArchived: (f: FieldRow, archive: boolean) => void };
const Handlers = createContext<RowHandlers | null>(null);
type Column = DataTableProps<TableRow>["columns"][number];

const OBJECT_TYPES: FieldObjectType[] = ["company", "person", "deal"];
const MAX_OPTIONS = 100;
const MAX_LABEL = 100;
const menuId = (id: string) => `field-menu-${id}`;
const moveButtonId = (id: string, dir: -1 | 1) => `field-${dir < 0 ? "up" : "down"}-${id}`;

function RowActions({ f }: { f: TableRow }) {
  const on = useContext(Handlers)!;
  return (
    <div className="flex items-center justify-end gap-1">
      {!f.archived && (
        <>
          <Button id={moveButtonId(f.id, -1)} variant="ghost" size="icon" disabled={f.first} aria-disabled={on.busy || undefined} aria-label={t("settings.customFields.moveUp", { name: f.label })} onClick={() => on.move(f.id, -1)}>
            <ArrowUp aria-hidden className="size-4" />
          </Button>
          <Button id={moveButtonId(f.id, 1)} variant="ghost" size="icon" disabled={f.last} aria-disabled={on.busy || undefined} aria-label={t("settings.customFields.moveDown", { name: f.label })} onClick={() => on.move(f.id, 1)}>
            <ArrowDown aria-hidden className="size-4" />
          </Button>
        </>
      )}
      {/* Non-modal: the edit dialog opens from an item without a stuck pointer-events lock. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          id={menuId(f.id)}
          aria-label={t("settings.customFields.actionsFor", { name: f.label })}
          className={`orbit-transition inline-flex size-8 shrink-0 items-center justify-center rounded-(--radius-sm) text-text-muted hover:bg-surface-2 hover:text-text ${focusRing}`}
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {f.archived ? (
            <DropdownMenuItem disabled={on.busy} onSelect={() => on.setArchived(f, false)}>{t("settings.customFields.restore")}</DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem disabled={on.busy} onSelect={() => on.edit(f)}>{t("settings.customFields.editItem")}</DropdownMenuItem>
              <DropdownMenuItem disabled={on.busy} onSelect={() => on.setArchived(f, true)}>{t("settings.customFields.archive")}</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// Module-level; row controls reach the view through context. DataTable calls each `cell`, so no hooks inside one.
const COLUMNS: Column[] = [
  {
    id: "label",
    header: t("settings.customFields.label"),
    cell: ({ row }) => (
      <>
        <span className="font-medium wrap-anywhere">{row.original.label}</span>
        {/* Below sm the Type and Required columns are hidden so the row controls stay on screen. */}
        <span className="block text-xs text-text-muted sm:hidden">
          {t(`settings.customFields.type.${row.original.type}`)}
          {row.original.required && ` · ${t("settings.customFields.required")}`}
        </span>
      </>
    ),
  },
  { id: "type", header: t("settings.customFields.type"), cell: ({ row }) => t(`settings.customFields.type.${row.original.type}`) },
  { id: "required", header: t("settings.customFields.required"), cell: ({ row }) => t(row.original.required ? "settings.customFields.yes" : "settings.customFields.no") },
  {
    id: "status",
    header: t("settings.customFields.status"),
    cell: ({ row }) =>
      row.original.archived ? <Badge tone="neutral">{t("settings.customFields.archived")}</Badge> : <Badge tone="success">{t("settings.customFields.active")}</Badge>,
  },
  {
    id: "actions",
    header: () => <span className="sr-only">{t("members.actions")}</span>,
    cell: ({ row }) => <RowActions f={row.original} />,
  },
];

export function CustomFieldsView({ fields, types }: { fields: Record<FieldObjectType, FieldRow[]>; types: readonly FieldType[] }) {
  const router = useRouter();
  const toast = useToast();
  const reorderFields = useOrgAction(reorderFieldsAction);
  const archiveField = useOrgAction(archiveFieldAction);
  const restoreField = useOrgAction(restoreFieldAction);
  const [objectType, setObjectType] = useState<FieldObjectType>("company");
  const [editing, setEditing] = useState<FieldRow | "new" | null>(null);
  const [moving, startMove] = useTransition();
  // Pending until the new list is on screen. Until then a row still carries its old updatedAt.
  const [refreshing, startRefresh] = useTransition();
  const busy = moving || refreshing;
  const refresh = () => startRefresh(() => router.refresh());
  const refocus = useRef<string[]>([]);
  const focus = useReturnFocus();

  const open = (f: FieldRow | "new") => {
    // From a row menu the focused item unmounts, so return focus to the menu's button instead.
    if (f !== "new") document.getElementById(menuId(f.id))?.focus();
    focus.remember();
    setEditing(f);
  };

  // A reorder or archive moves rows; keep keyboard focus on the moved row's control.
  useEffect(() => {
    const el = refocus.current.map((id) => document.getElementById(id) as HTMLButtonElement | null).find((e) => e && !e.disabled);
    if (!el) return;
    refocus.current = [];
    // A late list must not take focus from a menu or dialog opened meanwhile, even before it has the focus: that closes it.
    if (!document.querySelector("[role=menu][data-state=open], [role=dialog][data-state=open]")) el.focus();
  }, [fields]);

  const fail = (res: ActionResult) => !res.ok && toast({ title: res.toast ?? t("errors.conflict"), tone: "danger" });

  function move(id: string, dir: -1 | 1) {
    const ids = moveId(fields[objectType].filter((f) => !f.archived).map((f) => f.id), id, dir);
    if (!ids || busy) return; // not disabled while saving: a disabled button would drop keyboard focus
    startMove(async () => {
      const res = await reorderFields(objectType, ids);
      if (res.ok) {
        refocus.current = [moveButtonId(id, dir), moveButtonId(id, dir < 0 ? 1 : -1)];
        toast({ title: t("settings.customFields.moved") });
      } else fail(res);
      if (res.ok || !res.orgSwitched) refresh(); // also on failure: the list may be stale
    });
  }

  async function setArchived(f: FieldRow, archive: boolean) {
    const res = await (archive ? archiveField : restoreField)(f.id);
    if (!res.ok) fail(res);
    else {
      refocus.current = [menuId(f.id)];
      toast({
        title: t(archive ? "settings.customFields.archivedToast" : "settings.customFields.restored", { name: f.label }),
        action: archive ? { label: t("common.undo"), onClick: () => void setArchived(f, false) } : undefined,
      });
    }
    if (res.ok || !res.orgSwitched) refresh();
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader title={t("settings.customFields")} subtitle={t("settings.customFields.subtitle")} action={<Button onClick={() => open("new")}>{t("settings.customFields.new")}</Button>} />
      <Handlers value={{ busy, move, edit: open, setArchived: (f, archive) => void setArchived(f, archive) }}>
        <Tabs value={objectType} onValueChange={(v) => setObjectType(v as FieldObjectType)}>
          <TabsList aria-label={t("settings.customFields.objects")}>
            {OBJECT_TYPES.map((o) => (
              <TabsTrigger key={o} value={o}>
                {t(`settings.customFields.tab.${o}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {OBJECT_TYPES.map((o) => {
            const active = fields[o].filter((f) => !f.archived);
            const rows: TableRow[] = [...active, ...fields[o].filter((f) => f.archived)].map((f, i) => ({ ...f, first: i === 0, last: i === active.length - 1 }));
            return (
              <TabsContent key={o} value={o}>
                <div className="overflow-x-auto max-sm:[&_td]:px-2 max-sm:[&_th]:px-2 max-sm:[&_tr>:nth-child(2)]:hidden max-sm:[&_tr>:nth-child(3)]:hidden">
                  <DataTable
                    caption={t("settings.customFields.table", { object: t(`settings.customFields.tab.${o}`) })}
                    columns={COLUMNS}
                    rows={rows}
                    getRowId={(row) => row.id}
                    total={rows.length}
                    page={1}
                    pageSize={Math.max(rows.length, 1)}
                    onPageChange={() => {}}
                    footer={null}
                    sort={null}
                    onSortChange={() => {}}
                    empty={{ title: t("settings.customFields.empty"), description: t("settings.customFields.emptyBody") }}
                    labels={tableLabels}
                  />
                </div>
              </TabsContent>
            );
          })}
        </Tabs>
      </Handlers>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          {editing !== null && (
            <FieldForm
              objectType={objectType}
              types={types}
              onFailed={refresh}
              field={editing === "new" ? null : editing}
              onSaved={() => {
                toast({ title: t(editing === "new" ? "settings.customFields.created" : "settings.customFields.saved") });
                setEditing(null);
                refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** `value` marks a stored option: it can be archived but never removed. */
type OptionDraft = { key: number; value?: string; label: string; archived: boolean };

function FieldForm({ objectType, types, field, onSaved, onFailed }: { objectType: FieldObjectType; types: readonly FieldType[]; field: FieldRow | null; onSaved: () => void; onFailed: () => void }) {
  const [label, setLabel] = useState(field?.label ?? "");
  const [type, setType] = useState<FieldType>(field?.type ?? "text");
  const [helpText, setHelpText] = useState(field?.helpText ?? "");
  const [required, setRequired] = useState(field?.required ?? false);
  const [min, setMin] = useState(boundText(field?.options?.min));
  const [max, setMax] = useState(boundText(field?.options?.max));
  const [options, setOptions] = useState<OptionDraft[]>(
    () => field?.options?.options?.map((o, key) => ({ key, value: o.value, label: o.label, archived: !!o.archived })) ?? [{ key: 0, label: "", archived: false }],
  );
  const createField = useOrgAction(createFieldAction);
  const updateField = useOrgAction(updateFieldAction);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [pending, start] = useTransition();
  const [added, setAdded] = useState<number | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const isSelect = type === "select" || type === "multi_select";
  const patchOption = (key: number, patch: Partial<OptionDraft>) => setOptions((all) => all.map((o) => (o.key === key ? { ...o, ...patch } : o)));

  /** The type's options as the service takes them; null if a bound is not a number. */
  function typeOptions() {
    if (isSelect) return { options: options.map((o) => ({ value: o.value, label: o.label, archived: o.archived })) };
    if (type !== "number") return undefined;
    const lo = parseBound(min);
    const hi = parseBound(max);
    if (lo === null || hi === null) {
      const msg = t("settings.customFields.boundInvalid");
      setErrors({ ...(lo === null && { min: msg }), ...(hi === null && { max: msg }) });
      return null;
    }
    return { min: lo, max: hi };
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);
    const opts = typeOptions();
    if (opts === null) return;
    const help = helpText.trim() || null;
    start(async () => {
      let res: ActionResult;
      if (!field) {
        const hasOptions = isSelect || min.trim() !== "" || max.trim() !== "";
        res = await createField({ objectType, type, label, helpText: help, required, options: hasOptions ? opts : undefined });
      } else {
        // Only what changed, so an edit does not undo another admin's change to the rest.
        const optionsChanged = isSelect
          ? JSON.stringify(opts?.options) !== JSON.stringify(field.options?.options?.map((o) => ({ value: o.value, label: o.label, archived: !!o.archived })))
          : type === "number" && (parseBound(min) !== field.options?.min || parseBound(max) !== field.options?.max);
        res = await updateField({
          id: field.id,
          expectedUpdatedAt: field.updatedAt, // as it was when the dialog opened
          label: label !== field.label ? label : undefined,
          helpText: help !== field.helpText ? help : undefined,
          required: required !== field.required ? required : undefined,
          options: optionsChanged ? opts : undefined,
        });
      }
      if (res.ok) return onSaved();
      if (!res.orgSwitched) onFailed(); // the list may be stale: reopening must show the latest version
      const fieldErrors = res.fieldErrors ?? {};
      setErrors(fieldErrors);
      // Everything without a field of its own is shown in the form too.
      const rest = Object.keys(fieldErrors).some((k) => !["label", "helpText", "options"].includes(k));
      setFormError(res.toast ?? (rest ? t("errors.invalid") : undefined));
    });
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader>
        <DialogTitle>{t(field ? "settings.customFields.edit" : "settings.customFields.new")}</DialogTitle>
        <DialogDescription>{t("settings.customFields.subtitle")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <FormField label={t("settings.customFields.label")} error={errors.label} hint={label.length >= MAX_LABEL ? t("settings.customFields.labelLimit") : undefined}>
          {(p) => <Input {...p} value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={MAX_LABEL} />}
        </FormField>
        <FormField label={t("settings.customFields.type")} hint={field ? t("settings.customFields.typeLocked") : undefined}>
          {(p) => (
            <Select
              value={type}
              onValueChange={(v) => {
                setType(v as FieldType);
                setErrors({}); // they belong to the inputs of the previous type
                setFormError(undefined);
              }}
              disabled={!!field}
            >
              <SelectTrigger {...p}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {types.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`settings.customFields.type.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        <FormField label={t("settings.customFields.help")} error={errors.helpText}>
          {(p) => <Input {...p} value={helpText} onChange={(e) => setHelpText(e.target.value)} maxLength={500} />}
        </FormField>
        <CheckField label={t("settings.customFields.required")} checked={required} onChange={setRequired} />
        {type === "number" && (
          <div className="grid grid-cols-2 gap-2">
            <FormField label={t("settings.customFields.min")} error={errors.min}>
              {(p) => <Input {...p} value={min} onChange={(e) => setMin(e.target.value)} inputMode="decimal" />}
            </FormField>
            <FormField label={t("settings.customFields.max")} error={errors.max}>
              {(p) => <Input {...p} value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" />}
            </FormField>
          </div>
        )}
        {isSelect && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t("settings.customFields.options")}</legend>
            {options.map((o, i) => (
              <div key={o.key} className="flex items-center gap-2">
                <Input
                  aria-label={t("settings.customFields.option", { n: i + 1 })}
                  value={o.label}
                  maxLength={MAX_LABEL}
                  autoFocus={o.key === added}
                  onChange={(e) => patchOption(o.key, { label: e.target.value })}
                />
                {o.archived && <Badge tone="neutral">{t("settings.customFields.archived")}</Badge>}
                {o.value !== undefined ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t(o.archived ? "settings.customFields.restoreOption" : "settings.customFields.archiveOption", { name: o.label })}
                    onClick={() => patchOption(o.key, { archived: !o.archived })}
                  >
                    {o.archived ? <ArchiveRestore aria-hidden className="size-4" /> : <Archive aria-hidden className="size-4" />}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("settings.customFields.removeOption", { n: i + 1 })}
                    onClick={() => {
                      // Rendered first: at the limit the button is still disabled and would not take focus.
                      flushSync(() => setOptions((all) => all.filter((x) => x.key !== o.key)));
                      addButton.current?.focus();
                    }}
                  >
                    <X aria-hidden className="size-4" />
                  </Button>
                )}
              </div>
            ))}
            <Button
              ref={addButton}
              type="button"
              variant="secondary"
              size="sm"
              className="gap-1 self-start"
              disabled={options.length >= MAX_OPTIONS}
              onClick={() => {
                const key = Math.max(-1, ...options.map((o) => o.key)) + 1;
                setAdded(key);
                setOptions([...options, { key, label: "", archived: false }]);
              }}
            >
              <Plus aria-hidden className="size-4" />
              {t("settings.customFields.addOption")}
            </Button>
            {options.length >= MAX_OPTIONS && <p className="text-xs text-text-muted">{t("settings.customFields.optionLimit")}</p>}
            {options.some((o) => o.label.length >= MAX_LABEL) && <p className="text-xs text-text-muted">{t("settings.customFields.labelLimit")}</p>}
          </fieldset>
        )}
        {errors.options && (
          <p role="alert" className="text-xs text-danger">
            {t(isSelect ? "settings.customFields.optionsInvalid" : "settings.customFields.rangeInvalid")}
          </p>
        )}
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
      </div>
      <DialogFooter>
        <CancelButton disabled={pending} />
        <Button type="submit" disabled={pending}>
          {t("common.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
