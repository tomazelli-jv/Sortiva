import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  primaryKey,
  foreignKey,
  check,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const campaigns = sqliteTable(
  "numbered_draws",
  {
    id: text().primaryKey(),
    config: text().notNull(),
    status: text().notNull(),
    version: integer().notNull(),
    updated: integer().notNull(),
    action: text().notNull(),
    ends: integer(),
    winner: integer(),
    participant: text(),
    nonce: text(),
    commitment: text(),
  },
  (t) => [
    index("numbered_updated").on(t.updated),
    check(
      "numbered_status",
      sql`status IN ('draft','published','paused','closed','drawing','cancelled')`,
    ),
    check("numbered_json", sql`json_valid(config)`),
  ],
);

export const orders = sqliteTable(
  "numbered_orders",
  {
    id: text().primaryKey(),
    drawId: text()
      .notNull()
      .references(() => campaigns.id),
    participant: text().notNull(),
    amount: integer().notNull(),
    status: text().notNull(),
    created: integer().notNull(),
    expires: integer().notNull(),
    paid: integer(),
  },
  (t) => [
    uniqueIndex("order_owner").on(t.id, t.drawId, t.participant),
    index("orders_paid").on(t.paid),
    index("orders_created").on(t.created),
    index("order_draw").on(t.drawId, t.status),
    check(
      "order_amount",
      sql`amount>0 AND typeof(amount)='integer' AND expires>created`,
    ),
    check(
      "order_state",
      sql`status IN ('pending','paid','expired','late','refunded','cancelled')`,
    ),
  ],
);
export const tickets = sqliteTable(
  "numbered_tickets",
  {
    drawId: text()
      .notNull()
      .references(() => campaigns.id),
    number: integer().notNull(),
    state: text().notNull(),
    participant: text(),
    orderId: text(),
    reserved: integer(),
    expires: integer(),
    paid: integer(),
  },
  (t) => [
    primaryKey({ columns: [t.drawId, t.number] }),
    foreignKey({
      columns: [t.orderId, t.drawId, t.participant],
      foreignColumns: [orders.id, orders.drawId, orders.participant],
    }),
    index("ticket_summary").on(t.drawId, t.state, t.expires),
    index("ticket_owner").on(t.drawId, t.participant),
    check(
      "ticket_state",
      sql`typeof(number)='integer' AND ((state IN ('available','blocked') AND participant IS NULL AND orderId IS NULL AND paid IS NULL) OR (state IN ('reserved','sold') AND participant IS NOT NULL AND orderId IS NOT NULL AND reserved IS NOT NULL AND expires IS NOT NULL AND expires>reserved AND ((state='sold' AND paid IS NOT NULL AND paid>=reserved AND paid<expires) OR (state='reserved' AND paid IS NULL))))`,
    ),
  ],
);
export const charges = sqliteTable("pix_charges", {
  orderId: text()
    .primaryKey()
    .references(() => orders.id),
  externalId: text().unique().notNull(),
  qr: text(),
  copyPaste: text(),
  expires: integer().notNull(),
  refundId: text().unique(),
  reconciled: integer(),
});
export const events = sqliteTable("pix_events", {
  eventId: text().primaryKey(),
  chargeId: text()
    .notNull()
    .references(() => charges.externalId),
  verifiedAt: integer().notNull(),
  kind: text().notNull(),
  handledAt: integer(),
  payloadHash: text().notNull(),
});
export const auditLog = sqliteTable(
  "numbered_audit",
  {
    seq: integer().primaryKey({ autoIncrement: true }),
    drawId: text().notNull(),
    action: text().notNull(),
    version: integer().notNull(),
    at: integer().notNull(),
    actor: text().notNull(),
    details: text().notNull(),
  },
  (t) => [
    index("admin_activity").on(t.at),
    index("audit_draw").on(t.drawId, t.seq),
  ],
);

export const publicLinks = sqliteTable("numbered_links", {
  drawId: text()
    .primaryKey()
    .references(() => campaigns.id, { onDelete: "cascade" }),
  slug: text().notNull().unique(),
});

export const checkout = sqliteTable(
  "order_details",
  {
    orderId: text()
      .primaryKey()
      .references(() => orders.id),
    code: text().notNull().unique(),
    sessionHash: text().notNull(),
    idem: text().notNull(),
    fingerprint: text().notNull(),
    name: text().notNull(),
    cpfMask: text().notNull(),
    phoneMask: text().notNull(),
    contact: text(),
    mode: text().notNull(),
    quantity: integer().notNull(),
    unit: integer().notNull(),
    numbers: text().notNull(),
    manualCount: integer().notNull(),
    ruleVersion: text().notNull(),
    accepted: integer().notNull(),
    cancelled: integer(),
    actor: text().notNull(),
    drawVersion: integer().notNull(),
  },
  (t) => [
    uniqueIndex("order_replay").on(t.sessionHash, t.idem),
    index("order_name").on(t.name),
    check(
      "valid_numbers",
      sql`quantity>0 AND unit>0 AND json_array_length(numbers)=quantity AND mode IN ('manual','random','mixed')`,
    ),
  ],
);
export const quotas = sqliteTable(
  "order_throttle",
  {
    bucket: text().primaryKey(),
    attempts: integer().notNull(),
    until: integer().notNull(),
  },
  (t) => [index("throttle_until").on(t.until)],
);

