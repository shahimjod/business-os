import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  NotificationList,
  openNotification,
  type NotificationItem,
} from "./notification-list";

const now = new Date("2026-12-29T12:00:00.000Z");

const items: NotificationItem[] = [
  {
    id: "1",
    title: "Mariam gave you a task: Call Falcon",
    detail: "Due tomorrow",
    href: "/crm/tasks",
    createdAt: new Date("2026-12-29T11:00:00.000Z"),
    read: false,
  },
  {
    id: "2",
    title: "Your deal was updated",
    detail: null,
    href: null,
    createdAt: new Date("2026-12-29T10:00:00.000Z"),
    read: true,
  },
];

const render = (
  props: Partial<{
    items: NotificationItem[];
    onOpen: (id: string) => void;
    onMarkAllRead: () => void;
    now: Date;
  }> = {},
) =>
  renderToStaticMarkup(
    createElement(NotificationList, {
      items: [],
      now,
      ...props,
    }),
  );

describe("NotificationList", () => {
  it("shows an empty state when there are no notifications", () => {
    const html = render();

    expect(html).toContain("No notifications yet");
  });

  it("renders read and unread notifications", () => {
    const html = render({ items });

    expect(html).toContain("Mariam gave you a task: Call Falcon");
    expect(html).toContain("Your deal was updated");
    expect(html).toContain("Unread");
    expect(html).toContain("1 unread");
  });

  it("shows Mark all as read when unread entries and callback exist", () => {
    const html = render({
      items,
      onMarkAllRead: () => {},
    });

    expect(html).toContain("Mark all as read");
  });

  it("hides Mark all as read when there are no unread entries", () => {
    const html = render({
      items: [{ ...items[1]!, id: "3" }],
      onMarkAllRead: () => {},
    });

    expect(html).not.toContain("Mark all as read");
  });

  it("hides Mark all as read when callback is missing", () => {
    const html = render({ items });

    expect(html).not.toContain("Mark all as read");
  });

  it("renders an entry with href as a link", () => {
    const html = render({ items: [items[0]!] });

    expect(html).toContain('href="/crm/tasks"');
  });

  it("renders an entry without href as plain text", () => {
    const html = render({ items: [items[1]!] });

    expect(html).not.toContain("<a ");
    expect(html).toContain("Your deal was updated");
  });

  it("does not render external or unsafe hrefs as links", () => {
    const invalidItems: NotificationItem[] = [
      { ...items[0]!, id: "3", href: "https://example.com" },
      { ...items[0]!, id: "4", href: "//example.com" },
      { ...items[0]!, id: "5", href: "/\\example.com" },
    ];

    const html = render({ items: invalidItems });

    expect(html).not.toContain("<a ");
    expect(html).toContain("Mariam gave you a task: Call Falcon");
  });

  it("renders notification titles as text, not HTML", () => {
    const html = render({
      items: [{ ...items[0]!, id: "6", title: "<b>x</b>", href: null }],
    });

    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
  });

  it("calls onOpen with the notification ID", () => {
    const onOpen = vi.fn();

    openNotification("1", onOpen);

    expect(onOpen).toHaveBeenCalledExactlyOnceWith("1");
  });

  it("does not fail when onOpen callback is missing", () => {
    expect(() => openNotification("1")).not.toThrow();
  });

  it("wraps long notification text", () => {
    const longTitle = "NotificationWithoutSpaces".repeat(20);

    const html = render({
      items: [{ ...items[0]!, id: "7", title: longTitle }],
    });

    expect(html).toContain("break-words");
    expect(html).toContain(longTitle);
  });

  it("renders a semantic time element", () => {
    const html = render({ items: [items[0]!] });

    expect(html).toContain("<time");
    expect(html).toContain('dateTime="2026-12-29T11:00:00.000Z"');
  });
});
