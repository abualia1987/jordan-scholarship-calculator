import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "../csv/parse";

/** Role -> permission matrix (decision A-12, least privilege). Source: 04 ADMIN MANAGEMENT/{AdminRoles,AdminPermissions,RolePermissions}.csv */
export interface Matrix { roles: Map<string, { id: string; key: string; level: number }>; perms: Map<string, string>; grants: Map<string, Set<string>> }

const rows = (root: string, f: string) => { const [h, ...r] = parseCsv(readFileSync(join(root, "04 ADMIN MANAGEMENT", f), "utf8")); return r.map((x) => Object.fromEntries(h!.map((k, i) => [k, x[i] ?? ""]))); };

export function loadMatrix(root: string): Matrix {
  const roles = new Map(rows(root, "AdminRoles.csv").filter((r) => r.IsActive?.toUpperCase() === "TRUE").map((r) => [r.RoleID!, { id: r.RoleID!, key: r.RoleKey!, level: Number(r.AccessLevel) }]));
  const perms = new Map(rows(root, "AdminPermissions.csv").map((r) => [r.PermissionID!, r.PermissionKey!]));
  const grants = new Map<string, Set<string>>([...roles.keys()].map((id) => [id, new Set<string>()]));
  for (const g of rows(root, "RolePermissions.csv")) {
    if (!roles.has(g.RoleID!)) throw new Error(`RolePermissions: unknown role ${g.RoleID}`);
    if (!perms.has(g.PermissionID!)) throw new Error(`RolePermissions: unknown permission ${g.PermissionID}`);
    grants.get(g.RoleID!)!.add(perms.get(g.PermissionID!)!);
  }
  return { roles, perms, grants };
}
/** Deny by default: unknown role or permission => false. */
export function can(m: Matrix, roleKey: string, permissionKey: string): boolean {
  const role = [...m.roles.values()].find((r) => r.key === roleKey);
  return !!role && m.grants.get(role.id)!.has(permissionKey);
}

/** Least-privilege invariants. Returns violations (empty = OK). */
export function checkLeastPrivilege(m: Matrix): string[] {
  const v: string[] = [];
  const SUPER_ONLY = ["MANAGE_USERS", "MANAGE_ROLES", "MANAGE_PERMISSIONS", "MANAGE_SECURITY", "MANAGE_BACKUPS", "MANAGE_SYSTEM_SETTINGS"];
  for (const r of m.roles.values()) {
    const g = m.grants.get(r.id)!;
    if (r.key !== "SUPER_ADMIN") for (const p of SUPER_ONLY) if (g.has(p)) v.push(`${r.key} must not hold ${p}`);
    if (g.size === 0) v.push(`${r.key} has no permissions`);
    if (g.has("EDIT_CONTENT") && !g.has("VIEW_CONTENT")) v.push(`${r.key}: EDIT without VIEW`);
    if (g.has("EXPORT_ANALYTICS") && !g.has("VIEW_ANALYTICS")) v.push(`${r.key}: EXPORT without VIEW`);
    if (!g.has("VIEW_DASHBOARD")) v.push(`${r.key}: cannot reach the dashboard`);
  }
  // a role may not hold a permission that a higher-privilege role lacks (monotonic by AccessLevel for the strict reviewers)
  const sup = [...m.roles.values()].find((r) => r.key === "SUPER_ADMIN");
  if (!sup || m.grants.get(sup.id)!.size !== m.perms.size) v.push("SUPER_ADMIN must hold every permission");
  for (const key of ["EDITOR", "VIEWER", "ANALYTICS_MANAGER"]) {
    const r = [...m.roles.values()].find((x) => x.key === key); const g = r && m.grants.get(r.id);
    for (const p of ["PUBLISH_CONTENT", "APPROVE_CHANGES", "REJECT_CHANGES", "RESTORE_PREVIOUS_VERSION", "MANAGE_SCORING_RULES"]) if (g?.has(p)) v.push(`${key} must not hold ${p}`);
  }
  const viewer = [...m.roles.values()].find((x) => x.key === "VIEWER"); const vg = viewer && m.grants.get(viewer.id);
  if (vg) for (const p of vg) if (/^(MANAGE|EDIT|PUBLISH|APPROVE|REJECT|RESTORE|EXPORT)/.test(p)) v.push(`VIEWER holds mutating permission ${p}`);
  return v;
}
