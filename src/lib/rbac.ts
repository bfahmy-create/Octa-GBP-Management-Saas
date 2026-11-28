// Roles and permissions. A membership has a role plus either all locations or a list.

export type Role = "OWNER" | "ADMIN" | "MANAGER" | "RESPONDER" | "VIEWER";

export type Permission =
  | "billing.manage"
  | "workspace.manage"
  | "team.manage"
  | "google.connect"
  | "locations.edit"
  | "reviews.reply"
  | "autoreply.manage"
  | "posts.publish"
  | "keywords.manage"
  | "links.manage"
  | "reports.view"
  | "audit.view";

const MATRIX: Record<Role, Permission[]> = {
  OWNER: [
    "billing.manage", "workspace.manage", "team.manage", "google.connect", "locations.edit",
    "reviews.reply", "autoreply.manage", "posts.publish", "keywords.manage", "links.manage", "reports.view", "audit.view",
  ],
  ADMIN: [
    "workspace.manage", "team.manage", "google.connect", "locations.edit", "reviews.reply",
    "autoreply.manage", "posts.publish", "keywords.manage", "links.manage", "reports.view", "audit.view",
  ],
  MANAGER: ["locations.edit", "reviews.reply", "posts.publish", "keywords.manage", "links.manage", "reports.view"],
  RESPONDER: ["reviews.reply", "reports.view"],
  VIEWER: ["reports.view"],
};

export const ROLES: Role[] = ["OWNER", "ADMIN", "MANAGER", "RESPONDER", "VIEWER"];

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return MATRIX[role];
}

/** A member may only grant roles at or below their own (owners can grant anything). */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (!can(actor, "team.manage")) return false;
  if (actor === "OWNER") return true;
  return ROLES.indexOf(target) > ROLES.indexOf(actor);
}

export interface AccessScope {
  role: Role;
  allLocations: boolean;
  locationIds: string[];
}

/** Prisma `where` fragment restricting rows to the locations a member may see. */
export function locationFilter(scope: AccessScope): { id?: { in: string[] } } {
  return scope.allLocations ? {} : { id: { in: scope.locationIds } };
}

export function canAccessLocation(scope: AccessScope, locationId: string): boolean {
  return scope.allLocations || scope.locationIds.includes(locationId);
}
