import { relations } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("UserRole", ["ADMIN", "USER"]);
export const languageEnum = pgEnum("Language", ["EN", "FR"]);
export const reminderTypeEnum = pgEnum("ReminderType", ["TOMORROW", "SEVEN_DAY"]);
export const reminderStatusEnum = pgEnum("ReminderStatus", ["SENT", "FAILED"]);
export const roomStatusEnum = pgEnum("RoomStatus", [
  "AVAILABLE",
  "OCCUPIED",
  "CLEANING",
  "MAINTENANCE",
  "OUT_OF_SERVICE",
]);
export const reservationTypeEnum = pgEnum("ReservationType", ["STAY", "EVENT"]);
export const reservationStatusEnum = pgEnum("ReservationStatus", [
  "CONFIRMED",
  "PENDING",
  "CHECKED_IN",
  "CHECKED_OUT",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
]);
export const paymentStatusEnum = pgEnum("PaymentStatus", ["UNPAID", "PARTIALLY_PAID", "PAID"]);
export const bookingSourceEnum = pgEnum("BookingSource", [
  "BOOKING_COM",
  "AIRBNB",
  "PHONE",
  "WHATSAPP",
  "DIRECT",
  "WALK_IN",
  "OTHER",
]);
export const paymentMethodEnum = pgEnum("PaymentMethod", [
  "CASH",
  "CARD",
  "BANK_TRANSFER",
  "OTHER",
]);
export const eventTypeEnum = pgEnum("EventType", [
  "WEDDING",
  "HENNA",
  "BIRTHDAY",
  "ENGAGEMENT",
  "CORPORATE",
  "PRIVATE_EVENT",
  "DINNER",
  "PHOTOSHOOT",
  "OTHER",
]);

export const users = pgTable("User", {
  id: text("id").primaryKey(),
  uid: text("uid").unique(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  email: text("email").unique(),
  passwordHash: text("passwordHash").notNull(),
  role: userRoleEnum("role").notNull().default("USER"),
  language: languageEnum("language").notNull().default("EN"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("lastLoginAt", { precision: 3 }),
  failedLoginAttempts: integer("failedLoginAttempts").notNull().default(0),
  lockedUntil: timestamp("lockedUntil", { precision: 3 }),
  tokenVersion: integer("tokenVersion").notNull().default(0),
  createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { precision: 3 }).notNull().defaultNow(),
});

export const pushSubscriptions = pgTable(
  "PushSubscription",
  {
    id: text("id").primaryKey(),
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [index("PushSubscription_userId_idx").on(table.userId)]
);

export const notifications = pgTable(
  "Notification",
  {
    id: text("id").primaryKey(),
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    reservationId: text("reservationId"),
    read: boolean("read").notNull().default(false),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index("Notification_userId_read_idx").on(table.userId, table.read),
    index("Notification_createdAt_idx").on(table.createdAt),
    index("Notification_reservationId_idx").on(table.reservationId),
  ]
);

export const reminderLogs = pgTable(
  "ReminderLog",
  {
    id: text("id").primaryKey(),
    reservationId: text("reservationId").notNull(),
    type: reminderTypeEnum("type").notNull(),
    status: reminderStatusEnum("status").notNull().default("SENT"),
    sentAt: timestamp("sentAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("ReminderLog_reservationId_type_key").on(table.reservationId, table.type)]
);

export const auditLogs = pgTable(
  "AuditLog",
  {
    id: text("id").primaryKey(),
    userId: text("userId").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetType: text("targetType"),
    targetId: text("targetId"),
    metadata: text("metadata"),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index("AuditLog_createdAt_idx").on(table.createdAt),
    index("AuditLog_userId_idx").on(table.userId),
  ]
);

export const guests = pgTable(
  "Guest",
  {
    id: text("id").primaryKey(),
    firstName: text("firstName").notNull(),
    lastName: text("lastName").notNull(),
    phone: text("phone"),
    email: text("email"),
    idNumber: text("idNumber"),
    notes: text("notes"),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index("Guest_phone_idx").on(table.phone),
    index("Guest_lastName_firstName_idx").on(table.lastName, table.firstName),
  ]
);

export const roomTypes = pgTable("RoomType", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
});

export const amenities = pgTable("Amenity", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const rooms = pgTable(
  "Room",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    roomTypeId: text("roomTypeId").references(() => roomTypes.id, { onDelete: "set null" }),
    capacity: integer("capacity").notNull().default(2),
    pricePerNight: doublePrecision("pricePerNight").notNull(),
    status: roomStatusEnum("status").notNull().default("AVAILABLE"),
    description: text("description"),
    photos: text("photos"),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [index("Room_status_idx").on(table.status)]
);

export const roomAmenities = pgTable(
  "RoomAmenity",
  {
    roomId: text("roomId")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    amenityId: text("amenityId")
      .notNull()
      .references(() => amenities.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.roomId, table.amenityId] })]
);

export const eventSpaces = pgTable("EventSpace", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  capacity: integer("capacity"),
  description: text("description"),
});

export const reservations = pgTable(
  "Reservation",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    type: reservationTypeEnum("type").notNull(),
    status: reservationStatusEnum("status").notNull().default("PENDING"),
    guestId: text("guestId")
      .notNull()
      .references(() => guests.id),
    roomId: text("roomId").references(() => rooms.id),
    checkIn: timestamp("checkIn", { precision: 3 }),
    checkOut: timestamp("checkOut", { precision: 3 }),
    adults: integer("adults").default(1),
    children: integer("children").default(0),
    eventType: eventTypeEnum("eventType"),
    eventName: text("eventName"),
    eventDate: timestamp("eventDate", { precision: 3 }),
    eventStart: text("eventStart"),
    eventEnd: text("eventEnd"),
    guestCount: integer("guestCount"),
    eventSpaceId: text("eventSpaceId").references(() => eventSpaces.id),
    services: text("services"),
    source: bookingSourceEnum("source").notNull().default("DIRECT"),
    basePrice: doublePrecision("basePrice").notNull().default(0),
    extraCharges: doublePrecision("extraCharges").notNull().default(0),
    discount: doublePrecision("discount").notNull().default(0),
    totalAmount: doublePrecision("totalAmount").notNull().default(0),
    notes: text("notes"),
    createdById: text("createdById").references(() => users.id),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index("Reservation_type_idx").on(table.type),
    index("Reservation_status_idx").on(table.status),
    index("Reservation_checkIn_checkOut_idx").on(table.checkIn, table.checkOut),
    index("Reservation_eventDate_idx").on(table.eventDate),
    index("Reservation_guestId_idx").on(table.guestId),
    index("Reservation_roomId_idx").on(table.roomId),
    index("Reservation_eventSpaceId_idx").on(table.eventSpaceId),
    index("Reservation_createdAt_idx").on(table.createdAt),
  ]
);

