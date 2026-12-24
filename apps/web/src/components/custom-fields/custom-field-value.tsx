import { t } from "@orbit/core/i18n";
import type { RecordCustomFields } from "./load";

/** A formatted value; line breaks of a long text are kept. */
export function CustomFieldValue({ label, text }: { label: string; text: string }) {
  return (
    <div className="min-w-0">
      <dt className="break-words text-text-muted">{label}</dt>
      <dd className="break-words whitespace-pre-wrap">{text}</dd>
    </div>
  );
}

/** The "Custom fields" group of a record's Details card. Nothing without definitions. */
export function CustomFieldValues({ custom: { fields, texts }, className }: { custom: RecordCustomFields; className?: string }) {
  if (!fields.defs.length) return null;
  return (
    <div className={className}>
      <h3 className="mb-2 text-sm font-medium">{t("customFields.title")}</h3>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {fields.defs.map((d) => (
          <CustomFieldValue key={d.key} label={d.label} text={texts[d.key]!} />
        ))}
      </dl>
    </div>
  );
}
