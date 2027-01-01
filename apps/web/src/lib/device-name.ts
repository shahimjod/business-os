import { t } from "@orbit/core/i18n";

// The order matters: Edge, Opera and Samsung also say "Chrome", Chrome also says "Safari", Android also says "Linux".
const BROWSERS = [[/Edg/, "Edge"], [/OPR\//, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]] as const;
const SYSTEMS = [[/Windows/, "Windows"], [/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Mac OS X/, "Mac"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]] as const;

/** "Chrome on Windows" from what the browser says about itself; only to recognize the own devices, never for a decision. */
export function deviceName(userAgent: string | null): string {
  const find = (list: readonly (readonly [RegExp, string])[]) => list.find(([re]) => re.test(userAgent ?? ""))?.[1];
  return t("account.device", { browser: find(BROWSERS) ?? t("account.device.browser"), system: find(SYSTEMS) ?? t("account.device.system") });
}