export const payments = pgTable(
  "Payment",
  {
    id: text("id").primaryKey(),
    reservationId: text("reservationId")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    amount: doublePrecision("amount").notNull(),
    method: paymentMethodEnum("method").notNull().default("CASH"),
    note: text("note"),
    recordedById: text("recordedById").references(() => users.id),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index("Payment_reservationId_idx").on(table.reservationId),
    index("Payment_createdAt_idx").on(table.createdAt),
  ]
);

export const expenses = pgTable(
  "Expense",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    description: text("description"),
    amount: doublePrecision("amount").notNull(),
    date: timestamp("date", { precision: 3 }).notNull().defaultNow(),
    recordedById: text("recordedById").references(() => users.id),
    createdAt: timestamp("createdAt", { precision: 3 }).notNull().defaultNow(),
  },
  (table) => [index("Expense_date_idx").on(table.date)]
);

export const propertySettings = pgTable("PropertySettings", {
  id: text("id").primaryKey().default("default"),
  propertyName: text("propertyName").notNull().default("Dar Henani"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  currency: text("currency").notNull().default("TND"),
  checkInTime: text("checkInTime").notNull().default("14:00"),
  checkOutTime: text("checkOutTime").notNull().default("12:00"),
  cancellationPolicy: text("cancellationPolicy"),
  defaultDepositPercent: doublePrecision("defaultDepositPercent").notNull().default(30),
  emailNotifications: boolean("emailNotifications").notNull().default(true),
  lowOccupancyAlerts: boolean("lowOccupancyAlerts").notNull().default(false),
  pushNotificationsEnabled: boolean("pushNotificationsEnabled").notNull().default(true),
  tomorrowRemindersEnabled: boolean("tomorrowRemindersEnabled").notNull().default(true),
  sevenDayRemindersEnabled: boolean("sevenDayRemindersEnabled").notNull().default(true),
  updatedAt: timestamp("updatedAt", { precision: 3 }).notNull().defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  reservations: many(reservations),
  payments: many(payments),
  expenses: many(expenses),
  notifications: many(notifications),
  pushSubscriptions: many(pushSubscriptions),
  auditLogs: many(auditLogs),
}));

export const reservationsRelations = relations(reservations, ({ one, many }) => ({
  guest: one(guests, { fields: [reservations.guestId], references: [guests.id] }),
  room: one(rooms, { fields: [reservations.roomId], references: [rooms.id] }),
  eventSpace: one(eventSpaces, { fields: [reservations.eventSpaceId], references: [eventSpaces.id] }),
  createdBy: one(users, { fields: [reservations.createdById], references: [users.id] }),
  payments: many(payments),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  reservation: one(reservations, {
    fields: [payments.reservationId],
    references: [reservations.id],
  }),
  recordedBy: one(users, { fields: [payments.recordedById], references: [users.id] }),
}));
