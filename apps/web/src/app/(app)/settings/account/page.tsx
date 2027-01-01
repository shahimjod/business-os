import { headers } from "next/headers";
import { AccountView } from "@/components/settings/account-view";
import { relativeTime } from "@/components/module/relative-time";
import { getMe, listDevices } from "@/lib/account";
import { auth } from "@/lib/auth";
import { deviceName } from "@/lib/device-name";
import { getRequestContext } from "@/lib/request-context";

export const instant = false;

/** Own data only, so every member may open it. */
export default async function AccountPage() {
  const ctx = await getRequestContext();
  const [me, devices, current] = await Promise.all([getMe(ctx), listDevices(ctx.userId!), auth.api.getSession({ headers: await headers() })]);
  return (
    <AccountView
      userId={ctx.userId!}
      name={me.name}
      email={me.email}
      devices={devices.map((d) => ({
        id: d.id,
        name: deviceName(d.userAgent),
        ip: d.ipAddress,
        since: relativeTime(d.createdAt),
        current: d.id === current?.session.id,
      }))}
    />
  );
}
