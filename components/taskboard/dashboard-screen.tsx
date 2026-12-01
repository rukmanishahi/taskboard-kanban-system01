'use client'

import { useState, type FormEvent } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Clock3, LogOut, MoreHorizontal, Pencil, Plus, Search, Sparkles, Trash2, UserRoundCheck } from 'lucide-react'
import { apiRequest, initials, type Board, type MemberRole, type User } from '@/lib/taskboard-client'

type BoardSummary = Pick<Board, 'id' | 'name' | 'description' | 'ownerId' | 'createdAt' | 'taskCount' | 'memberCount' | 'role'> & { members?: Board['members'] }
type DashboardScreenProps = {
  user: User
  boards: BoardSummary[]
  loading: boolean
  onOpenBoard: (id: number) => void
  onRefresh: () => Promise<unknown>
  onQuickLink: (filter: 'due' | 'mine' | 'recent') => void
  onLogout: () => void
}

const boardColors = ['board-yellow', 'board-pink', 'board-blue', 'board-sage', 'board-lilac']

export function DashboardScreen({ user, boards, loading, onOpenBoard, onRefresh, onQuickLink, onLogout }: DashboardScreenProps) {
  const [filter, setFilter] = useState<'all' | 'owned' | 'shared'>('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<BoardSummary | null>(null)
  const owned = boards.filter((board) => board.role === 'owner')
  const shared = boards.filter((board) => board.role === 'member')
  const visibleBoards = filter === 'owned' ? owned : filter === 'shared' ? shared : boards

  function startEdit(event: React.MouseEvent, board: BoardSummary) {
    event.stopPropagation()
    setEditing(board)
    setModalOpen(true)
  }

  async function deleteBoard(event: React.MouseEvent, board: BoardSummary) {
    event.stopPropagation()
    if (!window.confirm(`Delete “${board.name}” and all of its tasks? This cannot be undone.`)) return
    try {
      await apiRequest(`/api/boards/${board.id}`, { method: 'DELETE' })
      await onRefresh()
    } catch (issue) {
      window.alert(issue instanceof Error ? issue.message : 'Could not delete that board.')
    }
  }

  return (
    <main className="dashboard-screen">
      <div className="dashboard-topline">
        <a className="brand-lockup" href="#home" aria-label="TaskBoard home"><span className="brand-mark"><span /></span> taskboard</a>
        <div className="topline-actions">
          <span className="welcome-label">Hey, {user.name.split(' ')[0]}</span>
          <button className="icon-button outlined" type="button" onClick={onLogout} aria-label="Log out"><LogOut size={17} /></button>
        </div>
      </div>
      <div className="dashboard-hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="tiny-spark">✳</span> YOUR SPACE TO MAKE IT HAPPEN</div>
          <h1>Your <em>boards.</em></h1>
          <p>Little plans, big ideas, and everything in between.</p>
        </div>
        <div className="hero-doodle" aria-hidden="true"><span className="doodle-circle" /><span className="doodle-star">✳</span><span className="doodle-note">make room<br />for good things</span></div>
      </div>
      <section className="dashboard-layout">
        <div className="board-list-section">
          <div className="section-heading-row">
            <div><p className="eyebrow">YOUR COLLECTION</p><h2>All the good stuff <span>{boards.length}</span></h2></div>
            <button className="button-dark create-board-button" type="button" onClick={() => { setEditing(null); setModalOpen(true) }}><Plus size={17} /> New board</button>
          </div>
          <div className="filter-pills" role="group" aria-label="Filter boards">
            {(['all', 'owned', 'shared'] as const).map((item) => <button key={item} type="button" className={filter === item ? 'filter-pill active' : 'filter-pill'} onClick={() => setFilter(item)}>{item === 'all' ? 'All' : item === 'owned' ? 'Owned' : 'Shared'}<span>{item === 'all' ? boards.length : item === 'owned' ? owned.length : shared.length}</span></button>)}
          </div>
          {loading ? <div className="board-loading">Gathering your boards…</div> : visibleBoards.length ? (
            <div className="board-grid">
              {visibleBoards.map((board, index) => <article key={board.id} className={`board-card ${boardColors[index % boardColors.length]}`}>
                <div className="board-card-top"><span className="board-kicker">{board.role === 'owner' ? 'YOUR BOARD' : 'SHARED WITH YOU'}</span>{board.role === 'owner' && <div className="board-actions"><button type="button" aria-label={`Rename ${board.name}`} onClick={(event) => startEdit(event, board)}><Pencil size={15} /></button><button type="button" aria-label={`Delete ${board.name}`} onClick={(event) => deleteBoard(event, board)}><Trash2 size={15} /></button></div>}</div>
                <button type="button" className="board-card-open" onClick={() => onOpenBoard(board.id)}><h3>{board.name}</h3></button>
                <p className="board-card-description">{board.description || 'A lovely place to collect your next steps.'}</p>
                <div className="board-card-footer"><div className="board-stats"><span><span className="stat-dot" /> {board.taskCount ?? 0} tasks</span><span><UserRoundCheck size={14} /> {board.memberCount ?? 1} people</span></div><div className="avatar-stack">{(board.members ?? []).slice(0, 3).map((member) => <span key={member.id} className="avatar-mini" title={member.name}>{initials(member.name)}</span>)}{(!board.members || board.members.length === 0) && <span className="avatar-mini">{initials(user.name)}</span>}</div></div>
                <button type="button" className="board-card-arrow" aria-label={`Open board ${board.name}`} onClick={() => onOpenBoard(board.id)}><ArrowUpRight size={17} /></button>
              </article>)}
              <button className="board-card board-card-add" type="button" onClick={() => { setEditing(null); setModalOpen(true) }}><span className="add-ring"><Plus size={22} /></span><strong>Start something<br />lovely</strong><span>Make a new board</span></button>
            </div>
          ) : <div className="empty-boards"><div className="empty-star">✳</div><h3>{filter === 'shared' ? 'No shared boards just yet' : 'Your next good idea starts here'}</h3><p>Create a board to give all those little plans a home.</p><button className="button-dark" type="button" onClick={() => { setEditing(null); setModalOpen(true) }}><Plus size={17} /> Create a board</button></div>}
        </div>
        <aside className="quick-panel">
          <div className="quick-panel-header"><span className="quick-panel-spark">✳</span><div><p className="eyebrow">A LITTLE NUDGE</p><h2>Pick up where<br />you left off</h2></div></div>
          <div className="quick-links">
            <button type="button" onClick={() => onQuickLink('due')}><span className="quick-icon quick-icon-pink"><Clock3 size={16} /></span><span><strong>Due soon</strong><small>See what needs a little love</small></span><span className="quick-arrow"><ArrowRight size={16} /></span></button>
            <button type="button" onClick={() => onQuickLink('mine')}><span className="quick-icon quick-icon-yellow"><UserRoundCheck size={16} /></span><span><strong>Assigned to me</strong><small>Your next little wins</small></span><span className="quick-arrow"><ArrowRight size={16} /></span></button>
            <button type="button" onClick={() => onQuickLink('recent')}><span className="quick-icon quick-icon-blue"><ArrowDownRight size={16} /></span><span><strong>Recently moved</strong><small>See what&apos;s in motion</small></span><span className="quick-arrow"><ArrowRight size={16} /></span></button>
          </div>
          <div className="quick-footer"><Sparkles size={15} /> One thing at a time is still progress.</div>
        </aside>
      </section>
      {modalOpen && <BoardModal board={editing} onClose={() => setModalOpen(false)} onSaved={async (id) => { setModalOpen(false); await onRefresh(); onOpenBoard(id) }} />}
    </main>
  )
}

function BoardModal({ board, onClose, onSaved }: { board: BoardSummary | null; onClose: () => void; onSaved: (id: number) => Promise<void> }) {
  const [name, setName] = useState(board?.name ?? '')
  const [description, setDescription] = useState(board?.description ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = board
        ? await apiRequest<{ board: Board }>(`/api/boards/${board.id}`, { method: 'PUT', body: JSON.stringify({ name, description }) })
        : await apiRequest<{ board: Board }>('/api/boards', { method: 'POST', body: JSON.stringify({ name, description }) })
      await onSaved(result.board.id)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not save the board.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="dialog-card board-dialog" role="dialog" aria-modal="true" aria-labelledby="board-dialog-title"><button className="dialog-close" type="button" onClick={onClose} aria-label="Close dialog">×</button><div className="dialog-sticker">✳</div><p className="eyebrow">A FRESH LITTLE SPACE</p><h2 id="board-dialog-title">{board ? 'Give it a new name.' : 'What are we making?'}</h2><p className="dialog-intro">{board ? 'A small edit can make a board feel brand new.' : 'Every lovely plan needs somewhere to begin.'}</p><form className="dialog-form" onSubmit={submit}><label>Board name<input autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Saturday picnic plans" /></label><label>A little description <span className="optional-label">OPTIONAL</span><textarea maxLength={1000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What would you like to make happen?" /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="button-dark dialog-submit" disabled={saving}>{saving ? 'Saving…' : board ? 'Save changes' : 'Create my board'} <ArrowRight size={17} /></button></form><div className="column-note">Your board comes with To do, In progress, and Done columns.</div></section></div>
}
