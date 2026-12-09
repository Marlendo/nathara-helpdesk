/**
 * Web-compat: `drizzle-orm` query helpers from the SAME drizzle instance as
 * `@openhelpdesk/db` — avoids nominal `SQL` type conflicts between the two
 * patch versions kept in the workspace until the full clean.
 */
export {
  and,
  arrayContains,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
  ne,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from "@openhelpdesk/db";
