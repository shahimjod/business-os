
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { t } from "@orbit/core/i18n";
import {
  Button,
  Combobox,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@orbit/ui";
import { billingErrors, type BillingInput } from "./billing-profile-values";

const EMPTY_INPUT: BillingInput = {
  taxNumber: "",
  email: "",
  paymentTermsDays: "",
  street: "",
  buildingNo: "",
  district: "",
  city: "",
  postalCode: "",
  state: "",
  country: "",
};

export function BillingProfileForm(props: {
  initial: BillingInput;
  states: readonly { code: string; name: string }[];
  countries: { value: string; label: string }[];
  checkTaxNumber: (taxNumber: string, state: string) => string | null;
  pending: boolean;
  onSubmit: (input: BillingInput) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [form, setForm] = useState<BillingInput>({
    ...EMPTY_INPUT,
    ...props.initial,
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof BillingInput, string>>
  >({});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (Object.keys(errors).length) {
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
    }
  }, [errors]);

  const set = (patch: Partial<BillingInput>) => {
    setForm((current) => ({ ...current, ...patch }));
  };

  const india = form.country === "IN";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors = billingErrors(form, props.checkTaxNumber);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length) return;

    const normalized = Object.fromEntries(
      Object.entries(form).map(([key, value]) => [key, value.trim()]),
    ) as BillingInput;

    props.onSubmit(normalized);
  }

  const field = (
    key: keyof BillingInput,
    label: string,
    required = false,
    inputProps: React.ComponentProps<typeof Input> = {},
  ) => (
    <FormField label={label} error={errors[key]}>
      {(controlProps) => (
        <Input
          {...controlProps}
          value={form[key]}
          onChange={(event) => set({ [key]: event.target.value })}
          required={required}
          {...inputProps}
        />
      )}
    </FormField>
  );

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-5"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          label={t("finance.books.country")}
          error={errors.country}
        >
          {(controlProps) => (
            <Combobox
              {...controlProps}
              aria-label={t("finance.books.country")}
                           options={props.countries}
              value={form.country || null}
              onValueChange={(country) =>
                set({ country: country ?? "", state: "" })
              }
              searchPlaceholder={t("org.search")}
              emptyText={t("org.noResults")}
            />
          )}
        </FormField>

        {field(
          "taxNumber",
          india ? t("finance.billing.gstin") : t("finance.books.taxNumber"),
        )}

        {field("email", t("directory.field.email"), false, {
          type: "email",
          autoComplete: "email",
        })}

        {field(
          "paymentTermsDays",
          t("finance.books.terms"),
          false,
          { inputMode: "numeric", maxLength: 3 },
        )}
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-semibold">
          {t("finance.address.title")}
        </legend>

        <div className="grid gap-3 sm:grid-cols-2">
          {field("street", t("finance.address.street"), true, {
            maxLength: 200,
            autoComplete: "address-line1",
          })}

          {field("buildingNo", t("finance.address.buildingOptional"), false, {
            maxLength: 20,
          })}

          {field("district", t("finance.address.districtOptional"), false, {
            maxLength: 100,
          })}

          {field("city", t("finance.address.city"), true, {
            maxLength: 100,
            autoComplete: "address-level2",
          })}

          {field(
            "postalCode",
            india
              ? t("finance.address.postalCode")
              : t("finance.address.postalCodeOptional"),
            india,
            {
              maxLength: 20,
              autoComplete: "postal-code",
            },
          )}

          {india && (
            <FormField
              label={t("directory.field.region")}
              error={errors.state}
            >
              {(controlProps) => (
                <Select
                  value={form.state}
                  onValueChange={(state) => set({ state })}
                >
                  <SelectTrigger {...controlProps}>
                    <SelectValue placeholder={t("directory.field.region")} />
                  </SelectTrigger>
                  <SelectContent>
                    {props.states.map((state) => (
                      <SelectItem key={state.code} value={state.code}>
                        {state.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
          )}
        </div>
      </fieldset>

      <div className="flex justify-end gap-2">
                <Button
          type="button"
          variant="secondary"
          onClick={props.onCancel}
          disabled={props.pending}
        >
          {t("common.cancel")}
        </Button>

        <Button type="submit" disabled={props.pending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

