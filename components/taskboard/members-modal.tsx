'use client'

import { useState, type FormEvent } from 'react'
import { ArrowRight, Crown, Mail, UserRoundPlus, X } from 'lucide-react'
import { apiRequest, initials, type Board, type MemberRole, type User } from '@/lib/taskboard-client'

export function MembersModal({ board, user, role, onClose, onChanged }: { board: Board; user: User; role: MemberRole; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const owner = role === 'owner'

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const result = await apiRequest<{ member: { name: string } }>(`/api/boards/${board.id}/members`, { method: 'POST', body: JSON.stringify({ email }) })
      setEmail('')
      setNotice(`${result.member.name.split(' ')[0]} is on the board now.`)
      await onChanged()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not add that person.')
    } finally {
      setSaving(false)
    }
  }

  async function removeMember(memberId: number, name: string) {
    if (!window.confirm(`Remove ${name} from this board?`)) return
    setError('')
    try {
      await apiRequest(`/api/boards/${board.id}/members/${memberId}`, { method: 'DELETE' })
      await onChanged()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Could not remove that person.')
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="dialog-card members-dialog" role="dialog" aria-modal="true" aria-labelledby="members-title"><button className="dialog-close" type="button" onClick={onClose} aria-label="Close dialog"><X size={17} /></button><div className="member-dialog-sticker"><UserRoundPlus size={19} /></div><p className="eyebrow">BETTER TOGETHER</p><h2 id="members-title">The lovely people.</h2><p className="dialog-intro">Add a friend who already has a TaskBoard account.</p><div className="members-list">{board.members.map((member, index) => <div className="member-row" key={member.id}><span className={`member-avatar member-avatar-${index % 4}`}>{initials(member.name)}</span><span className="member-details"><strong>{member.name}{member.id === user.id ? ' (you)' : ''}</strong><small>{member.email}</small></span><span className={`member-role ${member.role === 'owner' ? 'owner-role' : ''}`}>{member.role === 'owner' && <Crown size={12} />}{member.role}</span>{owner && member.role !== 'owner' && <button className="member-remove" type="button" onClick={() => { void removeMember(member.id, member.name) }} aria-label={`Remove ${member.name}`}><X size={15} /></button>}</div>)}</div>{owner ? <form className="invite-form" onSubmit={addMember}><label htmlFor="invite-email">Add someone by email</label><div className="invite-input-wrap"><Mail size={16} /><input id="invite-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="friend@example.com" required maxLength={254} /><button type="submit" disabled={saving} aria-label="Add member"><ArrowRight size={17} /></button></div><small>They need an existing TaskBoard account.</small></form> : <p className="member-permission-note">Board owners manage who can join this little space.</p>}{error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-success" role="status">{notice}</p>}</section></div>
}
