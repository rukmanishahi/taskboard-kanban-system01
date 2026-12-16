import bcrypt from 'bcryptjs'
import jwt, { type JwtPayload } from 'jsonwebtoken'
import { and, asc, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import { db } from '@/lib/neon-db'
import { activity, boards, columns, comments, members, tasks, users } from '@/lib/taskboard-schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type User = { id: number; name: string; email: string }
type Body = Record<string, any>
class ApiError extends Error { constructor(public status: number, message: string) { super(message) } }

function secret() {
  const value = process.env.JWT_SECRET
  if (!value || value.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.')
  return value
}
function json(data: unknown, status = 200, headers?: HeadersInit) {
  const result = new Headers(headers)
  result.set('Cache-Control', 'no-store')
  return Response.json(data, { status, headers: result })
}
function cookie(token?: string) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return token ? `taskboard_token=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}` : `taskboard_token=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
}
function session(user: User) { return jwt.sign({ sub: String(user.id), email: user.email }, secret(), { expiresIn: '7d' }) }
async function currentUser(request: Request): Promise<User> {
  const authorization = request.headers.get('authorization')
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : (request.headers.get('cookie') ?? '').split(';').map((s) => s.trim()).find((s) => s.startsWith('taskboard_token='))?.slice('taskboard_token='.length)
  if (!token) throw new ApiError(401, 'Please sign in to continue.')
  let id: number
  try { id = Number((jwt.verify(token, secret(), { algorithms: ['HS256'] }) as JwtPayload).sub) } catch { throw new ApiError(401, 'Your session has expired. Please sign in again.') }
  if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(401, 'Your session has expired. Please sign in again.')
  const [user] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, id))
  if (!user) throw new ApiError(401, 'Your session has expired. Please sign in again.')
  return user
}
async function bodyOf(request: Request): Promise<Body> {
  try { const value = await request.json(); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); return value } catch { throw new ApiError(400, 'Please send a valid JSON body.') }
}
function text(value: unknown, field: string, max: number, required = false) {
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be text.`)
  const result = value.trim()
  if ((required && !result) || result.length > max) throw new ApiError(400, `${field} is required and must be ${max} characters or fewer.`)
  return result
}
function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}
function positiveId(value: unknown) {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, 'Invalid identifier.')
  return id
}
async function membership(boardId: number, userId: number) {
  const [member] = await db.select().from(members).where(and(eq(members.boardId, boardId), eq(members.userId, userId)))
  if (!member) throw new ApiError(403, 'You do not have access to this board.')
  return member
}
async function boardColumn(columnId: number, userId: number) {
  const [column] = await db.select().from(columns).where(eq(columns.id, columnId))
  if (!column) throw new ApiError(404, 'Column not found.')
  const member = await membership(column.boardId, userId)
  return { column, member }
}
async function boardTask(taskId: number, userId: number) {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId))
  if (!task) throw new ApiError(404, 'Task not found.')
  const member = await membership(task.boardId, userId)
  return { task, member }
}
async function taskDetails(taskId: number) {
  const [row] = await db.select({ task: tasks, assigneeName: users.name, assigneeEmail: users.email }).from(tasks).leftJoin(users, eq(users.id, tasks.assigneeId)).where(eq(tasks.id, taskId))
  if (!row) throw new ApiError(404, 'Task not found.')
  return { ...row.task, assigneeName: row.assigneeName, assigneeEmail: row.assigneeEmail }
}
async function boardMembers(boardId: number) {
  return db.select({ id: users.id, name: users.name, email: users.email, role: members.role }).from(members).innerJoin(users, eq(members.userId, users.id)).where(eq(members.boardId, boardId)).orderBy(asc(users.name))
}
async function boardDetails(boardId: number, userId: number) {
  await membership(boardId, userId)
  const [board] = await db.select().from(boards).where(eq(boards.id, boardId))
  if (!board) throw new ApiError(404, 'Board not found.')
  const boardColumns = await db.select().from(columns).where(eq(columns.boardId, boardId)).orderBy(asc(columns.position))
  const boardTasks = await db.select({ task: tasks, assigneeName: users.name, assigneeEmail: users.email }).from(tasks).leftJoin(users, eq(tasks.assigneeId, users.id)).where(eq(tasks.boardId, boardId)).orderBy(asc(tasks.position), asc(tasks.id))
  return { ...board, members: await boardMembers(boardId), columns: boardColumns.map((column) => ({ ...column, tasks: boardTasks.filter((row) => row.task.columnId === column.id).map((row) => ({ ...row.task, assigneeName: row.assigneeName, assigneeEmail: row.assigneeEmail })) })) }
}
async function dispatch(request: Request) {
  try {
    const url = new URL(request.url)
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
    const method = request.method.toUpperCase()
    if (parts[0] === 'auth' && parts[1] === 'register' && method === 'POST') {
      const body = await bodyOf(request)
      const name = text(body.name, 'Name', 80, true)
      const email = text(body.email, 'Email', 254, true).toLowerCase()
      const password = typeof body.password === 'string' ? body.password : ''
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Enter a valid email address.')
      if (password.length < 8 || password.length > 128) throw new ApiError(400, 'Password must be between 8 and 128 characters.')
      secret()
      try {
        const [user] = await db.insert(users).values({ name, email, passwordHash: await bcrypt.hash(password, 12) }).returning({ id: users.id, name: users.name, email: users.email })
        const token = session(user)
        return json({ user, token }, 201, { 'Set-Cookie': cookie(token) })
      } catch (error) {
        if ((error as { code?: string }).code === '23505' || (error as { cause?: { code?: string } }).cause?.code === '23505') throw new ApiError(409, 'An account with that email already exists.')
        throw error
      }
    }
    if (parts[0] === 'auth' && parts[1] === 'login' && method === 'POST') {
      const body = await bodyOf(request)
      const email = text(body.email, 'Email', 254, true).toLowerCase()
      const password = typeof body.password === 'string' ? body.password : ''
      if (!password || password.length > 128) throw new ApiError(400, 'Password is required and must be 128 characters or fewer.')
      const [record] = await db.select().from(users).where(eq(users.email, email))
      if (!record || !(await bcrypt.compare(password, record.passwordHash))) throw new ApiError(401, 'That email and password do not match.')
      const user = { id: record.id, name: record.name, email: record.email }
      const token = session(user)
      return json({ user, token }, 200, { 'Set-Cookie': cookie(token) })
    }
    if (parts[0] === 'auth' && parts[1] === 'logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': cookie() })
    if (parts[0] === 'auth' && parts[1] === 'me' && method === 'GET') return json({ user: await currentUser(request) })
    const user = await currentUser(request)
    if (parts[0] === 'boards' && parts.length === 1 && method === 'GET') {
      const results = await db.select({ board: boards, role: members.role }).from(boards).innerJoin(members, eq(members.boardId, boards.id)).where(eq(members.userId, user.id)).orderBy(desc(boards.createdAt), desc(boards.id))
      const list = await Promise.all(results.map(async ({ board, role }) => {
        const [taskCount] = await db.select({ value: count() }).from(tasks).where(eq(tasks.boardId, board.id))
        const boardPeople = await boardMembers(board.id)
        return { ...board, role, taskCount: taskCount.value, memberCount: boardPeople.length, members: boardPeople }
      }))
      return json({ boards: list })
    }
    if (parts[0] === 'boards' && parts.length === 1 && method === 'POST') {
      const body = await bodyOf(request)
      const name = text(body.name, 'Board name', 120, true)
      const description = body.description === undefined ? '' : text(body.description, 'Description', 1000)
      const id = await db.transaction(async (tx) => {
        const [board] = await tx.insert(boards).values({ name, description, ownerId: user.id }).returning({ id: boards.id })
        await tx.insert(members).values({ boardId: board.id, userId: user.id, role: 'owner' })
        await tx.insert(columns).values(['To do', 'In progress', 'Done'].map((name, position) => ({ boardId: board.id, name, position })))
        return board.id
      })
      return json({ board: await boardDetails(id, user.id) }, 201)
    }
    if (parts[0] === 'boards' && parts[1] && /^\d+$/.test(parts[1])) {
      const boardId = positiveId(parts[1])
      const member = await membership(boardId, user.id)
      if (parts.length === 2 && method === 'GET') return json({ board: await boardDetails(boardId, user.id) })
      if (parts.length === 2 && method === 'PUT') {
        if (member.role !== 'owner') throw new ApiError(403, 'Only the board owner can edit this board.')
        const body = await bodyOf(request)
        await db.update(boards).set({ name: text(body.name, 'Board name', 120, true), description: body.description === undefined ? '' : text(body.description, 'Description', 1000) }).where(and(eq(boards.id, boardId), eq(boards.ownerId, user.id)))
        return json({ board: await boardDetails(boardId, user.id) })
      }
      if (parts.length === 2 && method === 'DELETE') {
        if (member.role !== 'owner') throw new ApiError(403, 'Only the board owner can delete this board.')
        await db.delete(boards).where(and(eq(boards.id, boardId), eq(boards.ownerId, user.id)))
        return json({ ok: true })
      }
      if (parts[2] === 'members' && parts.length === 3 && method === 'POST') {
        if (member.role !== 'owner') throw new ApiError(403, 'Only the board owner can add members.')
        const body = await bodyOf(request)
        const email = text(body.email, 'Email', 254, true).toLowerCase()
        const [invited] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.email, email))
        if (!invited) throw new ApiError(404, 'No TaskBoard account uses that email yet.')
        const [inserted] = await db.insert(members).values({ boardId, userId: invited.id, role: 'member' }).onConflictDoNothing().returning()
        if (!inserted) throw new ApiError(409, 'That person is already on this board.')
        return json({ member: { ...invited, role: 'member' } }, 201)
      }
      if (parts[2] === 'members' && parts[3] && parts.length === 4 && method === 'DELETE') {
        if (member.role !== 'owner') throw new ApiError(403, 'Only the board owner can remove members.')
        const memberId = positiveId(parts[3])
        const [target] = await db.select().from(members).where(and(eq(members.boardId, boardId), eq(members.userId, memberId)))
        if (!target) throw new ApiError(404, 'Board member not found.')
        if (target.role === 'owner') throw new ApiError(400, 'The board owner cannot be removed.')
        await db.transaction(async (tx) => {
          await tx.update(tasks).set({ assigneeId: null }).where(and(eq(tasks.boardId, boardId), eq(tasks.assigneeId, memberId)))
          await tx.delete(members).where(and(eq(members.boardId, boardId), eq(members.userId, memberId)))
        })
        return json({ ok: true })
      }
      if (parts[2] === 'columns' && parts.length === 3 && method === 'POST') {
        const body = await bodyOf(request)
        const name = text(body.name, 'Column name', 80, true)
        const [result] = await db.select({ value: count() }).from(columns).where(eq(columns.boardId, boardId))
        const [column] = await db.insert(columns).values({ boardId, name, position: result.value }).returning()
        return json({ column: { ...column, tasks: [] } }, 201)
      }
      if (parts[2] === 'tasks' && parts.length === 3 && method === 'GET') {
        const filters = [eq(tasks.boardId, boardId)]
        const query = url.searchParams.get('q')?.trim()
        if (query) { const escaped = `%${query.replace(/[\\%_]/g, '\\$&')}%`; filters.push(or(ilike(tasks.title, escaped), ilike(tasks.description, escaped))!) }
        const priority = url.searchParams.get('priority')
        if (priority && ['low', 'medium', 'high'].includes(priority)) filters.push(eq(tasks.priority, priority))
        const assignee = url.searchParams.get('assignee')
        if (assignee === 'me') filters.push(eq(tasks.assigneeId, user.id))
        else if (assignee === 'unassigned') filters.push(isNull(tasks.assigneeId))
        else if (assignee && /^\d+$/.test(assignee)) filters.push(eq(tasks.assigneeId, positiveId(assignee)))
        const rows = await db.select({ task: tasks, assigneeName: users.name, assigneeEmail: users.email }).from(tasks).leftJoin(users, eq(tasks.assigneeId, users.id)).where(and(...filters)).orderBy(asc(tasks.columnId), asc(tasks.position), asc(tasks.id))
        return json({ tasks: rows.map((row) => ({ ...row.task, assigneeName: row.assigneeName, assigneeEmail: row.assigneeEmail })) })
      }
    }
    if (parts[0] === 'columns' && parts[1] && /^\d+$/.test(parts[1])) {
      const columnId = positiveId(parts[1])
      const { column, member } = await boardColumn(columnId, user.id)
      if (parts.length === 2 && method === 'PUT') {
        const body = await bodyOf(request)
        const name = body.name === undefined ? column.name : text(body.name, 'Column name', 80, true)
        if (body.position === undefined) await db.update(columns).set({ name }).where(and(eq(columns.id, columnId), eq(columns.boardId, column.boardId)))
        else {
          const position = Number(body.position)
          if (!Number.isInteger(position) || position < 0) throw new ApiError(400, 'Column position must be a non-negative integer.')
          await db.transaction(async (tx) => {
            const all = await tx.select().from(columns).where(eq(columns.boardId, column.boardId)).orderBy(asc(columns.position))
            const ordered = all.filter((item) => item.id !== columnId)
            ordered.splice(Math.min(position, ordered.length), 0, column)
            await tx.update(columns).set({ position: sql`${columns.position} + 100000` }).where(eq(columns.boardId, column.boardId))
            for (const [index, item] of ordered.entries()) await tx.update(columns).set({ position: index, name: item.id === columnId ? name : item.name }).where(and(eq(columns.id, item.id), eq(columns.boardId, column.boardId)))
          })
        }
        return json({ board: await boardDetails(column.boardId, user.id) })
      }
      if (parts.length === 2 && method === 'DELETE') {
        if (member.role !== 'owner') throw new ApiError(403, 'Only the board owner can delete columns.')
        const [result] = await db.select({ value: count() }).from(tasks).where(eq(tasks.columnId, columnId))
        if (result.value) throw new ApiError(409, 'Move or remove the tasks in this column before deleting it.')
        await db.transaction(async (tx) => {
          await tx.delete(columns).where(and(eq(columns.id, columnId), eq(columns.boardId, column.boardId)))
          const remaining = await tx.select().from(columns).where(eq(columns.boardId, column.boardId)).orderBy(asc(columns.position))
          await tx.update(columns).set({ position: sql`${columns.position} + 100000` }).where(eq(columns.boardId, column.boardId))
          for (const [position, item] of remaining.entries()) await tx.update(columns).set({ position }).where(and(eq(columns.id, item.id), eq(columns.boardId, column.boardId)))
        })
        return json({ ok: true })
      }
      if (parts[2] === 'tasks' && parts.length === 3 && method === 'POST') {
        const body = await bodyOf(request)
        const title = text(body.title, 'Task title', 180, true)
        const description = body.description === undefined ? '' : text(body.description, 'Description', 5000)
        const priority = body.priority ?? 'medium'
        if (!['low', 'medium', 'high'].includes(priority)) throw new ApiError(400, 'Choose low, medium, or high priority.')
        const dueDate = body.dueDate || null
        if (dueDate !== null && !validDate(dueDate)) throw new ApiError(400, 'Due date must be a valid date.')
        const assigneeId = body.assigneeId === '' || body.assigneeId == null ? null : positiveId(body.assigneeId)
        if (assigneeId !== null) { const [allowed] = await db.select().from(members).where(and(eq(members.boardId, column.boardId), eq(members.userId, assigneeId))); if (!allowed) throw new ApiError(400, 'Assignee must be a member of this board.') }
        const [result] = await db.select({ value: count() }).from(tasks).where(eq(tasks.columnId, columnId))
        const [task] = await db.insert(tasks).values({ boardId: column.boardId, columnId, title, description, priority, dueDate, assigneeId, createdBy: user.id, position: result.value }).returning()
        await db.insert(activity).values({ taskId: task.id, userId: user.id, action: 'created' })
        return json({ task: await taskDetails(task.id) }, 201)
      }
    }
    if (parts[0] === 'tasks' && parts[1] && /^\d+$/.test(parts[1])) {
      const taskId = positiveId(parts[1])
      const { task, member } = await boardTask(taskId, user.id)
      if (parts.length === 2 && method === 'GET') {
        const taskComments = await db.select({ id: comments.id, taskId: comments.taskId, userId: comments.userId, content: comments.content, createdAt: comments.createdAt, authorName: users.name }).from(comments).innerJoin(users, eq(users.id, comments.userId)).where(eq(comments.taskId, taskId)).orderBy(asc(comments.createdAt), asc(comments.id))
        const taskActivity = await db.select({ id: activity.id, action: activity.action, createdAt: activity.createdAt, userName: users.name }).from(activity).innerJoin(users, eq(users.id, activity.userId)).where(eq(activity.taskId, taskId)).orderBy(desc(activity.createdAt), desc(activity.id)).limit(20)
        return json({ task: await taskDetails(taskId), comments: taskComments, activity: taskActivity })
      }
      if (parts.length === 2 && method === 'PUT') {
        const body = await bodyOf(request)
        const title = body.title === undefined ? task.title : text(body.title, 'Task title', 180, true)
        const description = body.description === undefined ? task.description : text(body.description, 'Description', 5000)
        const priority = body.priority === undefined ? task.priority : body.priority
        if (!['low', 'medium', 'high'].includes(priority)) throw new ApiError(400, 'Choose low, medium, or high priority.')
        const dueDate = body.dueDate === undefined ? task.dueDate : (body.dueDate || null)
        if (dueDate !== null && !validDate(dueDate)) throw new ApiError(400, 'Due date must be a valid date.')
        const assigneeId = body.assigneeId === undefined ? task.assigneeId : (body.assigneeId === '' || body.assigneeId === null ? null : positiveId(body.assigneeId))
        if (assigneeId !== null) { const [allowed] = await db.select().from(members).where(and(eq(members.boardId, task.boardId), eq(members.userId, assigneeId))); if (!allowed) throw new ApiError(400, 'Assignee must be a member of this board.') }
        await db.transaction(async (tx) => {
          if (assigneeId !== task.assigneeId) await tx.insert(activity).values({ taskId, userId: user.id, action: assigneeId === null ? 'unassigned' : 'assigned' })
          await tx.update(tasks).set({ title, description, priority, dueDate, assigneeId, updatedAt: new Date() }).where(and(eq(tasks.id, taskId), eq(tasks.boardId, task.boardId)))
        })
        return json({ task: await taskDetails(taskId) })
      }
      if (parts.length === 2 && method === 'DELETE') {
        if (member.role !== 'owner') throw new ApiError(403, 'Only the board owner can delete tasks.')
        await db.delete(tasks).where(and(eq(tasks.id, taskId), eq(tasks.boardId, task.boardId)))
        return json({ ok: true })
      }
      if (parts[2] === 'move' && parts.length === 3 && method === 'PATCH') {
        const body = await bodyOf(request)
        const targetColumnId = positiveId(body.columnId)
        const position = Number(body.position)
        if (!Number.isInteger(position) || position < 0) throw new ApiError(400, 'Provide a destination column and a non-negative position.')
        const [target] = await db.select().from(columns).where(and(eq(columns.id, targetColumnId), eq(columns.boardId, task.boardId)))
        if (!target) throw new ApiError(400, 'Destination column must belong to this board.')
        await db.transaction(async (tx) => {
          const source = await tx.select().from(tasks).where(and(eq(tasks.boardId, task.boardId), eq(tasks.columnId, task.columnId))).orderBy(asc(tasks.position), asc(tasks.id))
          const rest = source.filter((item) => item.id !== taskId)
          const destination = task.columnId === targetColumnId ? rest : await tx.select().from(tasks).where(and(eq(tasks.boardId, task.boardId), eq(tasks.columnId, targetColumnId))).orderBy(asc(tasks.position), asc(tasks.id))
          destination.splice(Math.min(position, destination.length), 0, task)
          if (task.columnId !== targetColumnId) for (const [index, item] of rest.entries()) await tx.update(tasks).set({ position: index }).where(and(eq(tasks.id, item.id), eq(tasks.boardId, task.boardId)))
          for (const [index, item] of destination.entries()) await tx.update(tasks).set({ columnId: targetColumnId, position: index, updatedAt: item.id === taskId ? new Date() : item.updatedAt }).where(and(eq(tasks.id, item.id), eq(tasks.boardId, task.boardId)))
          if (task.columnId !== targetColumnId) {
            const [sourceColumn] = await tx.select().from(columns).where(eq(columns.id, task.columnId))
            await tx.insert(activity).values({ taskId, userId: user.id, action: `moved from ${sourceColumn?.name ?? 'column'} to ${target.name}` })
          }
        })
        return json({ task: await taskDetails(taskId) })
      }
      if (parts[2] === 'comments' && parts.length === 3 && method === 'POST') {
        const body = await bodyOf(request)
        const content = text(body.content, 'Comment', 2000, true)
        const [comment] = await db.insert(comments).values({ taskId, userId: user.id, content }).returning()
        return json({ comment: { ...comment, authorName: user.name } }, 201)
      }
    }
    if (parts[0] === 'comments' && parts[1] && /^\d+$/.test(parts[1]) && parts.length === 2 && method === 'DELETE') {
      const commentId = positiveId(parts[1])
      const [comment] = await db.select().from(comments).where(eq(comments.id, commentId))
      if (!comment) throw new ApiError(404, 'Comment not found.')
      await boardTask(comment.taskId, user.id)
      if (comment.userId !== user.id) throw new ApiError(403, 'You can only delete your own comments.')
      await db.delete(comments).where(and(eq(comments.id, commentId), eq(comments.userId, user.id)))
      return json({ ok: true })
    }
    throw new ApiError(404, 'That API endpoint was not found.')
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status)
    console.error('[taskboard-api]', error)
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
}
export const GET = dispatch
export const POST = dispatch
export const PUT = dispatch
export const PATCH = dispatch
export const DELETE = dispatch
