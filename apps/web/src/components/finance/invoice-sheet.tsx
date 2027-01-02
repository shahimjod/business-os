
import { Fragment, type ReactNode } from "react";
import { formatMoney } from "@orbit/core/money";
import { formatDay } from "@/components/module/record-activity";
import { invoiceLabels } from "./invoice-labels";

type State = {
  code: string;
  name: string;
};

type Address = {
  street: string;
  building_no?: string | null;
  district?: string | null;
  city: string;
  postal_code?: string | null;
  country: string;
  state?: State | null;
};

type Party = {
  name: string;
  nameAr?: string | null;
  address: Address | null;
  addressAr?: Address | null;
  taxNumber?: string | null;
  idNumber?: string | null;
  idLabel?: "id" | "cin";
};

export type InvoiceSheetProps = {
  title:
    | "tax_invoice"
    | "invoice"
    | "bill_of_supply"
    | "credit_note"
    | "debit_note";
  status: "draft" | "issued";
  bilingual: boolean;
  taxLabels: "vat" | "gst";
  number: string | null;
  issueDate: string;
  supplyDate: string | null;
  dueDate: string | null;
  currency: string;
  seller: Party;
  customer: Party;
  placeOfSupply?: State | null;
  deliveryAddress?: Address | null;
  reverseCharge?: boolean;
  lines: {
    id: string;
    description: string;
    descriptionAr?: string | null;
    itemCode?: string | null;
    unit?: string | null;
    quantity: string;
    unitPrice: bigint;
    ratePercent: string;
    net: bigint;
  }[];
  taxes: {
    id: string;
    name: string;
    taxable: bigint;
    reason: string | null;
    parts: {
      key: "vat" | "cgst" | "sgst" | "utgst" | "igst";
      ratePercent: string;
      tax: bigint;
    }[];
  }[];
  net: bigint;
  tax: bigint;
  total: bigint;
  note?: {
    originalNumber: string;
    originalDate: string;
    reason: string;
    rounding: bigint;
    amountDue: bigint | null;
  };
  amountInWords?: string | null;
  sentences: string[];
  signatureLine: boolean;
  notes?: string | null;
  notValidNote: boolean;
};

type LabelKey = keyof typeof invoiceLabels;

function Label({
  name,
  bilingual,
}: {
  name: LabelKey;
  bilingual: boolean;
}) {
  const label = invoiceLabels[name];
  const arabicLabel = "ar" in label ? label.ar : undefined;

  return (
    <span>
      {label.en}
      {bilingual && arabicLabel && (
        <>
          {" "}
          <span lang="ar" dir="rtl">
            {arabicLabel}
          </span>
        </>
      )}
    </span>
  );
}

function ArabicText({
  children,
}: {
  children: string | null | undefined;
}) {
  if (!children) return null;

  return (
    <>
      {" "}
      <span lang="ar" dir="rtl">
        {children}
      </span>
    </>
  );
}

function Money({
  amount,
  currency,
}: {
  amount: bigint;
  currency: string;
}) {
  return (
    <span className="tabular-nums">
      {formatMoney({ amount, currency })}
    </span>
  );
}

/**
 * Reusable semantic label/value field.
 * Must be rendered inside a <dl>.
 */
function Field({
  label,
  bilingual,
  children,
  className,
  labelClassName,
  valueClassName,
}: {
  label: LabelKey;
  bilingual: boolean;
  children: ReactNode;
  className?: string;
  labelClassName?: string;
  valueClassName?: string;
}) {
  return (
    <div className={className}>
      <dt className={labelClassName}>
        <Label name={label} bilingual={bilingual} />
      </dt>
      <dd className={valueClassName}>{children}</dd>
    </div>
  );
}

/**
 * Reusable monetary row for invoice totals and notes.
 * Must be rendered inside a <dl>.
 */
