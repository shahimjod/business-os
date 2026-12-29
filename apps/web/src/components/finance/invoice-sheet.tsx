
import { formatMoney } from "@orbit/core/money";
import { formatDay } from "@/components/module/record-activity";
import { invoiceLabels } from "./invoice-labels";

type Address = {
  street: string;
  building_no?: string | null;
  district?: string | null;
  city: string;
  postal_code?: string | null;
  country: string;
};

type Party = {
  name: string;
  nameAr?: string | null;
  address: Address | null;
  addressAr?: Address | null;
  taxNumber?: string | null;
  idNumber?: string | null;
};

export type InvoiceSheetProps = {
  type: "invoice" | "credit_note";
  status: "draft" | "issued";
  bilingual: boolean;
  number: string | null;
  issueDate: string;
  supplyDate: string | null;
  dueDate: string | null;
  currency: string;
  seller: Party;
  customer: Party;
  lines: {
    id: string;
    description: string;
    descriptionAr?: string | null;
    quantity: string;
    unitPrice: bigint;
    ratePercent: string;
    net: bigint;
  }[];
  taxes: {
    id: string;
    name: string;
    ratePercent: string;
    taxable: bigint;
    tax: bigint;
    reason: string | null;
  }[];
  net: bigint;
  tax: bigint;
  total: bigint;
  creditNote?: {
    originalNumber: string;
    reason: string;
    rounding: bigint;
    amountDue: bigint;
  };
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

  return (
    <span>
      {label.en}
      {bilingual && (
        <>
          {" "}
          <span lang="ar" dir="rtl">
            {label.ar}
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

function formatAddress(address: Address): string {
  return [
    address.street,
    address.building_no,
    address.district,
    address.city,
    address.postal_code,
    address.country,
  ]
    .filter(Boolean)
    .join(", ");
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

function InvoiceHeader({
  props,
}: {
  props: InvoiceSheetProps;
}) {
  const {
    type,
    status,
    bilingual,
    number,
    issueDate,
    supplyDate,
    dueDate,
  } = props;

  return (
    <header className="mb-6 border-b border-black pb-4">
      <h1 className="text-2xl font-bold">
        <Label
          name={type === "invoice" ? "taxInvoice" : "creditNote"}
          bilingual={bilingual}
        />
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
        <div>
          <dt className="font-semibold">
            <Label name="issueDate" bilingual={bilingual} />
          </dt>
          <dd>{formatDay(issueDate)}</dd>
        </div>

        {supplyDate && supplyDate !== issueDate && (
          <div>
            <dt className="font-semibold">
              <Label name="supplyDate" bilingual={bilingual} />
            </dt>
            <dd>{formatDay(supplyDate)}</dd>
          </div>
        )}

        {dueDate && (
          <div>
            <dt className="font-semibold">
              <Label name="dueDate" bilingual={bilingual} />
            </dt>
            <dd>{formatDay(dueDate)}</dd>
          </div>
        )}
      </dl>
    </header>
  );
}

function PartyDetails({
  title,
  party,
  bilingual,
}: {
  title: "seller" | "customer";
  party: Party;
  bilingual: boolean;
}) {
  const address = party.address
    ? formatAddress(party.address)
    : null;

  const addressAr =
    bilingual && party.addressAr
      ? formatAddress(party.addressAr)
      : null;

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
            <Label name="taxNumber" bilingual={bilingual} />:
          </strong>{" "}
          {party.taxNumber}
        </p>
      )}

      {party.idNumber && (
        <p className="mt-1 text-sm">
          <strong>
            <Label name="identificationNumber" bilingual={bilingual} />:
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
}: {
  seller: Party;
  customer: Party;
  bilingual: boolean;
}) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-6">
      <PartyDetails
        title="seller"
        party={seller}
        bilingual={bilingual}
      />

      <PartyDetails
        title="customer"
        party={customer}
        bilingual={bilingual}
      />
    </div>
  );
}

function InvoiceLines({
  lines,
  currency,
  bilingual,
}: {
  lines: InvoiceSheetProps["lines"];
  currency: string;
  bilingual: boolean;
}) {
  return (
    <div className="mb-6 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead className="print:table-header-group">
          <tr className="border-b-2 border-black">
            <th className="py-2 pr-3 text-left">
              <Label name="description" bilingual={bilingual} />
            </th>
            <th className="px-2 py-2 text-right">
              <Label name="quantity" bilingual={bilingual} />
            </th>
            <th className="px-2 py-2 text-right">
              <Label
                name="unitPriceWithoutVat"
                bilingual={bilingual}
              />
            </th>
            <th className="px-2 py-2 text-right">
              <Label name="vatRate" bilingual={bilingual} />
            </th>
            <th className="py-2 pl-2 text-right">
              <Label name="netAmount" bilingual={bilingual} />
            </th>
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

              <td className="px-2 py-3 text-right tabular-nums">
                {line.quantity}
              </td>

              <td className="px-2 py-3 text-right tabular-nums">
                <Money
                  amount={line.unitPrice}
                  currency={currency}
                />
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
}: {
  taxes: InvoiceSheetProps["taxes"];
  net: bigint;
  tax: bigint;
  total: bigint;
  currency: string;
  bilingual: boolean;
}) {
  return (
    <section className="mb-6 ml-auto w-full max-w-md">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-gray-400">
            <th className="py-2 text-left">
              <Label name="taxableAmount" bilingual={bilingual} />
            </th>
            <th className="py-2 text-right">
              <Label name="vatRate" bilingual={bilingual} />
            </th>
            <th className="py-2 text-right">
              <Label name="vat" bilingual={bilingual} />
            </th>
          </tr>
        </thead>

        <tbody>
          {taxes.map((item) => (
            <tr key={item.id} className="border-b border-gray-200">
              <td className="py-2">
                {item.name}
                {item.reason && (
                  <p className="text-xs text-gray-600">
                    <Label name="reason" bilingual={bilingual} />:{" "}
                    {item.reason}
                  </p>
                )}
                <p className="text-xs text-gray-600">
                  <Money amount={item.taxable} currency={currency} />
                </p>
              </td>

              <td className="py-2 text-right tabular-nums">
                {item.ratePercent}%
              </td>

              <td className="py-2 text-right tabular-nums">
                <Money amount={item.tax} currency={currency} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-4 space-y-2">
        <div className="flex justify-between gap-4">
          <dt>
            <Label name="netAmount" bilingual={bilingual} />
          </dt>
          <dd>
            <Money amount={net} currency={currency} />
          </dd>
        </div>

        <div className="flex justify-between gap-4">
          <dt>
            <Label name="vat" bilingual={bilingual} />
          </dt>
          <dd>
            <Money amount={tax} currency={currency} />
          </dd>
        </div>

        <div className="flex justify-between gap-4 border-t-2 border-black pt-3 text-lg font-bold">
          <dt>
            <Label name="total" bilingual={bilingual} />
          </dt>
          <dd>
            <Money amount={total} currency={currency} />
          </dd>
        </div>
      </dl>
    </section>
  );
}

function CreditNoteDetails({
  creditNote,
  currency,
  bilingual,
}: {
  creditNote: NonNullable<InvoiceSheetProps["creditNote"]>;
  currency: string;
  bilingual: boolean;
}) {
  return (
    <section className="mb-6 border-t border-gray-400 pt-4">
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="font-semibold">
            <Label name="originalInvoice" bilingual={bilingual} />
          </dt>
          <dd>{creditNote.originalNumber}</dd>
        </div>

        <div>
          <dt className="font-semibold">
            <Label name="reason" bilingual={bilingual} />
          </dt>
          <dd>{creditNote.reason}</dd>
        </div>

        {creditNote.rounding !== 0n && (
          <div className="flex justify-between gap-4">
            <dt>
              <Label name="rounding" bilingual={bilingual} />
            </dt>
            <dd>
              <Money
                amount={creditNote.rounding}
                currency={currency}
              />
            </dd>
          </div>
        )}

        <div className="flex justify-between gap-4 border-t border-black pt-3 font-bold">
          <dt>
            <Label name="amountDue" bilingual={bilingual} />
          </dt>
          <dd>
            <Money
              amount={creditNote.amountDue}
              currency={currency}
            />
          </dd>
        </div>
      </dl>
    </section>
  );
}

function InvoiceNotes({
  notes,
  bilingual,
}: {
  notes: string | null | undefined;
  bilingual: boolean;
}) {
  if (!notes) return null;

  return (
    <section className="mt-6 border-t border-gray-300 pt-3">
      <h2 className="mb-2 font-bold">
        <Label name="notes" bilingual={bilingual} />
      </h2>
      <p className="whitespace-pre-wrap text-sm">{notes}</p>
    </section>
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
    type,
    bilingual,
    seller,
    customer,
    lines,
    taxes,
    net,
    tax,
    total,
    currency,
    creditNote,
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

          @media print {
            .invoice-sheet {
              width: 100%;
              max-width: none;
              margin: 0;
              padding: 0;
              color: black;
              background: white;
            }

            .invoice-sheet tr {
              break-inside: avoid;
              page-break-inside: avoid;
            }

            .invoice-sheet thead {
              display: table-header-group;
            }
          }
        `}
      </style>

      <article
        className="invoice-sheet mx-auto w-full max-w-[210mm] bg-white p-8 text-black"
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
        />

        <InvoiceLines
          lines={lines}
          currency={currency}
          bilingual={bilingual}
        />

        <InvoiceTotals
          taxes={taxes}
          net={net}
          tax={tax}
          total={total}
          currency={currency}
          bilingual={bilingual}
        />

        {type === "credit_note" && creditNote && (
          <CreditNoteDetails
            creditNote={creditNote}
            currency={currency}
            bilingual={bilingual}
          />
        )}

        <InvoiceNotes
          notes={notes}
          bilingual={bilingual}
        />
      </article>
    </>
  );
}
