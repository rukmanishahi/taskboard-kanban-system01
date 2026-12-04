import bcrypt from 'bcryptjs'
import jwt, { type JwtPayload } from 'jsonwebtoken'
import { getDatabase, inTransaction } from '@/lib/database'
import type { DatabaseSync } from 'node:sqlite'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type User = { id: number; name: string; email: string }
type Row = Record<string, any>

class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET is required in production.')
  return 'taskboard-local-development-secret-change-before-deployment'
}

function json(data: unknown, status = 200, headers?: HeadersInit) {
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Cache-Control', 'no-store')
  return Response.json(data, { status, headers: responseHeaders })
}

function authCookie(token?: string) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return token
    ? `taskboard_token=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`
    : `taskboard_token=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
}

function tokenFor(user: User) {
  return jwt.sign({ sub: String(user.id), email: user.email }, jwtSecret(), { expiresIn: '7d' })
}

function currentUser(request: Request): User {
  const auth = request.headers.get('authorization')
  const cookieHeader = request.headers.get('cookie') ?? ''
  const cookieToken = cookieHeader.split(';').map((item) => item.trim()).find((item) => item.startsWith('taskboard_token='))?.slice('taskboard_token='.length)
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : cookieToken
  if (!token) throw new ApiError(401, 'Please sign in to continue.')

  try {
    const payload = jwt.verify(token, jwtSecret()) as JwtPayload
    const id = Number(payload.sub)
    const user = getDatabase().prepare('SELECT id, name, email FROM users WHERE id = ?').get(id) as User | undefined
    if (!user) throw new ApiError(401, 'Your session has expired. Please sign in again.')
    return user
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(401, 'Your session has expired. Please sign in again.')
  }
}

async function bodyOf(request: Request): Promise<Row> {
  try {
    return await request.json() as Row
  } catch {
    throw new ApiError(400, 'Please send a valid JSON body.')
  }
}

function safeText(value: unknown, field: string, max: number, required = false) {
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be text.`)
  const text = value.trim()
  if ((required && !text) || text.length > max) throw new ApiError(400, `${field} is required and must be ${max} characters or fewer.`)
  return text
}

function getMembership(db: DatabaseSync, boardId: number, userId: number) {
  const membership = db.prepare('SELECT role FROM board_members WHERE board_id = ? AND user_id = ?').get(boardId, userId) as { role: 'owner' | 'member' } | undefined
  if (!membership) throw new ApiError(403, 'You do not have access to this board.')
  return membership
}

function getBoardIdForColumn(db: DatabaseSync, columnId: number) {
  const row = db.prepare('SELECT board_id FROM columns WHERE id = ?').get(columnId) as { board_id: number } | undefined
  if (!row) throw new ApiError(404, 'Column not found.')
  return row.board_id
}

function getTask(db: DatabaseSync, taskId: number) {
  const task = db.prepare(`
    SELECT t.*, u.name AS assignee_name, u.email AS assignee_email
    FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.id = ?
  `).get(taskId) as Row | undefined
  if (!task) throw new ApiError(404, 'Task not found.')
  return {
    ...task,
    boardId: Number(task.board_id),
    columnId: Number(task.column_id),
    dueDate: task.due_date,
    assigneeId: task.assignee_id === null ? null : Number(task.assignee_id),
    createdBy: Number(task.created_by),
    createdAt: task.created_at,
    updatedAt: task.updated_at,
    assigneeName: task.assignee_name,
    assigneeEmail: task.assignee_email,
  } as Row
}

function recordActivity(db: DatabaseSync, taskId: number, userId: number, action: string) {
  db.prepare('INSERT INTO activity_log (task_id, user_id, action) VALUES (?, ?, ?)').run(taskId, userId, action)
}

function boardList(db: DatabaseSync, userId: number) {
  const boards = db.prepare(`
    SELECT b.id, b.name, b.description, b.owner_id AS ownerId, b.created_at AS createdAt,
      bm.role, (SELECT COUNT(*) FROM tasks t WHERE t.board_id = b.id) AS taskCount,
      (SELECT COUNT(*) FROM board_members m WHERE m.board_id = b.id) AS memberCount
    FROM boards b JOIN board_members bm ON bm.board_id = b.id
    WHERE bm.user_id = ? ORDER BY b.created_at DESC, b.id DESC
  `).all(userId) as Row[]
  for (const board of boards) {
    board.members = db.prepare(`SELECT u.id, u.name, u.email, bm.role FROM board_members bm
      JOIN users u ON u.id = bm.user_id WHERE bm.board_id = ? ORDER BY CASE bm.role WHEN 'owner' THEN 0 ELSE 1 END, u.name`).all(board.id)
  }
  return boards
}

