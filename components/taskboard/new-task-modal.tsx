'use client'

import { useState, type FormEvent } from 'react'
import { ArrowRight, CalendarDays, X } from 'lucide-react'
import { apiRequest, type Board, type Priority } from '@/lib/taskboard-client'

export function NewTaskModal({ board, onClose, onCreated }: { board: Board; onClose: () => void; onCreated: () => Promise<void> }) {
  const firstColumn = board.columns[0]
  const [columnId, setColumnId] = useState(firstColumn ? String(firstColumn.id) : '')
  const [priority, setPriority] = useState<Priority>('medium')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError('')
    setSaving(true)
    try {
      await apiRequest(`/api/columns/${columnId}/tasks`, { method: 'POST', body: JSON.stringify({ title: data.get('title'), description: data.get('description'), priority, dueDate: data.get('dueDate') || null, assigneeId: data.get('assigneeId') || null }) })
      await onCreated()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not create that task.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="dialog-card task-create-dialog" role="dialog" aria-modal="true" aria-labelledby="create-task-title"><button className="dialog-close" type="button" onClick={onClose} aria-label="Close dialog"><X size={17} /></button><p className="eyebrow">A NEW LITTLE STEP</p><h2 id="create-task-title">What&apos;s next?</h2><p className="dialog-intro">Add a task to <strong>{board.name}</strong> and keep the good things moving.</p><form className="dialog-form" onSubmit={submit}><label>Task title<input autoFocus required name="title" maxLength={180} placeholder="Pick a picnic spot" /></label><label>Details <span className="optional-label">OPTIONAL</span><textarea name="description" rows={3} maxLength={5000} placeholder="A few helpful details…" /></label><div className="form-two-columns"><label>Column<select value={columnId} onChange={(event) => setColumnId(event.target.value)} required>{board.columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}</select></label><label>Due date<span className="input-icon-wrap"><CalendarDays size={15} /><input type="date" name="dueDate" /></span></label></div><fieldset className="priority-picker"><legend>Give it a priority</legend><div>{(['low', 'medium', 'high'] as const).map((item) => <button key={item} type="button" className={`priority-choice priority-${item} ${priority === item ? 'chosen' : ''}`} aria-pressed={priority === item} onClick={() => setPriority(item)}><span />{item}</button>)}</div></fieldset><label>Who&apos;s on it? <span className="optional-label">OPTIONAL</span><select name="assigneeId" defaultValue=""><option value="">Unassigned for now</option>{board.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="button-dark dialog-submit" type="submit" disabled={saving || !columnId}>{saving ? 'Adding…' : 'Add this task'} <ArrowRight size={17} /></button></form></section></div>
}