export const pixControl = sqliteTable(
  "pix_control",
  {
    orderId: text()
      .primaryKey()
      .references(() => orders.id),
    provider: text().notNull(),
    customer: text(),
    state: text().notNull().default("creating"),
    reason: text(),
    gross: integer(),
    net: integer(),
    refunded: integer().notNull().default(0),
    checked: integer(),
    due: integer().notNull().default(0),
    attempts: integer().notNull().default(0),
    owner: text(),
    lease: integer().default(0),
    closing: text(),
    qrUntil: text(),
  },
  (t) => [index("pix_work").on(t.due, t.lease)],
);
export const pixCustomers = sqliteTable(
  "pix_customers",
  { provider: text(), participant: text(), customer: text() },
  (t) => [primaryKey({ columns: [t.provider, t.participant] })],
);
export const pixUnmatched = sqliteTable("pix_unmatched", {
  eventId: text().primaryKey(),
  externalId: text(),
  kind: text(),
  at: integer(),
  hash: text(),
});
export const pixMock = sqliteTable("pix_mock", {
  ref: text().primaryKey(),
  id: text().unique(),
  value: integer(),
  status: text(),
  paid: integer(),
  offline: integer().default(0),
});

export const buyerSessions = sqliteTable(
  "buyer_sessions",
  {
    hash: text().primaryKey(),
    device: text().notNull(),
    participant: text(),
    recipient: text(),
    expires: integer().notNull(),
    revoked: integer(),
  },
  (t) => [index("buyer_device").on(t.device)],
);
export const buyerOtp = sqliteTable("buyer_otp", {
  pair: text().primaryKey(),
  request: text().notNull().unique(),
  device: text().notNull(),
  participant: text().notNull(),
  recipient: text().notNull(),
  proof: text().notNull(),
  issued: integer().notNull(),
  expires: integer().notNull(),
  attempts: integer().notNull().default(0),
  used: text(),
  sealed: text(),
});
export const drawRuns = sqliteTable(
  "draw_runs",
  {
    id: text().primaryKey(),
    drawId: text()
      .notNull()
      .unique()
      .references(() => campaigns.id),
    closed: integer().notNull(),
    frozen: integer().notNull(),
    total: integer().notNull(),
    rules: text().notNull(),
    actor: text().notNull(),
    engine: text().notNull(),
  },
  () => [check("snapshot_volume", sql`total BETWEEN 1 AND 100000`)],
);
export const drawEntries = sqliteTable(
  "draw_entries",
  {
    run: text()
      .notNull()
      .references(() => drawRuns.id),
    idx: integer().notNull(),
    number: integer().notNull(),
    orderId: text().notNull(),
    buyer: text().notNull(),
    label: text().notNull(),
    mask: text().notNull(),
    paid: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.run, t.idx] }),
    uniqueIndex("entries_number").on(t.run, t.number),
    index("entries_buyer").on(t.run, t.buyer),
  ],
);
export const drawResults = sqliteTable(
  "draw_results",
  {
    run: text()
      .primaryKey()
      .references(() => drawRuns.id),
    idx: integer().notNull(),
    selected: integer().notNull(),
    ends: integer().notNull(),
    hash: text().notNull(),
    nonce: text().notNull(),
    commitment: text().notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.run, t.idx],
      foreignColumns: [drawEntries.run, drawEntries.idx],
    }),
  ],
);
export const drawMarks = sqliteTable(
  "draw_marks",
  {
    run: text()
      .notNull()
      .references(() => drawResults.run),
    kind: text().notNull(),
    at: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.run, t.kind] }),
    check("mark_kind", sql`kind IN ('reveal','publish')`),
  ],
);
export const drawEvents = sqliteTable(
  "draw_events",
  {
    seq: integer().primaryKey({ autoIncrement: true }),
    drawId: text().notNull(),
    action: text().notNull(),
    at: integer().notNull(),
    actor: text().notNull(),
  },
  (t) => [index("draw_events_ref").on(t.drawId, t.at)],
);
export const adminSessions = sqliteTable("admin_sessions", {
  token: text().primaryKey(),
  expires: integer().notNull(),
});
export const adminLog = sqliteTable("admin_log", {
  at: integer().notNull(),
  action: text().notNull(),
});
export const adminConfig = sqliteTable("admin_config", {
  id: integer().primaryKey(),
  settings: text().notNull(),
});
export const adminFees = sqliteTable("admin_fees", {
  orderId: text().primaryKey(),
  fee: integer(),
});
export const adminRefunds = sqliteTable(
  "admin_refunds",
  {
    orderId: text(),
    cumulative: integer(),
    amount: integer().notNull(),
    at: integer(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.cumulative] }),
    index("refunds_date").on(t.at),
  ],
);
export const buyerAccess = sqliteTable("buyer_access", {
  seq: integer().primaryKey({ autoIncrement: true }),
  device: text().notNull(),
  action: text().notNull(),
  at: integer().notNull(),
});
export const buyerHistory = sqliteTable(
  "buyer_history",
  {
    orderId: text()
      .primaryKey()
      .references(() => checkout.orderId, { onDelete: "cascade" }),
    participant: text().notNull(),
    recipient: text(),
    device: text().notNull(),
    created: integer().notNull(),
    code: text().notNull(),
  },
  (t) => [
    index("history_device").on(t.device, t.created, t.code),
    index("history_verified").on(t.participant, t.recipient, t.created, t.code),
  ],
);