function boardDetails(db: DatabaseSync, boardId: number) {
  const board = db.prepare('SELECT id, name, description, owner_id AS ownerId, created_at AS createdAt FROM boards WHERE id = ?').get(boardId) as Row | undefined
  if (!board) throw new ApiError(404, 'Board not found.')
  const members = db.prepare(`
    SELECT u.id, u.name, u.email, bm.role FROM board_members bm JOIN users u ON u.id = bm.user_id
    WHERE bm.board_id = ? ORDER BY CASE bm.role WHEN 'owner' THEN 0 ELSE 1 END, u.name
  `).all(boardId) as Row[]
  const columns = db.prepare('SELECT id, board_id AS boardId, name, position FROM columns WHERE board_id = ? ORDER BY position').all(boardId) as Row[]
  for (const column of columns) {
    column.tasks = db.prepare(`
      SELECT t.id, t.board_id AS boardId, t.column_id AS columnId, t.title, t.description,
        t.priority, t.due_date AS dueDate, t.assignee_id AS assigneeId, t.created_by AS createdBy,
        t.position, t.created_at AS createdAt, t.updated_at AS updatedAt,
        u.name AS assigneeName, u.email AS assigneeEmail
      FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
      WHERE t.column_id = ? ORDER BY t.position, t.id
    `).all(column.id)
  }
  return { ...board, members, columns }
}

