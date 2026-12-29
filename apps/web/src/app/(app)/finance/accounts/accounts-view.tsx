"use client";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Archive, Pencil, Plus } from "lucide-react";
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
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  type DataTableProps,
} from "@orbit/ui";
import { withSide } from "@/components/finance/amounts";
import { changedFields } from "@/components/finance/changed-fields";
import { ModuleListPage } from "@/components/module/list-page";
import { CheckField } from "@/components/settings/check-field";
import { useOrgAction } from "@/components/shell/shown-org";
import { useToast } from "@/components/toaster";
import { useReturnFocus } from "@/components/use-return-focus";
import type { ActionResult } from "@/lib/action-result";
import { archiveAccountAction, createAccountAction, updateAccountAction } from "./actions";

const TYPES = ["asset", "liability", "equity", "income", "expense"] as const;
export type AccountRow = {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  type: (typeof TYPES)[number];
  systemKey: string | null;
  isPaymentAccount: boolean;
  archivedAt: Date | null;
  balance: bigint;
};
type Mode = { kind: "create" } | { kind: "edit" | "archive"; account: AccountRow };

export function AccountsView({ accounts, currency, canManage }: { accounts: AccountRow[]; currency: string; canManage: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const createAccount = useOrgAction(createAccountAction);
  const updateAccount = useOrgAction(updateAccountAction);
  const archiveAccount = useOrgAction(archiveAccountAction);
  const [hideArchived, setHideArchived] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const focus = useReturnFocus();
  const open = (m: Mode) => {
    focus.remember();
    setMode(m);
  };

  const archivedCount = accounts.filter((a) => a.archivedAt).length;
  // The service sorts by code, and this sort keeps that order within a type.
  const rows = accounts.filter((a) => !hideArchived || !a.archivedAt).sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
  // Always over all accounts: only then the balances add up to 0.
  const total = accounts.reduce((sum, a) => sum + a.balance, 0n);

  function finish(res: ActionResult, title: string, setErrors?: (e: Record<string, string>) => void) {
    if (res.ok) {
      toast({ title });
      setMode(null);
      router.refresh();
      return;
    }
    setErrors?.(res.fieldErrors ?? {});
    if (res.toast) toast({ title: res.toast, tone: "danger" });
  }

  const columns: DataTableProps<AccountRow>["columns"] = [
    { id: "code", header: t("finance.account.code"), cell: ({ row }) => <span className="tabular-nums">{row.original.code}</span> },
    {
      id: "name",
      header: t("finance.account.name"),
      cell: ({ row: { original: a } }) => (
        <span className="flex flex-wrap items-center gap-2 py-1">
          <span className="font-medium">{a.name}</span>
          {a.isPaymentAccount && <Badge>{t("finance.account.payments")}</Badge>}
          {a.archivedAt && <Badge tone="warning">{t("directory.archived")}</Badge>}
        </span>
      ),
    },
    { id: "nameAr", header: t("finance.account.nameAr"), cell: ({ row }) => row.original.nameAr && <span className="block min-w-36 py-1"><span dir="rtl" lang="ar">{row.original.nameAr}</span></span> },
    { id: "type", header: t("finance.account.type"), cell: ({ row }) => t(`finance.account.type.${row.original.type}`) },
    {
      id: "balance",
      header: () => <span className="block text-right">{t("finance.account.balance")}</span>,
      cell: ({ row }) => <span className="block text-right whitespace-nowrap tabular-nums">{withSide(row.original.balance, currency)}</span>,
    },
    ...(canManage
      ? [
          {
            id: "actions",
            // relative: the hidden text would otherwise leave the scrolling frame and widen the page on a phone.
            header: () => <span className="relative block"><span className="sr-only">{t("members.actions")}</span></span>,
            cell: ({ row: { original: a } }) =>
              !a.archivedAt && (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon" aria-label={t("finance.account.editLabel", { code: a.code, name: a.name })} onClick={() => open({ kind: "edit", account: a })}>
                    <Pencil aria-hidden className="size-4" />
                  </Button>
                  {!a.systemKey && (
                    <Button variant="ghost" size="icon" aria-label={t("finance.account.archiveLabel", { code: a.code, name: a.name })} onClick={() => open({ kind: "archive", account: a })}>
                      <Archive aria-hidden className="size-4" />
                    </Button>
                  )}
                </div>
              ),
          } satisfies DataTableProps<AccountRow>["columns"][number],
        ]
      : []),
  ];

  return (
    <>
      <ModuleListPage
        title={t("nav.financeAccounts")}
        primaryAction={
          canManage && (
            <Button onClick={() => open({ kind: "create" })}>
              <Plus aria-hidden className="size-4" />
              {t("finance.account.new")}
            </Button>
          )
        }
        search={archivedCount > 0 && <CheckField label={t("finance.account.hideArchived")} checked={hideArchived} onChange={setHideArchived} />}
        activeFilterCount={0}
      >
        <DataTable
          caption={t("nav.financeAccounts")}
          columns={columns}
          rows={rows}
          getRowId={(a) => a.id}
          total={rows.length}
          page={1}
          pageSize={Math.max(rows.length, 1)}
          onPageChange={() => {}}
          sort={null}
          onSortChange={() => {}}
          footer={
            <div className="flex w-full flex-wrap justify-between gap-x-4">
              <span>{t("finance.account.total")}</span>
              <span className="font-medium text-text tabular-nums">{withSide(total, currency)}</span>
              {hideArchived && archivedCount > 0 && <span className="w-full text-xs">{t("finance.account.totalHidden", { count: archivedCount })}</span>}
            </div>
          }
        />
      </ModuleListPage>
      <Dialog open={mode !== null} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent closeLabel={t("common.close")} onCloseAutoFocus={focus.onCloseAutoFocus}>
          {mode?.kind === "create" && <AccountForm account={null} onSubmit={async (f, setErrors) => finish(await createAccount(f), t("finance.account.created"), setErrors)} />}
          {mode?.kind === "edit" && (
            <AccountForm
              account={mode.account}
              onSubmit={async (f, setErrors) => finish(await updateAccount(diffAccount(mode.account, f)), t("finance.account.saved"), setErrors)}
            />
          )}
          {mode?.kind === "archive" && (
            <ArchiveForm account={mode.account} onConfirm={async () => finish(await archiveAccount(mode.account.id), t("finance.account.archived", { name: mode.account.name }))} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Only the names can change after an account was created. */
export const diffAccount = (a: AccountRow, { code, name, nameAr }: Pick<AccountInput, "code" | "name" | "nameAr">) => ({
  id: a.id,
  ...changedFields({ code: a.code, name: a.name, nameAr: a.nameAr ?? "" }, { code, name, nameAr }),
});

type AccountInput = { code: string; name: string; nameAr: string; type: string; isPaymentAccount: boolean };

function AccountForm({ account, onSubmit }: { account: AccountRow | null; onSubmit: (f: AccountInput, setErrors: (e: Record<string, string>) => void) => Promise<void> }) {
  const [form, setForm] = useState<AccountInput>({ code: account?.code ?? "", name: account?.name ?? "", nameAr: account?.nameAr ?? "", type: account?.type ?? "", isPaymentAccount: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (patch: Partial<AccountInput>) => setForm((f) => ({ ...f, ...patch }));
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        start(() => onSubmit(form, setErrors));
      }}
    >
      <DialogHeader>
        <DialogTitle>{account ? t("finance.account.edit") : t("finance.account.new")}</DialogTitle>
        <DialogDescription>{account ? t("finance.account.editBody") : t("finance.account.newBody")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <FormField label={t("finance.account.code")} error={errors.code}>
          {(p) => <Input {...p} value={form.code} onChange={(e) => set({ code: e.target.value })} required maxLength={20} className="tabular-nums" />}
        </FormField>
        <FormField label={t("finance.account.name")} error={errors.name}>
          {(p) => <Input {...p} value={form.name} onChange={(e) => set({ name: e.target.value })} required maxLength={120} />}
        </FormField>
        <FormField label={t("finance.account.nameArOptional")} error={errors.nameAr}>
          {(p) => <Input {...p} dir="rtl" lang="ar" value={form.nameAr} onChange={(e) => set({ nameAr: e.target.value })} maxLength={120} />}
        </FormField>
        {!account && (
          <FormField label={t("finance.account.type")} hint={t("finance.account.typeHint")} error={errors.type && t("errors.required")}>
            {(p) => (
              <Select value={form.type} onValueChange={(type) => set({ type, isPaymentAccount: type === "asset" && form.isPaymentAccount })}>
                <SelectTrigger {...p}><SelectValue placeholder={t("finance.account.typePick")} /></SelectTrigger>
                <SelectContent>
                  {TYPES.map((type) => (
                    <SelectItem key={type} value={type}>{t(`finance.account.type.${type}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        )}
        {form.type === "asset" && !account && (
          <CheckField label={t("finance.account.isPayment")} checked={form.isPaymentAccount} onChange={(isPaymentAccount) => set({ isPaymentAccount })} error={errors.isPaymentAccount} />
        )}
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>{t("common.save")}</Button>
      </DialogFooter>
    </form>
  );
}

function ArchiveForm({ account, onConfirm }: { account: AccountRow; onConfirm: () => Promise<void> }) {
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(onConfirm);
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("finance.account.archiveTitle", { name: account.name })}</DialogTitle>
        <DialogDescription>{t("finance.account.archiveBody")}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="submit" variant="danger" disabled={pending}>{t("directory.archive")}</Button>
      </DialogFooter>
    </form>
  );
}
