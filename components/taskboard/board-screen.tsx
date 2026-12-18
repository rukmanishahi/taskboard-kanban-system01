'use client'

import { useState, type DragEvent, type FormEvent } from 'react'
import useSWR from 'swr'
import { ArrowUpRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, GripVertical, MessageCircle, MoreHorizontal, Plus, Search, Settings2, UsersRound, X } from 'lucide-react'
import { apiRequest, formatShortDate, initials, isOverdue, swrFetcher, type Board, type BoardColumn, type MemberRole, type Task, type User } from '@/lib/taskboard-client'

type BoardScreenProps = {
  board: Board
  user: User
  role: MemberRole
  onOpenTask: (task: Task) => void
  onRefresh: () => Promise<unknown>
  onOpenMembers: () => void
  onCreateTask: () => void
}

function BrandFooterLogo() {
  return (
    <footer className="taskboard-footer-logo" aria-label="Creator signature">
      <img
        src="/logo-shadow.png"
        alt="by Rukmani Shahi"
        className="taskboard-footer-logo-img"
      />
    </footer>
  )
}

export function BoardScreen({ board, user, role, onOpenTask, onRefresh, onOpenMembers, onCreateTask }: BoardScreenProps) {
  const [query, setQuery] = useState('')
  const [priority, setPriority] = useState('all')
  const [assignee, setAssignee] = useState('all')
  const [dragging, setDragging] = useState<number | null>(null)
  const [dropColumn, setDropColumn] = useState<number | null>(null)
  const [activeRename, setActiveRename] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [addingColumn, setAddingColumn] = useState(false)
  const [columnName, setColumnName] = useState('')
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (priority !== 'all') params.set('priority', priority)
  if (assignee === 'me') params.set('assignee', 'me')
  if (assignee === 'unassigned') params.set('assignee', 'unassigned')
  if (assignee.startsWith('person:')) params.set('assignee', assignee.slice('person:'.length))
  const taskKey = `/api/boards/${board.id}/tasks${params.size ? `?${params.toString()}` : ''}`
  const { data: taskResult, isLoading: tasksLoading, error: taskError } = useSWR<{ tasks: Task[] }>(taskKey, swrFetcher)
  const filteredTasks = taskResult?.tasks ?? []

  function getTasks(columnId: number) {
    return filteredTasks.filter((task) => task.columnId === columnId).sort((first, second) => first.position - second.position)
  }

  async function createTask(columnId: number, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const title = String(data.get('title') ?? '').trim()
    if (!title) return
    try {
      await apiRequest(`/api/columns/${columnId}/tasks`, { method: 'POST', body: JSON.stringify({ title }) })
      form.reset()
      await onRefresh()
    } catch (issue) {
      window.alert(issue instanceof Error ? issue.message : 'Could not add that task.')
    }
  }

  async function moveTask(taskId: number, columnId: number, position: number) {
    try {
      await apiRequest(`/api/tasks/${taskId}/move`, { method: 'PATCH', body: JSON.stringify({ columnId, position }) })
      await onRefresh()
    } catch (issue) {
      window.alert(issue instanceof Error ? issue.message : 'Could not move that task.')
    } finally {
      setDragging(null)
      setDropColumn(null)
    }
  }

  function startDrag(event: DragEvent<HTMLElement>, task: Task) {
    setDragging(task.id)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(task.id))
  }

  function dropOnColumn(event: DragEvent<HTMLElement>, column: BoardColumn) {
    event.preventDefault()
    const taskId = Number(event.dataTransfer.getData('text/plain')) || dragging
    if (!taskId) return
    const tasks = getTasks(column.id)
    void moveTask(taskId, column.id, tasks.length)
  }

  function dropBeforeTask(event: DragEvent<HTMLElement>, columnId: number, task: Task) {
    event.preventDefault()
    event.stopPropagation()
    const taskId = Number(event.dataTransfer.getData('text/plain')) || dragging
    if (!taskId || taskId === task.id) return
    void moveTask(taskId, columnId, task.position)
  }

  async function saveColumnName(columnId: number, position: number, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = renameValue.trim()
    if (!name) return
    try {
      await apiRequest(`/api/columns/${columnId}`, { method: 'PUT', body: JSON.stringify({ name }) })
      setActiveRename(null)
      await onRefresh()
    } catch (issue) {
      window.alert(issue instanceof Error ? issue.message : 'Could not rename that column.')
    }
  }

  async function addColumn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = columnName.trim()
    if (!name) return
    try {
      await apiRequest(`/api/boards/${board.id}/columns`, { method: 'POST', body: JSON.stringify({ name }) })
      setColumnName('')
      setAddingColumn(false)
      await onRefresh()
    } catch (issue) {
      window.alert(issue instanceof Error ? issue.message : 'Could not add that column.')
    }
  }

  async function reorderColumn(column: BoardColumn, direction: -1 | 1) {
    const index = board.columns.findIndex((item) => item.id === column.id)
    const nextPosition = index + direction
    if (nextPosition < 0 || nextPosition >= board.columns.length) return
    try {
      await apiRequest(`/api/columns/${column.id}`, { method: 'PUT', body: JSON.stringify({ name: column.name, position: nextPosition }) })
      await onRefresh()
    } catch (issue) {
      window.alert(issue instanceof Error ? issue.message : 'Could not reorder columns.')
    }
  }

  async function deleteColumn(column: BoardColumn) {
    if (!window.confirm(`Delete “${column.name}”? Only empty columns can be deleted.`)) return
    try {
      await apiRequest(`/api/columns/${column.id}`, { method: 'DELETE' })
      await onRefresh()
    } catch (issue) {
      window.alert(issue instanceof Error ? issue.message : 'Could not delete that column.')
    }
  }

  return (
    <main className="board-screen">
      <header className="board-header">
        <div className="board-header-top">
          <a className="brand-lockup" href="#home" aria-label="TaskBoard home"><span className="brand-mark"><span /></span> taskboard</a>
          <div className="board-header-actions"><span className="board-name-chip"><span className="board-name-dot" /> {board.name}</span><button className="icon-button outlined" type="button" onClick={onOpenMembers} aria-label="Manage board members"><UsersRound size={17} /></button></div>
        </div>
        <div className="board-title-row">
          <div>
            <p className="eyebrow">A LITTLE BIT AT A TIME</p>
            <h1>{board.name.split(' ').slice(0, -1).join(' ')} <em>{board.name.split(' ').slice(-1).join(' ')}</em></h1>
          </div>
          <div className="board-title-right"><div className="avatar-stack board-avatar-stack">{board.members.slice(0, 4).map((member) => <span key={member.id} className="avatar-mini" title={member.name}>{initials(member.name)}</span>)}</div><button type="button" className="members-link" onClick={onOpenMembers}>{board.members.length} people <ArrowUpRight size={14} /></button></div>
        </div>
        <div className="board-toolbar">
          <label className="search-pill"><Search size={17} /><span className="sr-only">Search tasks</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a little something…" /></label>
          <div className="toolbar-filters">
            <label className="select-pill"><Settings2 size={15} /><span className="sr-only">Filter by priority</span><select aria-label="Filter by priority" value={priority} onChange={(event) => setPriority(event.target.value)}><option value="all">Any priority</option><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option></select><ChevronDown size={14} /></label>
            <label className="select-pill"><UsersRound size={15} /><span className="sr-only">Filter by assignee</span><select aria-label="Filter by assignee" value={assignee} onChange={(event) => setAssignee(event.target.value)}><option value="all">Everyone</option><option value="me">My tasks</option><option value="unassigned">Unassigned</option>{board.members.filter((member) => member.id !== user.id).map((member) => <option key={member.id} value={`person:${member.id}`}>{member.name.split(' ')[0]}</option>)}</select><ChevronDown size={14} /></label>
          </div>
          <button className="button-dark board-add-task" type="button" onClick={onCreateTask}><Plus size={17} /> New task</button>
        </div>
      </header>
      {taskError && <p className="task-search-error" role="alert">Tasks could not be loaded: {taskError.message}</p>}
      <div className="board-canvas-wrap">
        <section className="board-canvas" aria-label={`${board.name} Kanban board`}>
          {board.columns.map((column, index) => {
            const tasks = getTasks(column.id)
            return <article key={column.id} className={`kanban-column column-${index % 4} ${dropColumn === column.id ? 'drop-hover' : ''}`} onDragOver={(event) => { event.preventDefault(); setDropColumn(column.id) }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDropColumn(null) }} onDrop={(event) => dropOnColumn(event, column)}>
              <div className="column-top-accent" />
              <div className="column-heading">
                {activeRename === column.id ? <form className="rename-column-form" onSubmit={(event) => { void saveColumnName(column.id, index, event) }}><input autoFocus value={renameValue} maxLength={80} onChange={(event) => setRenameValue(event.target.value)} aria-label={`Rename ${column.name}`} /><button type="submit" aria-label="Save column name"><Check size={15} /></button><button type="button" aria-label="Cancel rename" onClick={() => setActiveRename(null)}><X size={15} /></button></form> : <><div className="column-title-wrap"><span className="column-number">{String(index + 1).padStart(2, '0')}</span><h2>{column.name}</h2><span className="column-count">{tasks.length}</span></div><div className="column-menu"><button type="button" aria-label={`Move ${column.name} left`} disabled={index === 0} onClick={() => { void reorderColumn(column, -1) }}><ChevronLeft size={15} /></button><button type="button" aria-label={`Move ${column.name} right`} disabled={index === board.columns.length - 1} onClick={() => { void reorderColumn(column, 1) }}><ChevronRight size={15} /></button><button type="button" aria-label={`Rename ${column.name}`} onClick={() => { setActiveRename(column.id); setRenameValue(column.name) }}><PencilIcon /></button>{role === 'owner' && <button type="button" aria-label={`Delete ${column.name}`} onClick={() => { void deleteColumn(column) }}><X size={15} /></button>}</div></>}
              </div>
              <div className="column-subline">
                {tasks.length > 0 && <span>{`${tasks.length} little ${tasks.length === 1 ? 'step' : 'steps'}`}</span>}
                <span className="column-progress"><i style={{ width: `${Math.min(100, tasks.length * 18)}%` }} /></span>
              </div>
              <div className="task-stack" onDragOver={(event) => { event.preventDefault(); setDropColumn(column.id) }} onDrop={(event) => dropOnColumn(event, column)}>
                {tasks.map((task, taskIndex) => <TaskCard key={task.id} task={task} column={column} board={board} user={user} index={taskIndex} dragging={dragging === task.id} isDropTarget={dropColumn === column.id && dragging !== task.id} onOpen={() => onOpenTask(task)} onDragStart={(event) => startDrag(event, task)} onDragEnd={() => { setDragging(null); setDropColumn(null) }} onDragOver={(event) => { event.preventDefault(); setDropColumn(column.id) }} onDrop={(event) => dropBeforeTask(event, column.id, task)} onMove={(targetColumnId) => { void moveTask(task.id, targetColumnId, board.columns.find((item) => item.id === targetColumnId)?.tasks.length ?? 0) }} />)}
                {!tasks.length && !tasksLoading && (query || priority !== 'all' || assignee !== 'all') && <div className="column-empty"><p>Nothing in this filter.</p></div>}
              </div>
              <form className="quick-add-form" onSubmit={(event) => { void createTask(column.id, event) }}><label className="sr-only" htmlFor={`quick-add-${column.id}`}>Add a task to {column.name}</label><input id={`quick-add-${column.id}`} name="title" maxLength={180} placeholder="Add a little task…" /><button type="submit" aria-label={`Add task to ${column.name}`}><Plus size={17} /></button></form>
            </article>
          })}
          {addingColumn ? <form className="add-column-card" onSubmit={(event) => { void addColumn(event) }}><div className="add-column-title"><span className="add-ring"><Plus size={17} /></span><strong>A new little list</strong></div><label className="sr-only" htmlFor="new-column-name">Column name</label><input autoFocus id="new-column-name" value={columnName} maxLength={80} onChange={(event) => setColumnName(event.target.value)} placeholder="Give it a name…" /><div className="add-column-actions"><button type="button" onClick={() => { setAddingColumn(false); setColumnName('') }}>Cancel</button><button type="submit" className="button-dark">Add column</button></div></form> : <button className="add-column-button" type="button" onClick={() => setAddingColumn(true)}><span className="add-ring"><Plus size={18} /></span><strong>Add another column</strong></button>}
        </section>
      </div>
      <div className="board-bottom-note"><GripVertical size={15} /> Move cards around to find their next little home <span aria-hidden="true">✳</span></div>
      <BrandFooterLogo />
    </main>
  )
}

