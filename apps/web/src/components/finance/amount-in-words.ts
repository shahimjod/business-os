
const ONES = new Map<bigint, string>([
  [0n, "Zero"],
  [1n, "One"],
  [2n, "Two"],
  [3n, "Three"],
  [4n, "Four"],
  [5n, "Five"],
  [6n, "Six"],
  [7n, "Seven"],
  [8n, "Eight"],
  [9n, "Nine"],
  [10n, "Ten"],
  [11n, "Eleven"],
  [12n, "Twelve"],
  [13n, "Thirteen"],
  [14n, "Fourteen"],
  [15n, "Fifteen"],
  [16n, "Sixteen"],
  [17n, "Seventeen"],
  [18n, "Eighteen"],
  [19n, "Nineteen"],
]);

const TENS = new Map<bigint, string>([
  [2n, "Twenty"],
  [3n, "Thirty"],
  [4n, "Forty"],
  [5n, "Fifty"],
  [6n, "Sixty"],
  [7n, "Seventy"],
  [8n, "Eighty"],
  [9n, "Ninety"],
]);

const CRORE = 10_000_000n;
const LAKH = 100_000n;
const THOUSAND = 1_000n;
const HUNDRED = 100n;

function underHundred(value: bigint): string {
  if (value < 20n) {
    return ONES.get(value)!;
  }

  const tens = value / 10n;
  const ones = value % 10n;
  const tensWord = TENS.get(tens)!;

  return ones === 0n
    ? tensWord
    : `${tensWord}-${ONES.get(ones)!}`;
}

function underThousand(value: bigint): string {
  if (value < HUNDRED) {
    return underHundred(value);
  }

  const hundreds = value / HUNDRED;
  const remainder = value % HUNDRED;

  const result = `${ONES.get(hundreds)!} Hundred`;

  return remainder === 0n
    ? result
    : `${result} ${underHundred(remainder)}`;
}

function numberToIndianWords(value: bigint): string {
  if (value < THOUSAND) {
    return underThousand(value);
  }

  const parts: string[] = [];

  const crores = value / CRORE;
  const afterCrores = value % CRORE;

  if (crores > 0n) {
    parts.push(`${numberToIndianWords(crores)} Crore`);
  }

  const lakhs = afterCrores / LAKH;
  const afterLakhs = afterCrores % LAKH;

  if (lakhs > 0n) {
    parts.push(`${underThousand(lakhs)} Lakh`);
  }

  const thousands = afterLakhs / THOUSAND;
  const afterThousands = afterLakhs % THOUSAND;

  if (thousands > 0n) {
    parts.push(`${underThousand(thousands)} Thousand`);
  }

  if (afterThousands > 0n) {
    parts.push(underThousand(afterThousands));
  }

  return parts.join(" ");
}

/** Amount in paise (1 rupee = 100 paise) as English words in the Indian system. */
export function amountInWordsInr(paise: bigint): string {
  if (paise < 0n) {
    throw new RangeError("Amount cannot be negative");
  }

  const rupees = paise / 100n;
  const remainingPaise = paise % 100n;

  let result = `Rupees ${numberToIndianWords(rupees)}`;

  if (remainingPaise > 0n) {
    result += ` and Paise ${underHundred(remainingPaise)}`;
  }

  return `${result} Only`;
}
