import type { Grant } from "../rbac/permissions";

export type RequestContext = {
  userId: string | null;
  tenantId: string;
  grants: Grant[];
  teamUserIds: string[];
  via: "ui" | "api" | "ai" | "workflow" | "system";
  ip?: string;
  userAgent?: string;
};
