export type Priority = 'low' | 'medium' | 'high'
export type MemberRole = 'owner' | 'member'

export type Task = {
  id: number
  boardId: number
  columnId: number
  title: string
  description: string
  priority: Priority
  dueDate: string | null
  assigneeId: number | null
  createdBy: number
  position: number
  createdAt: string
  updatedAt: string
  assigneeName?: string | null
  assigneeEmail?: string | null
}

export type Member = {
  id: number
  name: string
  email: string
  role: MemberRole
}

export type BoardColumn = {
  id: number
  boardId: number
  name: string
  position: number
  tasks: Task[]
}

export type Board = {
  id: number
  name: string
  description: string
  ownerId: number
  createdAt: string
  role?: MemberRole
  taskCount?: number
  memberCount?: number
  members: Member[]
  columns: BoardColumn[]
}

export type User = { id: number; name: string; email: string }
export type Comment = { id: number; taskId: number; userId: number; content: string; createdAt: string; authorName: string }
export type Activity = { id: number; action: string; createdAt: string; userName: string }

export async function apiRequest<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(url, { ...init, headers, credentials: 'same-origin' })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.')
  return result as T
}

export async function swrFetcher<T = any>(url: string): Promise<T> {
  return apiRequest<T>(url)
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}

export function formatShortDate(value: string | null) {
  if (!value) return 'No date'
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`))
}

export function isOverdue(task: Task, lastColumn: boolean) {
  return Boolean(task.dueDate && !lastColumn && task.dueDate < new Date().toISOString().slice(0, 10))
}

export function relativeTime(value: string) {
  const date = new Date(value)
  const delta = Date.now() - date.getTime()
  if (delta < 60_000) return 'just now'
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date)
}