function AmountRow({
  label,
  bilingual,
  amount,
  currency,
  className,
}: {
  label: LabelKey;
  bilingual: boolean;
  amount: bigint;
  currency: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <dt>
        <Label name={label} bilingual={bilingual} />
      </dt>
      <dd>
        <Money amount={amount} currency={currency} />
      </dd>
    </div>
  );
}

/**
 * Reusable accessible table heading.
 */
function Th({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <th scope="col" className={className}>
      {children}
    </th>
  );
}

function formatAddress(address: Address): string {
  return [
    address.street,
    address.building_no,
    address.district,
    address.city,
    address.state
      ? `${address.state.name} (${address.state.code})`
      : null,
    address.postal_code,
    address.country,
  ]
    .filter(Boolean)
    .join(", ");
}

function InvoiceHeader({
  props,
}: {
  props: InvoiceSheetProps;
}) {
  const {
    title,
    status,
    bilingual,
    number,
    issueDate,
    supplyDate,
    dueDate,
  } = props;

  const titleKey: Record<InvoiceSheetProps["title"], LabelKey> = {
    tax_invoice: "taxInvoice",
    invoice: "invoice",
    bill_of_supply: "billOfSupply",
    credit_note: "creditNote",
    debit_note: "debitNote",
  };

  return (
    <header className="mb-6 border-b border-black pb-4">
      <h1 className="text-2xl font-bold">
        <Label name={titleKey[title]} bilingual={bilingual} />
      </h1>

      {status === "draft" && (
        <p className="mt-2 text-lg font-bold">
          <Label name="draft" bilingual={bilingual} />
        </p>
      )}

      {status === "issued" && number && (
        <p className="mt-2">
          <strong>
            <Label name="number" bilingual={bilingual} />:
          </strong>{" "}
          {number}
        </p>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <Field
          label="issueDate"
          bilingual={bilingual}
          labelClassName="font-semibold"
        >
          {formatDay(issueDate)}
        </Field>

        {supplyDate && supplyDate !== issueDate && (
          <Field
            label="supplyDate"
            bilingual={bilingual}
            labelClassName="font-semibold"
          >
            {formatDay(supplyDate)}
          </Field>
        )}

        {dueDate && (
          <Field
            label="dueDate"
            bilingual={bilingual}
            labelClassName="font-semibold"
          >
            {formatDay(dueDate)}
          </Field>
        )}
      </dl>
    </header>
  );
}

function PartyDetails({
  title,
  party,
  bilingual,
  taxLabels,
}: {
  title: "seller" | "customer";
  party: Party;
  bilingual: boolean;
  taxLabels: "vat" | "gst";
}) {
  const address = party.address
    ? formatAddress(party.address)
    : null;

  const addressAr =
    bilingual && party.addressAr
      ? formatAddress(party.addressAr)
      : null;

  const taxLabel: LabelKey =
    taxLabels === "gst" ? "gstin" : "taxNumber";

  const idLabel: LabelKey =
    party.idLabel === "cin" ? "cin" : "identificationNumber";

  return (
    <section className="min-w-0">
      <h2 className="mb-2 border-b border-gray-400 pb-1 font-bold">
        <Label name={title} bilingual={bilingual} />
      </h2>

      <p className="font-semibold">
        {party.name}
        {bilingual && <ArabicText>{party.nameAr}</ArabicText>}
      </p>

      {address && (
        <p className="mt-1 text-sm">
          <strong>
            <Label name="address" bilingual={bilingual} />:
          </strong>{" "}
          {address}
          {addressAr && <ArabicText>{addressAr}</ArabicText>}
        </p>
      )}

      {party.taxNumber && (
        <p className="mt-1 text-sm">
          <strong>
            <Label name={taxLabel} bilingual={bilingual} />:
          </strong>{" "}
          {party.taxNumber}
        </p>
      )}

      {party.idNumber && (
        <p className="mt-1 text-sm">
          <strong>
            <Label name={idLabel} bilingual={bilingual} />:
          </strong>{" "}
          {party.idNumber}
        </p>
      )}
    </section>
  );
}

function Parties({
  seller,
  customer,
  bilingual,
  taxLabels,
}: {
  seller: Party;
  customer: Party;
  bilingual: boolean;
  taxLabels: "vat" | "gst";
}) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-6">
      <PartyDetails
        title="seller"
        party={seller}
        bilingual={bilingual}
        taxLabels={taxLabels}
      />

      <PartyDetails
        title="customer"
        party={customer}
        bilingual={bilingual}
        taxLabels={taxLabels}
      />
    </div>
  );
}

