import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  boolean,
} from "drizzle-orm/pg-core";

// Chat conversations with Jarvis
export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  title: text("title").notNull().default("New session"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Individual messages inside a conversation.
// role: "user" | "assistant" | "tool_call" | "tool_result" | "system"
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  toolName: text("tool_name"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Audit log of every shell command Jarvis requested to run.
// status: "pending" | "approved" | "denied" | "executed" | "error"
export const commandLogs = pgTable("command_logs", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  command: text("command").notNull(),
  status: text("status").notNull().default("pending"),
  output: text("output"),
  exitCode: integer("exit_code"),
  approved: boolean("approved").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type CommandLog = typeof commandLogs.$inferSelect;