function PencilIcon() { return <MoreHorizontal size={16} /> }

function TaskCard({ task, column, board, user, index, dragging, isDropTarget, onOpen, onDragStart, onDragEnd, onDragOver, onDrop, onMove }: { task: Task; column: BoardColumn; board: Board; user: User; index: number; dragging: boolean; isDropTarget: boolean; onOpen: () => void; onDragStart: (event: DragEvent<HTMLElement>) => void; onDragEnd: () => void; onDragOver: (event: DragEvent<HTMLElement>) => void; onDrop: (event: DragEvent<HTMLElement>) => void; onMove: (columnId: number) => void }) {
  const overdue = isOverdue(task, column.position === board.columns.length - 1)
  const owner = board.members.find((member) => member.id === task.assigneeId)
  return <article className={`task-card task-card-${index % 4} ${dragging ? 'is-dragging' : ''} ${isDropTarget ? 'drop-target' : ''} ${overdue ? 'task-overdue' : ''}`} draggable onDragStart={onDragStart} onDragEnd={onDragEnd} onDragOver={onDragOver} onDrop={onDrop}>
    {overdue && <span className="overdue-burst">LATE</span>}
    <div className="task-card-top"><span className={`priority-tag priority-${task.priority}`}>{task.priority}</span><button className="task-open-arrow" type="button" onClick={onOpen} aria-label={`Open task ${task.title}`}><ArrowUpRight size={16} /></button></div>
    <button type="button" className="task-title-button" onClick={onOpen}><h3>{task.title}</h3>{task.description && <p>{task.description}</p>}</button>
    <div className="task-card-meta"><span className={`task-date ${overdue ? 'date-overdue' : ''}`}><CalendarDays size={13} />{formatShortDate(task.dueDate)}</span><span className="task-meta-spacer" /><span className="task-comment-hint"><MessageCircle size={13} /></span>{owner ? <span className="avatar-mini task-avatar" title={owner.name}>{initials(owner.name)}</span> : <span className="avatar-mini task-avatar unassigned-avatar" title="Unassigned"><Circle size={12} /></span>}</div>
    <label className="mobile-move-select"><span>Move to</span><select value={column.id} aria-label={`Move ${task.title} to another column`} onChange={(event) => onMove(Number(event.target.value))}>{board.columns.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={13} /></label>
  </article>
}