function taskBoardAndMember(db: DatabaseSync, taskId: number, userId: number) {
  const task = getTask(db, taskId)
  const membership = getMembership(db, Number(task.board_id), userId)
  return { task, membership }
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

async function dispatch(request: Request) {
  try {
    const db = getDatabase()
    const url = new URL(request.url)
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
    const method = request.method.toUpperCase()

    if (parts[0] === 'auth' && parts[1] === 'register' && method === 'POST') {
      const body = await bodyOf(request)
      const name = safeText(body.name, 'Name', 80, true)
      const email = safeText(body.email, 'Email', 254, true).toLowerCase()
      const password = typeof body.password === 'string' ? body.password : ''
      if (!password || password.length > 128) throw new ApiError(400, 'Password is required and must be 128 characters or fewer.')
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new ApiError(400, 'Enter a valid email address.')
      if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.')
      try {
        const result = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, await bcrypt.hash(password, 12))
        const user = { id: Number(result.lastInsertRowid), name, email }
        const token = tokenFor(user)
        return json({ user, token }, 201, { 'Set-Cookie': authCookie(token) })
      } catch (error) {
        if (String(error).includes('UNIQUE')) throw new ApiError(409, 'An account with that email already exists.')
        throw error
      }
    }

    if (parts[0] === 'auth' && parts[1] === 'login' && method === 'POST') {
      const body = await bodyOf(request)
      const email = safeText(body.email, 'Email', 254, true).toLowerCase()
      const password = typeof body.password === 'string' ? body.password : ''
      if (!password || password.length > 128) throw new ApiError(400, 'Password is required and must be 128 characters or fewer.')
      const record = db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ? COLLATE NOCASE').get(email) as Row | undefined
      if (!record || !(await bcrypt.compare(password, record.password_hash))) throw new ApiError(401, 'That email and password do not match.')
      const user = { id: Number(record.id), name: String(record.name), email: String(record.email) }
      const token = tokenFor(user)
      return json({ user, token }, 200, { 'Set-Cookie': authCookie(token) })
    }

    if (parts[0] === 'auth' && parts[1] === 'logout' && method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': authCookie() })
    }

    if (parts[0] === 'auth' && parts[1] === 'me' && method === 'GET') {
      return json({ user: currentUser(request) })
    }

    const user = currentUser(request)

    if (parts[0] === 'boards' && parts.length === 1 && method === 'GET') {
      return json({ boards: boardList(db, user.id) })
    }

    if (parts[0] === 'boards' && parts.length === 1 && method === 'POST') {
      const body = await bodyOf(request)
      const name = safeText(body.name, 'Board name', 120, true)
      const description = body.description === undefined ? '' : safeText(body.description, 'Description', 1000)
      const boardId = inTransaction((tx) => {
        const result = tx.prepare('INSERT INTO boards (name, description, owner_id) VALUES (?, ?, ?)').run(name, description, user.id)
        const id = Number(result.lastInsertRowid)
        tx.prepare("INSERT INTO board_members (board_id, user_id, role) VALUES (?, ?, 'owner')").run(id, user.id)
        const insertColumn = tx.prepare('INSERT INTO columns (board_id, name, position) VALUES (?, ?, ?)')
        ;['To do', 'In progress', 'Done'].forEach((columnName, index) => insertColumn.run(id, columnName, index))
        return id
      })
      return json({ board: boardDetails(db, boardId) }, 201)
    }

    if (parts[0] === 'boards' && parts[1] && /^\d+$/.test(parts[1])) {
      const boardId = Number(parts[1])
      const membership = getMembership(db, boardId, user.id)
      if (parts.length === 2 && method === 'GET') return json({ board: boardDetails(db, boardId) })

      if (parts.length === 2 && method === 'PUT') {
        if (membership.role !== 'owner') throw new ApiError(403, 'Only the board owner can edit this board.')
        const body = await bodyOf(request)
        const name = safeText(body.name, 'Board name', 120, true)
        const description = body.description === undefined ? '' : safeText(body.description, 'Description', 1000)
        db.prepare('UPDATE boards SET name = ?, description = ? WHERE id = ?').run(name, description, boardId)
        return json({ board: boardDetails(db, boardId) })
      }

      if (parts.length === 2 && method === 'DELETE') {
        if (membership.role !== 'owner') throw new ApiError(403, 'Only the board owner can delete this board.')
        db.prepare('DELETE FROM boards WHERE id = ?').run(boardId)
        return json({ ok: true })
      }

      if (parts[2] === 'members' && parts.length === 3 && method === 'POST') {
        if (membership.role !== 'owner') throw new ApiError(403, 'Only the board owner can add members.')
        const body = await bodyOf(request)
        const email = safeText(body.email, 'Email', 254, true).toLowerCase()
        const invited = db.prepare('SELECT id, name, email FROM users WHERE email = ? COLLATE NOCASE').get(email) as Row | undefined
        if (!invited) throw new ApiError(404, 'No TaskBoard account uses that email yet.')
        try {
          db.prepare("INSERT INTO board_members (board_id, user_id, role) VALUES (?, ?, 'member')").run(boardId, invited.id)
        } catch (error) {
          if (String(error).includes('UNIQUE')) throw new ApiError(409, 'That person is already on this board.')
          throw error
        }
        return json({ member: { id: invited.id, name: invited.name, email: invited.email, role: 'member' } }, 201)
      }

      if (parts[2] === 'members' && parts[3] && /^\d+$/.test(parts[3]) && parts.length === 4 && method === 'DELETE') {
        if (membership.role !== 'owner') throw new ApiError(403, 'Only the board owner can remove members.')
        const memberId = Number(parts[3])
        const target = db.prepare('SELECT role FROM board_members WHERE board_id = ? AND user_id = ?').get(boardId, memberId) as { role: string } | undefined
        if (!target) throw new ApiError(404, 'Board member not found.')
        if (target.role === 'owner') throw new ApiError(400, 'The board owner cannot be removed.')
        inTransaction((tx) => {
          tx.prepare('UPDATE tasks SET assignee_id = NULL WHERE board_id = ? AND assignee_id = ?').run(boardId, memberId)
          tx.prepare('DELETE FROM board_members WHERE board_id = ? AND user_id = ?').run(boardId, memberId)
        })
        return json({ ok: true })
      }

      if (parts[2] === 'columns' && parts.length === 3 && method === 'POST') {
        const body = await bodyOf(request)
        const name = safeText(body.name, 'Column name', 80, true)
        const position = Number((db.prepare('SELECT COUNT(*) AS count FROM columns WHERE board_id = ?').get(boardId) as { count: number }).count)
        const result = db.prepare('INSERT INTO columns (board_id, name, position) VALUES (?, ?, ?)').run(boardId, name, position)
        return json({ column: { id: Number(result.lastInsertRowid), boardId, name, position, tasks: [] } }, 201)
      }

      if (parts[2] === 'tasks' && parts.length === 3 && method === 'GET') {
        const filters = [String(boardId)]
        let sql = `SELECT t.id, t.board_id AS boardId, t.column_id AS columnId, t.title, t.description, t.priority,
          t.due_date AS dueDate, t.assignee_id AS assigneeId, t.created_by AS createdBy, t.position, t.created_at AS createdAt,
          t.updated_at AS updatedAt, u.name AS assigneeName, u.email AS assigneeEmail
          FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id WHERE t.board_id = ?`
        const query = url.searchParams.get('q')?.trim()
        if (query) {
          sql += " AND (t.title LIKE ? ESCAPE '!' OR t.description LIKE ? ESCAPE '!')"
          const escaped = `%${query.replace(/[!%_]/g, '!$&')}%`
          filters.push(escaped, escaped)
        }
        const priority = url.searchParams.get('priority')
        if (priority && ['low', 'medium', 'high'].includes(priority)) {
          sql += ' AND t.priority = ?'
          filters.push(priority)
        }
        const assignee = url.searchParams.get('assignee')
        if (assignee === 'me') {
          sql += ' AND t.assignee_id = ?'
          filters.push(String(user.id))
        } else if (assignee === 'unassigned') {
          sql += ' AND t.assignee_id IS NULL'
        } else if (assignee && /^\d+$/.test(assignee)) {
          sql += ' AND t.assignee_id = ?'
          filters.push(assignee)
        }
        sql += ' ORDER BY t.column_id, t.position, t.id'
        return json({ tasks: db.prepare(sql).all(...filters) })
      }
    }

    if (parts[0] === 'columns' && parts[1] && /^\d+$/.test(parts[1])) {
      const columnId = Number(parts[1])
      const boardId = getBoardIdForColumn(db, columnId)
      const membership = getMembership(db, boardId, user.id)
      if (parts.length === 2 && method === 'PUT') {
        const body = await bodyOf(request)
        const current = db.prepare('SELECT id, name, position FROM columns WHERE id = ?').get(columnId) as Row
        const nextName = body.name === undefined ? current.name : safeText(body.name, 'Column name', 80, true)
        if (body.position === undefined) {
          db.prepare('UPDATE columns SET name = ? WHERE id = ?').run(nextName, columnId)
        } else {
          const position = Number(body.position)
          if (!Number.isInteger(position) || position < 0) throw new ApiError(400, 'Column position must be a non-negative integer.')
          inTransaction((tx) => {
            const all = tx.prepare('SELECT id FROM columns WHERE board_id = ? ORDER BY position').all(boardId) as { id: number }[]
            const reordered = all.map((entry) => Number(entry.id)).filter((id) => id !== columnId)
            reordered.splice(Math.min(position, reordered.length), 0, columnId)
            tx.prepare('UPDATE columns SET position = position + 100000 WHERE board_id = ?').run(boardId)
            const update = tx.prepare('UPDATE columns SET position = ?, name = CASE WHEN id = ? THEN ? ELSE name END WHERE id = ?')
            reordered.forEach((id, index) => update.run(index, columnId, nextName, id))
          })
        }
        return json({ board: boardDetails(db, boardId) })
      }
      if (parts.length === 2 && method === 'DELETE') {
        if (membership.role !== 'owner') throw new ApiError(403, 'Only the board owner can delete columns.')
        const count = (db.prepare('SELECT COUNT(*) AS count FROM tasks WHERE column_id = ?').get(columnId) as { count: number }).count
        if (count > 0) throw new ApiError(409, 'Move or remove the tasks in this column before deleting it.')
        inTransaction((tx) => {
          tx.prepare('DELETE FROM columns WHERE id = ?').run(columnId)
          const remaining = tx.prepare('SELECT id FROM columns WHERE board_id = ? ORDER BY position').all(boardId) as { id: number }[]
          tx.prepare('UPDATE columns SET position = position + 100000 WHERE board_id = ?').run(boardId)
          remaining.forEach((entry, index) => tx.prepare('UPDATE columns SET position = ? WHERE id = ?').run(index, entry.id))
        })
        return json({ ok: true })
      }
      if (parts[2] === 'tasks' && parts.length === 3 && method === 'POST') {
        const body = await bodyOf(request)
        const title = safeText(body.title, 'Task title', 180, true)
        const description = body.description === undefined ? '' : safeText(body.description, 'Description', 5000)
        const priority = body.priority ?? 'medium'
        if (!['low', 'medium', 'high'].includes(priority)) throw new ApiError(400, 'Choose low, medium, or high priority.')
        const dueDate = body.dueDate ? body.dueDate : null
        if (dueDate !== null && !isValidDate(dueDate)) throw new ApiError(400, 'Due date must be a valid date.')
        const assigneeId = body.assigneeId === '' || body.assigneeId === null || body.assigneeId === undefined ? null : Number(body.assigneeId)
        if (assigneeId !== null) {
          const allowed = db.prepare('SELECT 1 FROM board_members WHERE board_id = ? AND user_id = ?').get(boardId, assigneeId)
          if (!allowed) throw new ApiError(400, 'Assignee must be a member of this board.')
        }
        const position = Number((db.prepare('SELECT COUNT(*) AS count FROM tasks WHERE column_id = ?').get(columnId) as { count: number }).count)
        const result = db.prepare(`INSERT INTO tasks (board_id, column_id, title, description, priority, due_date, assignee_id, created_by, position)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(boardId, columnId, title, description, priority, dueDate, assigneeId, user.id, position)
        const taskId = Number(result.lastInsertRowid)
        recordActivity(db, taskId, user.id, 'created')
        return json({ task: getTask(db, taskId) }, 201)
      }
    }

    if (parts[0] === 'tasks' && parts[1] && /^\d+$/.test(parts[1])) {
      const taskId = Number(parts[1])
      const { task, membership } = taskBoardAndMember(db, taskId, user.id)
      if (parts.length === 2 && method === 'GET') {
        const comments = db.prepare(`SELECT c.id, c.task_id AS taskId, c.user_id AS userId, c.content,
          c.created_at AS createdAt, u.name AS authorName FROM comments c JOIN users u ON u.id = c.user_id
          WHERE c.task_id = ? ORDER BY c.created_at, c.id`).all(taskId)
        const activity = db.prepare(`SELECT a.id, a.action, a.created_at AS createdAt, u.name AS userName
          FROM activity_log a JOIN users u ON u.id = a.user_id WHERE a.task_id = ? ORDER BY a.created_at DESC, a.id DESC LIMIT 20`).all(taskId)
        return json({ task, comments, activity })
      }
      if (parts.length === 2 && method === 'PUT') {
        const body = await bodyOf(request)
        const title = body.title === undefined ? task.title : safeText(body.title, 'Task title', 180, true)
        const description = body.description === undefined ? task.description : safeText(body.description, 'Description', 5000)
        const priority = body.priority === undefined ? task.priority : body.priority
        if (!['low', 'medium', 'high'].includes(priority)) throw new ApiError(400, 'Choose low, medium, or high priority.')
        const dueDate = body.dueDate === undefined ? task.due_date : (body.dueDate || null)
        if (dueDate !== null && !isValidDate(dueDate)) throw new ApiError(400, 'Due date must be a valid date.')
        let assigneeId = task.assignee_id === null ? null : Number(task.assignee_id)
        if (body.assigneeId !== undefined) assigneeId = body.assigneeId === '' || body.assigneeId === null ? null : Number(body.assigneeId)
        if (assigneeId !== null) {
          const allowed = db.prepare('SELECT 1 FROM board_members WHERE board_id = ? AND user_id = ?').get(task.board_id, assigneeId)
          if (!allowed) throw new ApiError(400, 'Assignee must be a member of this board.')
        }
        if (assigneeId !== task.assignee_id) recordActivity(db, taskId, user.id, assigneeId === null ? 'unassigned' : 'assigned')
        db.prepare(`UPDATE tasks SET title = ?, description = ?, priority = ?, due_date = ?, assignee_id = ?,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`).run(title, description, priority, dueDate, assigneeId, taskId)
        return json({ task: getTask(db, taskId) })
      }
      if (parts.length === 2 && method === 'DELETE') {
        if (membership.role !== 'owner') throw new ApiError(403, 'Only the board owner can delete tasks.')
        db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId)
        return json({ ok: true })
      }
      if (parts[2] === 'move' && parts.length === 3 && method === 'PATCH') {
        const body = await bodyOf(request)
        const targetColumnId = Number(body.columnId)
        const targetPosition = Number(body.position)
        if (!Number.isInteger(targetColumnId) || !Number.isInteger(targetPosition) || targetPosition < 0) throw new ApiError(400, 'Provide a destination column and a non-negative position.')
        const targetColumn = db.prepare('SELECT id FROM columns WHERE id = ? AND board_id = ?').get(targetColumnId, task.board_id)
        if (!targetColumn) throw new ApiError(400, 'Destination column must belong to this board.')
        inTransaction((tx) => {
          const sameColumn = Number(task.column_id) === targetColumnId
          const sourceTasks = tx.prepare('SELECT id FROM tasks WHERE column_id = ? ORDER BY position, id').all(task.column_id) as { id: number }[]
          const movingId = sourceTasks.findIndex((entry) => Number(entry.id) === taskId)
          if (movingId < 0) throw new ApiError(404, 'Task not found in its current column.')
          sourceTasks.splice(movingId, 1)
          if (sameColumn) {
            sourceTasks.splice(Math.min(targetPosition, sourceTasks.length), 0, { id: taskId })
            tx.prepare('UPDATE tasks SET position = position + 100000 WHERE column_id = ?').run(targetColumnId)
            const update = tx.prepare('UPDATE tasks SET position = ? WHERE id = ?')
            sourceTasks.forEach((entry, index) => update.run(index, entry.id))
          } else {
            const targetTasks = tx.prepare('SELECT id FROM tasks WHERE column_id = ? ORDER BY position, id').all(targetColumnId) as { id: number }[]
            targetTasks.splice(Math.min(targetPosition, targetTasks.length), 0, { id: taskId })
            tx.prepare('UPDATE tasks SET position = position + 100000 WHERE column_id = ?').run(Number(task.column_id))
            tx.prepare('UPDATE tasks SET position = position + 100000 WHERE column_id = ?').run(targetColumnId)
            const update = tx.prepare('UPDATE tasks SET column_id = ?, position = ?, updated_at = strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\') WHERE id = ?')
            sourceTasks.forEach((entry, index) => update.run(Number(task.column_id), index, entry.id))
            targetTasks.forEach((entry, index) => update.run(targetColumnId, index, entry.id))
            const sourceName = tx.prepare('SELECT name FROM columns WHERE id = ?').get(task.column_id) as { name: string }
            const targetName = tx.prepare('SELECT name FROM columns WHERE id = ?').get(targetColumnId) as { name: string }
            recordActivity(tx, taskId, user.id, `moved from ${sourceName.name} to ${targetName.name}`)
          }
        })
        return json({ task: getTask(db, taskId) })
      }
      if (parts[2] === 'comments' && parts.length === 3 && method === 'POST') {
        const body = await bodyOf(request)
        const content = safeText(body.content, 'Comment', 2000, true)
        const result = db.prepare('INSERT INTO comments (task_id, user_id, content) VALUES (?, ?, ?)').run(taskId, user.id, content)
        const comment = db.prepare(`SELECT c.id, c.task_id AS taskId, c.user_id AS userId, c.content,
          c.created_at AS createdAt, u.name AS authorName FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`).get(Number(result.lastInsertRowid))
        return json({ comment }, 201)
      }
    }

    if (parts[0] === 'comments' && parts[1] && /^\d+$/.test(parts[1]) && parts.length === 2 && method === 'DELETE') {
      const commentId = Number(parts[1])
      const comment = db.prepare('SELECT c.id, c.user_id, t.board_id FROM comments c JOIN tasks t ON t.id = c.task_id WHERE c.id = ?').get(commentId) as Row | undefined
      if (!comment) throw new ApiError(404, 'Comment not found.')
      getMembership(db, Number(comment.board_id), user.id)
      if (Number(comment.user_id) !== user.id) throw new ApiError(403, 'You can only delete your own comments.')
      db.prepare('DELETE FROM comments WHERE id = ?').run(commentId)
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
