
export type GstinResult = {
  gstin: string;
  stateCode: string;
};

// Codes: https://einvoice1.gst.gov.in/Documents/EINVOICE_SCHEMA.xlsx, sheet "Master Codes". 21 may have its old name (Orissa) there; Odisha is the official name since 2011.
export const GST_STATES: readonly { code: string; name: string }[] = [
  { code: "01", name: "JAMMU AND KASHMIR" },
  { code: "02", name: "HIMACHAL PRADESH" },
  { code: "03", name: "PUNJAB" },
  { code: "04", name: "CHANDIGARH" },
  { code: "05", name: "UTTARAKHAND" },
  { code: "06", name: "HARYANA" },
  { code: "07", name: "DELHI" },
  { code: "08", name: "RAJASTHAN" },
  { code: "09", name: "UTTAR PRADESH" },
  { code: "10", name: "BIHAR" },
  { code: "11", name: "SIKKIM" },
  { code: "12", name: "ARUNACHAL PRADESH" },
  { code: "13", name: "NAGALAND" },
  { code: "14", name: "MANIPUR" },
  { code: "15", name: "MIZORAM" },
  { code: "16", name: "TRIPURA" },
  { code: "17", name: "MEGHALAYA" },
  { code: "18", name: "ASSAM" },
  { code: "19", name: "WEST BENGAL" },
  { code: "20", name: "JHARKHAND" },
  { code: "21", name: "ODISHA" },
  { code: "22", name: "CHHATTISGARH" },
  { code: "23", name: "MADHYA PRADESH" },
  { code: "24", name: "GUJARAT" },
  { code: "26", name: "DADRA AND NAGAR HAVELI & DAMAN AND DIU" },
  { code: "27", name: "MAHARASHTRA" },
  { code: "29", name: "KARNATAKA" },
  { code: "30", name: "GOA" },
  { code: "31", name: "LAKSHADWEEP" },
  { code: "32", name: "KERALA" },
  { code: "33", name: "TAMIL NADU" },
  { code: "34", name: "PUDUCHERRY" },
  { code: "35", name: "ANDAMAN AND NICOBAR" },
  { code: "36", name: "TELANGANA" },
  { code: "37", name: "ANDHRA PRADESH" },
  { code: "38", name: "LADAKH" },
  { code: "96", name: "OTHER COUNTRIES" },
  { code: "97", name: "OTHER TERRITORY" },
];

const CHARACTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function characterValue(character: string): number {
  return CHARACTERS.indexOf(character);
}

function calculateCheckCharacter(first14: string): string {
  let sum = 0;

  for (let i = 0; i < first14.length; i++) {
    const value = characterValue(first14[i]!);
    const product = value * (i % 2 === 0 ? 1 : 2);

    sum += Math.floor(product / 36) + (product % 36);
  }

  const checkValue = (36 - (sum % 36)) % 36;
  return CHARACTERS[checkValue]!;
}

export function parseGstin(input: string): GstinResult | null {
  const gstin = input.trim().toUpperCase();

  if (!/^[0-9]{2}[0-9A-Z]{13}$/.test(gstin)) {
    return null;
  }

  const stateCode = gstin.slice(0, 2);

  const validState = GST_STATES.some(
    (state) => state.code === stateCode && state.code !== "96",
  );

  if (!validState) {
    return null;
  }

  const expectedCheckCharacter = calculateCheckCharacter(
    gstin.slice(0, 14),
  );

  if (gstin[14] !== expectedCheckCharacter) {
    return null;
  }

  return { gstin, stateCode };
}
