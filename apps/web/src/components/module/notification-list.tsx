import Link from "next/link";
import { t } from "@orbit/core/i18n";
import { Button, EmptyState } from "@orbit/ui";
import { relativeTime } from "./relative-time";

export type NotificationItem = {
  id: string;
  title: string;
  detail: string | null;
  href: string | null;
  createdAt: Date;
  read: boolean;
};

export function openNotification(
  id: string,
  onOpen?: (id: string) => void,
): void {
  onOpen?.(id);
}

function safeNotificationHref(href: string | null): string | null {
  if (!href || !href.startsWith("/") || href.startsWith("//") || href.startsWith("/\\")) {
    return null;
  }

  return href;
}

export function NotificationList(props: {
  items: NotificationItem[];
  onOpen?: (id: string) => void;
  onMarkAllRead?: () => void;
  now?: Date;
}): React.ReactNode {
  const { items, onOpen, onMarkAllRead, now = new Date() } = props;
  const unreadCount = items.filter((item) => !item.read).length;

  if (items.length === 0) {
    return <EmptyState title={t("notifications.empty")} />;
  }

  return (
    <section className="min-w-0 space-y-3">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="font-semibold">{t("notifications.title")}</h2>
          <span className="text-sm text-text-muted">
            {t("notifications.unreadCount", { count: unreadCount })}
          </span>
        </div>

        {unreadCount > 0 && onMarkAllRead ? (
          <Button variant="secondary" onClick={onMarkAllRead}>
            {t("notifications.markAllRead")}
          </Button>
        ) : null}
      </header>

      <ol
        aria-label={t("notifications.title")}
        className="flex min-w-0 flex-col divide-y divide-border"
      >
        {items.map((item) => {
          const href = safeNotificationHref(item.href);

          return (
            <li key={item.id} className="flex min-w-0 flex-col gap-1 py-3">
              <div className="min-w-0 break-words [overflow-wrap:anywhere]">
                {href ? (
                  <Link
                    href={href}
                    onClick={() => openNotification(item.id, onOpen)}
                    className={`min-w-0 break-words [overflow-wrap:anywhere] ${
                      item.read ? "" : "font-semibold"
                    }`}
                  >
                    {item.title}
                    {!item.read ? (
                      <span className="sr-only"> {t("notifications.unread")}</span>
                    ) : null}
                  </Link>
                ) : (
                  <span
                    className={`min-w-0 break-words [overflow-wrap:anywhere] ${
                      item.read ? "" : "font-semibold"
                    }`}
                  >
                    {item.title}
                    {!item.read ? (
                      <span className="sr-only"> {t("notifications.unread")}</span>
                    ) : null}
                  </span>
                )}
              </div>

              {item.detail ? (
                <p className="min-w-0 break-words [overflow-wrap:anywhere] text-sm text-text-muted">
                  {item.detail}
                </p>
              ) : null}

              <time
                dateTime={item.createdAt.toISOString()}
                className="text-xs text-text-muted tabular-nums"
              >
                {relativeTime(item.createdAt, now)}
              </time>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
