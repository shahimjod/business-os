export const invoiceLabels = {
  taxInvoice: { en: "Tax invoice", ar: "فاتورة ضريبية" },
  invoice: { en: "Invoice", ar: "فاتورة" },
  billOfSupply: { en: "Bill of supply" },
  creditNote: { en: "Credit note", ar: "إشعار دائن" },
  debitNote: { en: "Debit note", ar: "إشعار مدين" },

  number: { en: "Number", ar: "الرقم" },
  issueDate: { en: "Issue date", ar: "تاريخ الإصدار" },
  supplyDate: { en: "Supply date", ar: "تاريخ التوريد" },
  dueDate: { en: "Due date", ar: "تاريخ الاستحقاق" },

  seller: { en: "Seller", ar: "البائع" },
  customer: { en: "Customer", ar: "العميل" },
  address: { en: "Address", ar: "العنوان" },
  taxNumber: { en: "Tax number", ar: "الرقم الضريبي" },
  gstin: { en: "GSTIN" },
  cin: { en: "CIN" },
  identificationNumber: {
    en: "Identification number",
    ar: "رقم الهوية",
  },

  placeOfSupply: { en: "Place of supply" },
  deliveryAddress: { en: "Delivery address" },
  reverseCharge: { en: "Reverse charge" },
  yes: { en: "Yes" },
  no: { en: "No" },

  description: { en: "Description", ar: "الوصف" },
  hsnSac: { en: "HSN/SAC" },
  quantity: { en: "Quantity", ar: "الكمية" },
  unit: { en: "Unit", ar: "الوحدة" },

  unitPriceWithoutVat: {
    en: "Unit price without VAT",
    ar: "سعر الوحدة بدون الضريبة",
  },
  unitPriceWithoutGst: {
    en: "Unit price without GST",
  },

  vatRate: { en: "VAT rate", ar: "نسبة الضريبة" },
  gstRate: { en: "GST rate" },

  netAmount: { en: "Net amount", ar: "المبلغ الصافي" },
  taxableAmount: {
    en: "Taxable amount",
    ar: "المبلغ الخاضع للضريبة",
  },

  vat: { en: "VAT", ar: "ضريبة القيمة المضافة" },
  gst: { en: "GST" },
  cgst: { en: "CGST" },
  sgst: { en: "SGST" },
  utgst: { en: "UTGST" },
  igst: { en: "IGST" },

  total: { en: "Total", ar: "الإجمالي" },
  reason: { en: "Reason", ar: "السبب" },

  originalInvoice: {
    en: "Original invoice",
    ar: "الفاتورة الأصلية",
  },
  originalDate: {
    en: "Original invoice date",
    ar: "تاريخ الفاتورة الأصلية",
  },

  rounding: { en: "Rounding", ar: "التقريب" },
  amountDue: { en: "Amount due", ar: "المبلغ المستحق" },
  amountInWords: { en: "Amount in words" },
  notes: { en: "Notes", ar: "ملاحظات" },
  draft: { en: "Draft", ar: "مسودة" },
  authorisedSignatory: { en: "Authorised signatory" },

  notValidTaxInvoice: {
    en: "Not a valid tax invoice",
    ar: "ليست فاتورة ضريبية صالحة",
  },
} as const;