function InvoiceContext({
  placeOfSupply,
  deliveryAddress,
  reverseCharge,
  bilingual,
}: {
  placeOfSupply?: State | null;
  deliveryAddress?: Address | null;
  reverseCharge?: boolean;
  bilingual: boolean;
}) {
  if (!placeOfSupply && !deliveryAddress && reverseCharge === undefined) {
    return null;
  }

  return (
    <section className="mb-6">
      <dl className="grid grid-cols-2 gap-4 text-sm">
        {placeOfSupply && (
          <Field
            label="placeOfSupply"
            bilingual={bilingual}
            labelClassName="font-semibold"
          >
            {placeOfSupply.name} ({placeOfSupply.code})
          </Field>
        )}

        {deliveryAddress && (
          <Field
            label="deliveryAddress"
            bilingual={bilingual}
            labelClassName="font-semibold"
          >
            {formatAddress(deliveryAddress)}
          </Field>
        )}

        {reverseCharge !== undefined && (
          <Field
            label="reverseCharge"
            bilingual={bilingual}
            labelClassName="font-semibold"
          >
            <Label
              name={reverseCharge ? "yes" : "no"}
              bilingual={bilingual}
            />
          </Field>
        )}
      </dl>
    </section>
  );
}

function InvoiceLines({
  lines,
  currency,
  bilingual,
  taxLabels,
}: {
  lines: InvoiceSheetProps["lines"];
  currency: string;
  bilingual: boolean;
  taxLabels: "vat" | "gst";
}) {
  const showItemCode = lines.some((line) => Boolean(line.itemCode));
  const showUnit = lines.some((line) => Boolean(line.unit));

  const unitPriceLabel: LabelKey =
    taxLabels === "gst"
      ? "unitPriceWithoutGst"
      : "unitPriceWithoutVat";

  const taxRateLabel: LabelKey =
    taxLabels === "gst" ? "gstRate" : "vatRate";

  return (
    <div className="mb-6 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead className="print:table-header-group">
          <tr className="border-b-2 border-black">
            <Th className="py-2 pr-3 text-left">
              <Label name="description" bilingual={bilingual} />
            </Th>

            {showItemCode && (
              <Th className="px-2 py-2 text-left">
                <Label name="hsnSac" bilingual={bilingual} />
              </Th>
            )}

            <Th className="px-2 py-2 text-right">
              <Label name="quantity" bilingual={bilingual} />
            </Th>

            {showUnit && (
              <Th className="px-2 py-2 text-left">
                <Label name="unit" bilingual={bilingual} />
              </Th>
            )}

            <Th className="px-2 py-2 text-right">
              <Label name={unitPriceLabel} bilingual={bilingual} />
            </Th>

            <Th className="px-2 py-2 text-right">
              <Label name={taxRateLabel} bilingual={bilingual} />
            </Th>

            <Th className="py-2 pl-2 text-right">
              <Label name="netAmount" bilingual={bilingual} />
            </Th>
          </tr>
        </thead>

        <tbody>
          {lines.map((line) => (
            <tr
              key={line.id}
              className="break-inside-avoid border-b border-gray-300"
            >
              <td className="py-3 pr-3">
                {line.description}
                {bilingual && (
                  <ArabicText>{line.descriptionAr}</ArabicText>
                )}
              </td>

              {showItemCode && (
                <td className="px-2 py-3">
                  {line.itemCode ?? ""}
                </td>
              )}

              <td className="px-2 py-3 text-right tabular-nums">
                {line.quantity}
              </td>

              {showUnit && (
                <td className="px-2 py-3">
                  {line.unit ?? ""}
                </td>
              )}

              <td className="px-2 py-3 text-right tabular-nums">
                <Money amount={line.unitPrice} currency={currency} />
              </td>

              <td className="px-2 py-3 text-right tabular-nums">
                {line.ratePercent}%
              </td>

              <td className="py-3 pl-2 text-right tabular-nums">
                <Money amount={line.net} currency={currency} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InvoiceTotals({
  taxes,
  net,
  tax,
  total,
  currency,
  bilingual,
  taxLabels,
}: {
  taxes: InvoiceSheetProps["taxes"];
  net: bigint;
  tax: bigint;
  total: bigint;
  currency: string;
  bilingual: boolean;
  taxLabels: "vat" | "gst";
}) {
  const taxTotalLabel: LabelKey =
    taxLabels === "gst" ? "gst" : "vat";

  const taxRateLabel: LabelKey =
    taxLabels === "gst" ? "gstRate" : "vatRate";

  return (
    <section className="mb-6 ml-auto w-full max-w-md">
      {taxes.length > 0 && (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-400">
              <Th className="py-2 text-left">
                <Label name="description" bilingual={bilingual} />
              </Th>

              <Th className="py-2 text-right">
                <Label name="taxableAmount" bilingual={bilingual} />
              </Th>

              <Th className="py-2 text-right">
                <Label name={taxRateLabel} bilingual={bilingual} />
              </Th>

              <Th className="py-2 text-right">
                <Label name={taxTotalLabel} bilingual={bilingual} />
              </Th>
            </tr>
          </thead>

          <tbody>
            {taxes.map((item) => (
              <Fragment key={item.id}>
                <tr className="border-b border-gray-200">
                  <td className="py-2">
                    {item.name}
                    {item.reason && (
                      <p className="text-xs text-gray-600">
                        <Label name="reason" bilingual={bilingual} />:{" "}
                        {item.reason}
                      </p>
                    )}
                  </td>

                  <td className="py-2 text-right tabular-nums">
                    <Money amount={item.taxable} currency={currency} />
                  </td>

                  <td className="py-2" />
                  <td className="py-2" />
                </tr>

                {item.parts.map((part) => (
                  <tr
                    key={`${item.id}-${part.key}`}
                    className="border-b border-gray-200"
                  >
                    <td className="py-2 pl-4">
                      <Label name={part.key} bilingual={bilingual} />
                    </td>

                    <td className="py-2" />

                    <td className="py-2 text-right tabular-nums">
                      {part.ratePercent}%
                    </td>

                    <td className="py-2 text-right tabular-nums">
                      <Money amount={part.tax} currency={currency} />
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}

      <dl className="mt-4 space-y-2">
        <AmountRow
          label="netAmount"
          bilingual={bilingual}
          amount={net}
          currency={currency}
          className="flex justify-between gap-4"
        />

        <AmountRow
          label={taxTotalLabel}
          bilingual={bilingual}
          amount={tax}
          currency={currency}
          className="flex justify-between gap-4"
        />

        <AmountRow
          label="total"
          bilingual={bilingual}
          amount={total}
          currency={currency}
          className="flex justify-between gap-4 border-t-2 border-black pt-3 text-lg font-bold"
        />
      </dl>
    </section>
  );
}

function NoteDetails({
  note,
  currency,
  bilingual,
}: {
  note: NonNullable<InvoiceSheetProps["note"]>;
  currency: string;
  bilingual: boolean;
}) {
  return (
    <section className="mb-6 border-t border-gray-400 pt-4">
      <dl className="space-y-3 text-sm">
        <Field
          label="originalInvoice"
          bilingual={bilingual}
          labelClassName="font-semibold"
        >
          {note.originalNumber}
        </Field>

        <Field
          label="originalDate"
          bilingual={bilingual}
          labelClassName="font-semibold"
        >
          {formatDay(note.originalDate)}
        </Field>

        <Field
          label="reason"
          bilingual={bilingual}
          labelClassName="font-semibold"
        >
          {note.reason}
        </Field>

        {note.rounding !== 0n && (
          <AmountRow
            label="rounding"
            bilingual={bilingual}
            amount={note.rounding}
            currency={currency}
            className="flex justify-between gap-4"
          />
        )}

        {note.amountDue !== null && (
          <AmountRow
            label="amountDue"
            bilingual={bilingual}
            amount={note.amountDue}
            currency={currency}
            className="flex justify-between gap-4 border-t border-black pt-3 font-bold"
          />
        )}
      </dl>
    </section>
  );
}

function InvoiceFooter({
  amountInWords,
  sentences,
  notes,
  signatureLine,
  bilingual,
}: {
  amountInWords?: string | null;
  sentences: string[];
  notes?: string | null;
  signatureLine: boolean;
  bilingual: boolean;
}) {
  return (
    <>
      {amountInWords && (
        <section className="mb-4 text-sm">
          <strong>
            <Label name="amountInWords" bilingual={bilingual} />:
          </strong>{" "}
          {amountInWords}
        </section>
      )}

      {sentences.length > 0 && (
        <section className="mb-4 space-y-1 text-sm">
          {sentences.map((sentence, index) => (
            <p key={index}>{sentence}</p>
          ))}
        </section>
      )}

      {notes && (
        <section className="mt-6 border-t border-gray-300 pt-3">
          <h2 className="mb-2 font-bold">
            <Label name="notes" bilingual={bilingual} />
          </h2>
          <p className="whitespace-pre-wrap text-sm">{notes}</p>
        </section>
      )}

      {signatureLine && (
        <section className="mt-12 flex justify-end">
          <div className="w-56 border-t border-black pt-2 text-center text-sm">
            <Label name="authorisedSignatory" bilingual={bilingual} />
          </div>
        </section>
      )}
    </>
  );
}

function InvalidInvoiceNote({
  bilingual,
}: {
  bilingual: boolean;
}) {
  return (
    <p className="mb-4 border border-black p-3 text-center font-bold">
      <Label name="notValidTaxInvoice" bilingual={bilingual} />
    </p>
  );
}

export function InvoiceSheet(props: InvoiceSheetProps) {
  const {
    bilingual,
    seller,
    customer,
    lines,
    taxes,
    net,
    tax,
    total,
    currency,
    taxLabels,
    placeOfSupply,
    deliveryAddress,
    reverseCharge,
    note,
    amountInWords,
    sentences,
    signatureLine,
    notes,
    notValidNote,
  } = props;

  return (
    <>
      <style>
        {`
          @page {
            size: A4;
            margin: 15mm;
          }
        `}
      </style>

      <article
        className="invoice-sheet mx-auto w-full max-w-[210mm] bg-white p-8 text-black print:mx-0 print:w-full print:max-w-none print:p-0"
        dir="ltr"
      >
        {notValidNote && (
          <InvalidInvoiceNote bilingual={bilingual} />
        )}

        <InvoiceHeader props={props} />

        <Parties
          seller={seller}
          customer={customer}
          bilingual={bilingual}
          taxLabels={taxLabels}
        />

        <InvoiceContext
          placeOfSupply={placeOfSupply}
          deliveryAddress={deliveryAddress}
          reverseCharge={reverseCharge}
          bilingual={bilingual}
        />

        <InvoiceLines
          lines={lines}
          currency={currency}
          bilingual={bilingual}
          taxLabels={taxLabels}
        />

        <InvoiceTotals
          taxes={taxes}
          net={net}
          tax={tax}
          total={total}
          currency={currency}
          bilingual={bilingual}
          taxLabels={taxLabels}
        />

        {note && (
          <NoteDetails
            note={note}
            currency={currency}
            bilingual={bilingual}
          />
        )}

        <InvoiceFooter
          amountInWords={amountInWords}
          sentences={sentences}
          notes={notes}
          signatureLine={signatureLine}
          bilingual={bilingual}
        />
      </article>
    </>
  );
}
