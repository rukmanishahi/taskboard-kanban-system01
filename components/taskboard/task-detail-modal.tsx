'use client'

import { useEffect, useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { ArrowRight, CalendarDays, Check, Clock3, MessageCircle, Send, Trash2, X } from 'lucide-react'
import { apiRequest, formatShortDate, relativeTime, type Activity, type Board, type Comment, type MemberRole, type Priority, type Task, type User, swrFetcher } from '@/lib/taskboard-client'

type TaskDetails = { task: Task; comments: Comment[]; activity: Activity[] }

export function TaskDetailModal({ task, board, user, role, onClose, onChanged }: { task: Task; board: Board; user: User; role: MemberRole; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const { data, mutate, isLoading } = useSWR<TaskDetails>(`/api/tasks/${task.id}`, swrFetcher)
  const activeTask = data?.task ?? task
  const [priority, setPriority] = useState<Priority>(task.priority)
  const [saving, setSaving] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const allTasks = board.columns.flatMap((column) => column.tasks)
  const dueWeekday = activeTask.dueDate ? new Date(`${activeTask.dueDate}T12:00:00`).getDay() : new Date().getDay()
  const chartBars = [1, 2, 3, 4, 2, 3, 1]

  useEffect(() => { setPriority(activeTask.priority) }, [activeTask.id, activeTask.priority])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      await apiRequest(`/api/tasks/${task.id}`, { method: 'PUT', body: JSON.stringify({ title: form.get('title'), description: form.get('description'), priority, dueDate: form.get('dueDate') || null, assigneeId: form.get('assigneeId') || null }) })
      setSuccess('Your changes are tucked in.')
      await Promise.all([mutate(), onChanged()])
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not save this task.')
    } finally {
      setSaving(false)
    }
  }

  async function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = commentText.trim()
    if (!content) return
    setError('')
    try {
      await apiRequest(`/api/tasks/${task.id}/comments`, { method: 'POST', body: JSON.stringify({ content }) })
      setCommentText('')
      await mutate()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not add your note.')
    }
  }

  async function deleteComment(comment: Comment) {
    if (!window.confirm('Remove this note?')) return
    try {
      await apiRequest(`/api/comments/${comment.id}`, { method: 'DELETE' })
      await mutate()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not remove that note.')
    }
  }

  async function deleteTask() {
    if (!window.confirm(`Delete “${activeTask.title}”? This cannot be undone.`)) return
    try {
      await apiRequest(`/api/tasks/${task.id}`, { method: 'DELETE' })
      await onChanged()
      onClose()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not delete that task.')
    }
  }

  return <div className="modal-backdrop task-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="task-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="task-detail-title"><div className="task-modal-top"><div className="task-modal-brand"><span className="modal-brand-dot" /> THE LITTLE DETAILS</div><button className="dialog-close" type="button" onClick={onClose} aria-label="Close task details"><X size={18} /></button></div><div className="task-modal-scroll">
    <div className="task-detail-head"><p className="eyebrow">{board.name} <span aria-hidden="true">/</span> {board.columns.find((column) => column.id === activeTask.columnId)?.name}</p><h2 id="task-detail-title">{activeTask.title}</h2><p className="task-detail-sub">One little step at a time is still a lovely way to get there.</p></div>
    <section className="task-date-time"><div className="date-block"><span className="eyebrow">DATE</span><div className="date-block-main"><span className="date-icon"><CalendarDays size={18} /></span><div><strong>{activeTask.dueDate ? new Intl.DateTimeFormat('en', { day: 'numeric' }).format(new Date(`${activeTask.dueDate}T12:00:00`)) : '—'}</strong><small>{activeTask.dueDate ? new Intl.DateTimeFormat('en', { month: 'short' }).format(new Date(`${activeTask.dueDate}T12:00:00`)) : 'Any day'}</small></div></div><span className="date-block-foot">{activeTask.dueDate ? formatShortDate(activeTask.dueDate) : 'No due date yet'}</span></div><div className="time-block"><span className="eyebrow">TIME</span><div className="time-block-main"><span className="time-icon"><Clock3 size={17} /></span><div><strong>All day</strong><small>at your own pace</small></div></div><span className="date-block-foot">The day is yours</span></div></section>
    <div className="task-week-pills" aria-label="Tasks due by day of week">{['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].map((day, index) => { const dayNumber = (index + 1) % 7; const count = allTasks.filter((item) => item.dueDate && new Date(`${item.dueDate}T12:00:00`).getDay() === dayNumber).length; return <span key={day} className={dueWeekday === dayNumber ? 'task-weekday-pill selected' : 'task-weekday-pill'}><strong>{day}</strong><small>{count}</small></span> })}</div>
    <section className="task-audience"><div className="audience-head"><div><p className="eyebrow">A LITTLE MOMENTUM</p><h3>Audience <em>flow</em></h3></div><span className="audience-filter">THIS WEEK</span></div><div className="task-flow-chart" role="img" aria-label="Weekly task activity chart"><svg viewBox="0 0 320 88" preserveAspectRatio="none"><path d="M4 69H316M4 43H316M4 17H316" className="chart-grid-line" /><path d="M9 61 C35 56, 34 28, 69 38 S106 75, 133 53 S175 17, 196 35 S226 57, 250 31 S283 44, 311 20" className="task-chart-path" /><circle cx="250" cy="31" r="4" className="task-chart-dot" /></svg><div className="task-flow-bars">{chartBars.map((height, index) => <span key={index} className={index === dueWeekday ? 'active' : ''} style={{ height: `${12 + height * 8}px` }} />)}</div></div><div className="task-chart-caption"><span>{allTasks.length} little tasks</span><span>73% in motion</span></div></section>
    <form className="task-edit-form" key={`${task.id}-${activeTask.updatedAt ?? ''}`} onSubmit={(event) => { void save(event) }}><label className="edit-label">Task title<input name="title" required defaultValue={activeTask.title} maxLength={180} /></label><label className="edit-label">A few details<textarea name="description" defaultValue={activeTask.description} rows={3} maxLength={5000} placeholder="Add a little context…" /></label><div className="form-two-columns"><label className="edit-label">Due date<input type="date" name="dueDate" defaultValue={activeTask.dueDate ?? ''} /></label><label className="edit-label">Who&apos;s on it?<select name="assigneeId" defaultValue={activeTask.assigneeId ?? ''}><option value="">Unassigned for now</option>{board.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label></div><fieldset className="priority-picker"><legend>Priority</legend><div>{(['low', 'medium', 'high'] as const).map((item) => <button key={item} type="button" className={`priority-choice priority-${item} ${priority === item ? 'chosen' : ''}`} aria-pressed={priority === item} onClick={() => setPriority(item)}><span />{item}</button>)}</div></fieldset><div className="task-save-row"><button className="button-dark" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'} <Check size={16} /></button>{role === 'owner' && <button className="delete-task-button" type="button" onClick={() => { void deleteTask() }}><Trash2 size={15} /> Delete task</button>}</div>{error && <p className="form-error" role="alert">{error}</p>}{success && <p className="form-success" role="status">{success}</p>}</form>
    <section className="task-comments-section"><div className="detail-section-heading"><div><p className="eyebrow">A FEW NOTES</p><h3>Comments <span>{data?.comments.length ?? 0}</span></h3></div><MessageCircle size={19} /></div><div className="comments-list">{data?.comments.length ? data.comments.map((comment) => <article className="comment-row" key={comment.id}><span className="comment-avatar">{comment.authorName.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><div className="comment-content"><div className="comment-byline"><strong>{comment.authorName}</strong><span>{relativeTime(comment.createdAt)}</span></div><p>{comment.content}</p></div>{comment.userId === user.id && <button type="button" className="comment-delete" aria-label="Delete your comment" onClick={() => { void deleteComment(comment) }}><X size={14} /></button>}</article>) : <div className="comments-empty">{isLoading ? 'Gathering your notes…' : 'No notes yet. Be the first to leave one.'}</div>}</div><form className="comment-form" onSubmit={(event) => { void addComment(event) }}><label className="sr-only" htmlFor="comment-input">Write a comment</label><input id="comment-input" value={commentText} onChange={(event) => setCommentText(event.target.value)} placeholder="Leave a little note…" maxLength={2000} /><button type="submit" aria-label="Send comment" disabled={!commentText.trim()}><Send size={16} /></button></form></section>
    <section className="task-activity-section"><div className="detail-section-heading"><div><p className="eyebrow">THE LITTLE THINGS THAT HAPPENED</p><h3>Activity</h3></div></div>{data?.activity.length ? <div className="activity-list">{data.activity.map((item) => <div className="activity-row" key={item.id}><span className="activity-dot" /><span><strong>{item.userName}</strong> {item.action}</span><small>{relativeTime(item.createdAt)}</small></div>)}</div> : <p className="activity-empty">Every task starts somewhere. This one&apos;s just getting started.</p>}</section>
    </div><footer className="task-modal-footer"><span>{isLoading ? 'Loading task details…' : `Created ${relativeTime(activeTask.createdAt)}`}</span><button type="button" className="footer-close-button" onClick={onClose}>All done <ArrowRight size={15} /></button></footer></section></div>
}
