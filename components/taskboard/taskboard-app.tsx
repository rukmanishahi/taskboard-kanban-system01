'use client'

import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { AlertCircle, LoaderCircle } from 'lucide-react'
import { apiRequest, swrFetcher, type Board, type Task, type User } from '@/lib/taskboard-client'
import { AuthScreen } from '@/components/taskboard/auth-screen'
import { DashboardScreen } from '@/components/taskboard/dashboard-screen'
import { BottomNav } from '@/components/taskboard/bottom-nav'
import { BoardScreen } from '@/components/taskboard/board-screen'
import { TaskDetailModal } from '@/components/taskboard/task-detail-modal'
import { MembersModal } from '@/components/taskboard/members-modal'
import { NewTaskModal } from '@/components/taskboard/new-task-modal'
import { PlannerScreen } from '@/components/taskboard/planner-screen'

type Screen = 'dashboard' | 'board' | 'planner'
type QuickFilter = 'due' | 'mine' | 'recent' | null

export function TaskBoardApp() {
  const { data: session, error: sessionError, mutate: refreshSession } = useSWR<{ user: User }>('/api/auth/me', swrFetcher, { shouldRetryOnError: false })
  const user = session?.user
  const { data: boardsResult, mutate: refreshBoards, isLoading: boardsLoading } = useSWR<{ boards: Board[] }>(user ? '/api/boards' : null, swrFetcher)
  const [view, setView] = useState<Screen>('dashboard')
  const [signedOut, setSignedOut] = useState(false)
  const [selectedBoardId, setSelectedBoardId] = useState<number | null>(null)
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [membersOpen, setMembersOpen] = useState(false)
  const [newTaskOpen, setNewTaskOpen] = useState(false)
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(null)
  const { mutate: mutateKey } = useSWRConfig()
  const { data: boardResult, mutate: refreshBoard, isLoading: boardLoading, error: boardError } = useSWR<{ board: Board }>(user && selectedBoardId ? `/api/boards/${selectedBoardId}` : null, swrFetcher)
  const boards = boardsResult?.boards ?? []
  const board = boardResult?.board
  const role = board?.members?.find((member) => member.id === user?.id)?.role ?? 'member'

  async function refreshCurrentBoard() {
    await Promise.all([
      refreshBoard(),
      refreshBoards(),
      mutateKey((key) => typeof key === 'string' && selectedBoardId !== null && key.startsWith(`/api/boards/${selectedBoardId}/tasks`)),
    ])
  }

  async function signOut() {
    await apiRequest('/api/auth/logout', { method: 'POST' })
    setSelectedBoardId(null)
    setView('dashboard')
    setSignedOut(true)
    await mutateKey(() => true, undefined, { revalidate: false })
    await refreshSession(undefined, { revalidate: false })
  }

  function openBoard(id: number) {
    setSelectedBoardId(id)
    setView('board')
  }

  function openPlanner(filter: QuickFilter = null) {
    if (!selectedBoardId && boards[0]) setSelectedBoardId(boards[0].id)
    setQuickFilter(filter)
    setView('planner')
  }

  function createTask() {
    if (!selectedBoardId && boards[0]) setSelectedBoardId(boards[0].id)
    setView('board')
    setNewTaskOpen(true)
  }

  function openMembers() {
    if (!selectedBoardId && boards[0]) setSelectedBoardId(boards[0].id)
    if (selectedBoardId || boards[0]) setMembersOpen(true)
    else setView('dashboard')
  }

  if (!user && !sessionError && !signedOut) return <div className="app-loading"><LoaderCircle className="loading-spinner" size={25} /><span>Finding your little corner…</span></div>
  if (!user) return <AuthScreen onSignedIn={(signedIn) => { setSignedOut(false); void refreshSession({ user: signedIn }, { revalidate: false }) }} />

  return <div className="taskboard-app">
    {view === 'dashboard' && <DashboardScreen user={user} boards={boards} loading={boardsLoading} onOpenBoard={openBoard} onRefresh={async () => { await refreshBoards() }} onQuickLink={openPlanner} onLogout={() => { void signOut() }} />}
    {view === 'board' && (board ? <BoardScreen board={board} user={user} role={role} onOpenTask={setSelectedTask} onRefresh={refreshCurrentBoard} onOpenMembers={openMembers} onCreateTask={() => setNewTaskOpen(true)} /> : <LoadingBoard message={boardError instanceof Error ? boardError.message : boardLoading ? 'Opening your board…' : 'This board is not available.'} onBack={() => setView('dashboard')} />)}
    {view === 'planner' && (board ? <PlannerScreen board={board} user={user} quickFilter={quickFilter} onOpenTask={setSelectedTask} onBackToBoard={() => setView('board')} /> : <LoadingBoard message={boards.length ? 'Opening your planner…' : 'Create a board to start planning.'} onBack={() => setView('dashboard')} />)}
    <BottomNav view={view} onHome={() => setView('dashboard')} onBoard={() => { if (selectedBoardId) setView('board'); else if (boards[0]) openBoard(boards[0].id); else setView('dashboard') }} onPlanner={() => openPlanner()} onMembers={openMembers} onCreate={createTask} />
    {selectedTask && board && <TaskDetailModal task={selectedTask} board={board} user={user} role={role} onClose={() => setSelectedTask(null)} onChanged={refreshCurrentBoard} />}
    {membersOpen && board && <MembersModal board={board} user={user} role={role} onClose={() => setMembersOpen(false)} onChanged={refreshCurrentBoard} />}
    {newTaskOpen && board && <NewTaskModal board={board} onClose={() => setNewTaskOpen(false)} onCreated={async () => { setNewTaskOpen(false); await refreshCurrentBoard() }} />}
    {newTaskOpen && !board && <div className="modal-backdrop"><section className="dialog-card dialog-message" role="dialog" aria-modal="true" aria-labelledby="no-board-title"><button className="dialog-close" type="button" onClick={() => setNewTaskOpen(false)} aria-label="Close dialog">×</button><p className="eyebrow">FIRST THINGS FIRST</p><h2 id="no-board-title">A task needs a home.</h2><p className="dialog-intro">Create your first board and then we&apos;ll help you add a task.</p><button className="button-dark" type="button" onClick={() => { setNewTaskOpen(false); setView('dashboard') }}>Choose a board <span aria-hidden="true">→</span></button></section></div>}
  </div>
}

function LoadingBoard({ message, onBack }: { message: string; onBack: () => void }) {
  return <main className="board-loading-screen"><div className="loading-illustration"><AlertCircle size={25} /></div><p>{message}</p><button className="button-dark" type="button" onClick={onBack}>Back to boards</button></main>
}
