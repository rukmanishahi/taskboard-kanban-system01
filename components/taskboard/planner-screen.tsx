'use client'

import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Clock3, Sparkles } from 'lucide-react'
import { formatShortDate, initials, type Board, type Task, type User } from '@/lib/taskboard-client'

type QuickFilter = 'due' | 'mine' | 'recent' | null

function mondayOf(date: Date) {
  const monday = new Date(date)
  const day = monday.getDay()
  monday.setDate(monday.getDate() + (day === 0 ? -6 : 1 - day))
  monday.setHours(12, 0, 0, 0)
  return monday
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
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

export function PlannerScreen({ board, user, quickFilter, onOpenTask, onBackToBoard }: { board: Board; user: User; quickFilter: QuickFilter; onOpenTask: (task: Task) => void; onBackToBoard: () => void }) {
  const [weekOffset, setWeekOffset] = useState(0)
  const [selectedDay, setSelectedDay] = useState(dateKey(new Date()))
  const today = new Date()
  const week = mondayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + weekOffset * 7))
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => { const date = new Date(week); date.setDate(week.getDate() + index); return date }), [week.toDateString()])
  const allTasks = board.columns.flatMap((column) => column.tasks.map((task) => ({ ...task, columnName: column.name })))
  const dueCounts = days.map((day) => allTasks.filter((task) => task.dueDate === dateKey(day)).length)
  const maximum = Math.max(1, ...dueCounts)
  const activeTitle = quickFilter === 'due' ? 'Due soon' : quickFilter === 'mine' ? 'Your next little wins' : quickFilter === 'recent' ? 'Recently in motion' : 'A week in little steps'
  let tasks = [...allTasks]
  if (quickFilter === 'due') tasks = tasks.filter((task) => task.dueDate && task.dueDate >= dateKey(today) && task.dueDate <= dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7)))
  if (quickFilter === 'mine') tasks = tasks.filter((task) => task.assigneeId === user.id)
  if (quickFilter === 'recent') tasks.sort((first, second) => second.updatedAt.localeCompare(first.updatedAt))
  else tasks.sort((first, second) => (first.dueDate ?? '9999').localeCompare(second.dueDate ?? '9999'))
  const selectedTasks = quickFilter === 'due' || quickFilter === 'mine' || quickFilter === 'recent' ? tasks : tasks.filter((task) => task.dueDate === selectedDay)
  const peakIndex = Math.max(0, dueCounts.indexOf(maximum))
  const chartPoints = dueCounts.map((count, index) => `${38 + index * 42},${94 - (count / maximum) * 48 - (index === peakIndex ? 5 : 0)}`).join(' ')
  const weekLabelDate = new Date(week)
  weekLabelDate.setDate(week.getDate() + 3)
  const label = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(weekLabelDate)

  function changeWeek(direction: -1 | 1) {
    const nextMonday = new Date(week)
    nextMonday.setDate(week.getDate() + direction * 7)
    setWeekOffset((offset) => offset + direction)
    setSelectedDay(dateKey(nextMonday))
  }

  return (
    <main className="planner-screen">
      <header className="planner-header">
        <div className="planner-topline">
          <a className="brand-lockup" href="#home"><span className="brand-mark"><span /></span> taskboard</a>
          <button className="icon-button outlined" type="button" onClick={onBackToBoard} aria-label="Back to board"><ArrowLeft size={17} /></button>
        </div>
        <div className="planner-title-row">
          <div>
            <p className="eyebrow">A LITTLE SPACE TO LOOK AHEAD</p>
            <h1>{activeTitle.split(' ').slice(0, -1).join(' ')} <em>{activeTitle.split(' ').slice(-1)}</em></h1>
          </div>
        </div>
      </header>
      <section className="planner-date-time">
        <div className="date-block">
          <span className="eyebrow">DATE</span>
          <div className="date-block-main">
            <span className="date-icon"><CalendarDays size={19} /></span>
            <div><strong>{new Intl.DateTimeFormat('en', { day: 'numeric' }).format(today)}</strong><small>{new Intl.DateTimeFormat('en', { month: 'short' }).format(today)}</small></div>
          </div>
        </div>
        <div className="time-block">
          <span className="eyebrow">TIME</span>
          <div className="time-block-main">
            <span className="time-icon"><Clock3 size={18} /></span>
            <div><strong>All day</strong><small>at your own pace</small></div>
          </div>
        </div>
      </section>
      <section className="week-section">
        <div className="week-heading">
          <div><p className="eyebrow">YOUR LITTLE WEEK</p><h2>{label}</h2></div>
          <div className="week-controls">
            <button type="button" aria-label="Previous week" onClick={() => changeWeek(-1)}><ChevronLeft size={17} /></button>
            <button type="button" aria-label="Next week" onClick={() => changeWeek(1)}><ChevronRight size={17} /></button>
          </div>
        </div>
        <div className="weekday-row">
          {days.map((day, index) => (
            <button
              key={dateKey(day)}
              type="button"
              className={`weekday-pill ${selectedDay === dateKey(day) ? 'selected' : ''} ${dateKey(day) === dateKey(new Date()) ? 'is-today' : ''}`}
              onClick={() => setSelectedDay(dateKey(day))}
            >
              <span>{['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'][index]}</span>
              <strong>{day.getDate()}</strong>
            </button>
          ))}
        </div>
      </section>
      <section className="audience-card">
        <div className="audience-head">
          <div><h2>Audience <em>flow</em></h2></div>
          <span className="audience-total">{allTasks.length}<small>steps</small></span>
        </div>
        <div className="chart-legend">
          <span><i className="legend-line" /> due-date rhythm</span>
          <span><i className="legend-bar" /> little tasks</span>
        </div>
        <div className="flow-chart" role="img" aria-label={`Task activity flow for ${label}; ${allTasks.length} tasks across the board`}>
          <div className="chart-y-labels"><span>3</span><span>2</span><span>1</span><span>0</span></div>
          <svg className="flow-line" viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden="true">
            <path className="chart-grid-line" d="M0 26H300M0 57H300M0 88H300" />
            <path className="chart-area" d={`M${chartPoints.replaceAll(' ', ' L')} L290 112 L38 112 Z`} />
            <polyline points={chartPoints} fill="none" stroke="#111" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            {chartPoints.split(' ').map((point, index) => (
              <circle key={point + index} cx={point.split(',')[0]} cy={point.split(',')[1]} r={selectedDay === dateKey(days[index]) ? '5' : '3'} fill={selectedDay === dateKey(days[index]) ? '#111' : '#fff'} stroke="#111" strokeWidth="2" />
            ))}
          </svg>
          <div className="chart-bars">
            {dueCounts.map((count, index) => (
              <button key={dateKey(days[index])} type="button" className={selectedDay === dateKey(days[index]) ? 'chart-bar active' : 'chart-bar'} onClick={() => setSelectedDay(dateKey(days[index]))} aria-label={`${count} tasks due on ${new Intl.DateTimeFormat('en', { weekday: 'long' }).format(days[index])}`}>
                <i style={{ height: `${Math.max(11, (count / maximum) * 68)}%` }} />
              </button>
            ))}
          </div>
        </div>
        <div className="chart-x-labels">{days.map((day, index) => <span key={dateKey(day)}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}</span>)}</div>
        <div className="chart-footnote"><span>easy does it</span><span>{dueCounts.reduce((sum, count) => sum + count, 0)} due this week <Sparkles size={13} /></span></div>
      </section>
      <section className="planner-task-list">
        <div className="planner-list-heading">
          <div>
            <p className="eyebrow">{quickFilter ? 'YOUR SHORT LIST' : new Intl.DateTimeFormat('en', { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date(`${selectedDay}T12:00:00`)).toUpperCase()}</p>
            <h2>{quickFilter ? 'A few things to keep close' : "What's on the day?"}</h2>
          </div>
          <button className="planner-open-board" type="button" onClick={onBackToBoard}>Board <ArrowRight size={14} /></button>
        </div>
        {selectedTasks.length ? (
          <div className="planner-task-stack">
            {selectedTasks.map((task) => (
              <button type="button" className="planner-task-row" key={task.id} onClick={() => onOpenTask(task)}>
                <span className={`planner-task-dot priority-${task.priority}`} />
                <span className="planner-task-copy">
                  <strong>{task.title}</strong>
                  <small>{(task as Task & { columnName?: string }).columnName} · {task.assigneeName ? `with ${task.assigneeName.split(' ')[0]}` : 'unassigned'}</small>
                </span>
                <span className="planner-task-date">{formatShortDate(task.dueDate)}</span>
                <span className="planner-task-avatar">{task.assigneeName ? initials(task.assigneeName) : '·'}</span>
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        ) : (
          <div className="planner-empty">
            <span>✳</span>
            <p>No little tasks on this day yet.<br />Leave some room for a nice surprise.</p>
          </div>
        )}
      </section>
      <BrandFooterLogo />
    </main>
  )
}
