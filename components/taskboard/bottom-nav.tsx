'use client'

import { CalendarDays, Columns3, House, Plus, UsersRound } from 'lucide-react'

type BottomNavProps = {
  view: 'dashboard' | 'board' | 'planner'
  onHome: () => void
  onBoard: () => void
  onPlanner: () => void
  onMembers: () => void
  onCreate: () => void
}

export function BottomNav({ view, onHome, onBoard, onPlanner, onMembers, onCreate }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      <button type="button" aria-label="Home" aria-current={view === 'dashboard' ? 'page' : undefined} onClick={onHome}><House size={19} /></button>
      <button type="button" aria-label="Board" aria-current={view === 'board' ? 'page' : undefined} onClick={onBoard}><Columns3 size={19} /></button>
      <button type="button" className="nav-plus" aria-label="Create a new task" onClick={onCreate}><Plus size={22} strokeWidth={2.5} /></button>
      <button type="button" aria-label="Activity" aria-current={view === 'planner' ? 'page' : undefined} onClick={onPlanner}><CalendarDays size={19} /></button>
      <button type="button" aria-label="Board members" onClick={onMembers}><UsersRound size={19} /></button>
    </nav>
  )
}
