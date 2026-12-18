import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

export const users = pgTable('taskboard_users', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(), name: text('name').notNull(), email: text('email').notNull(), passwordHash: text('password_hash').notNull(), createdAt: createdAt(),
})
export const boards = pgTable('taskboard_boards', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(), name: text('name').notNull(), description: text('description').notNull().default(''), ownerId: integer('owner_id').notNull(), createdAt: createdAt(),
})
export const members = pgTable('taskboard_board_members', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(), boardId: integer('board_id').notNull(), userId: integer('user_id').notNull(), role: text('role').notNull(),
})
export const columns = pgTable('taskboard_columns', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(), boardId: integer('board_id').notNull(), name: text('name').notNull(), position: integer('position').notNull().default(0),
})
export const tasks = pgTable('taskboard_tasks', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(), boardId: integer('board_id').notNull(), columnId: integer('column_id').notNull(), title: text('title').notNull(), description: text('description').notNull().default(''), priority: text('priority').notNull().default('medium'), dueDate: text('due_date'), assigneeId: integer('assignee_id'), createdBy: integer('created_by').notNull(), position: integer('position').notNull().default(0), createdAt: createdAt(), updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
export const comments = pgTable('taskboard_comments', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(), taskId: integer('task_id').notNull(), userId: integer('user_id').notNull(), content: text('content').notNull(), createdAt: createdAt(),
})
export const activity = pgTable('taskboard_activity_log', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(), taskId: integer('task_id').notNull(), userId: integer('user_id').notNull(), action: text('action').notNull(), createdAt: createdAt(),
})
