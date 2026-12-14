'use client'

import { useState } from 'react'
import { Copy, KeyRound, Loader2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { setAgentPassword, type AgentLogin, type FieldAgentDetail } from '@/services/agents.service'
import { passwordProblems } from '../auth/PasswordStrength'
import { generatePassword } from '../pharmacy/StaffManager'

/** The agent-app sign-in details, shown once (only a hash of the password is kept), with copy buttons. */
export function AgentLoginDialog({ name, login, onDone }: { name: string; login: AgentLogin; onDone: () => void }) {
  const [copied, setCopied] = useState<string | null>(null)
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      toast.success(`${what} copied`)
    } catch {
      toast.error('Couldn’t copy. Select the text and copy it.')
    }
  }
  const all = `KDC+ Agent app sign-in\nMobile number: ${login.username}\nPassword: ${login.password}\nYou will be asked to set your own password when you first sign in.`
  const row = (label: string, value: string, mono = false) => (
    <div>
      <Label htmlFor={`agent-login-${label}`}>{label}</Label>
      <div className="flex gap-2">
        <Input id={`agent-login-${label}`} readOnly value={value} onFocus={(e) => e.currentTarget.select()} className={cn('tnum', mono && 'font-mono')} />
        <Button type="button" variant="secondary" onClick={() => void copy(label, value)} aria-label={`Copy ${label.toLowerCase()}`}>
          <Copy />
          {copied === label ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  )
  return (
    <DialogContent title={`Agent app sign-in for ${name}`} description="Shown once: the password isn’t stored anywhere it could be shown again." className="max-w-lg">
      <DialogBody className="space-y-3">
        {row('Mobile number (username)', login.username)}
        {row('Password', login.password, true)}
        <p className="text-caption text-ink-500">
          Share these only with {name}. They must set their own password at first sign-in. Lost or forgotten: reset it from this agent’s page. Their agent ID {login.agentCode} also works as the username.
        </p>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={() => void copy('Sign-in details', all)}>
          <Copy />
          Copy all
        </Button>
        <Button type="button" onClick={onDone}>Done</Button>
      </DialogFooter>
    </DialogContent>
  )
}

/** "Set / Reset app password": a generated or typed temporary password; the agent is signed out everywhere. */
export function AgentPasswordButton({ agent, onDone }: { agent: FieldAgentDetail; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [own, setOwn] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<AgentLogin | null>(null)
  const has = Boolean(agent.signIn?.hasPassword)
  const problems = own ? passwordProblems(own) : []

  const submit = async () => {
    if (busy || problems.length) return
    setBusy(true)
    setError(null)
    try {
      setIssued(await setAgentPassword(agent.code, own || undefined))
      setOpen(false)
      setOwn('')
      onDone()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <KeyRound />
        {has ? 'Reset app password' : 'Set app password'}
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        {open ? (
          <DialogContent title={`${has ? 'Reset' : 'Set'} ${agent.name}’s app password`} description={`They sign in to the KDC+ Agent app with their mobile number and this password, and choose their own at first sign-in.${has ? ' They are signed out on every device now.' : ''}`} className="max-w-lg">
            <DialogBody className="space-y-3">
              <div>
                <Label htmlFor="agent-own-password">Password</Label>
                <div className="flex gap-2">
                  <Input id="agent-own-password" value={own} onChange={(e) => {
                    setOwn(e.target.value)
                    setError(null)
                  }} placeholder="Leave empty to generate a strong one" autoComplete="new-password" className="font-mono" aria-invalid={problems.length > 0} aria-describedby="agent-own-password-hint" />
                  <Button type="button" variant="secondary" onClick={() => setOwn(generatePassword())}>
                    <Sparkles />
                    Generate
                  </Button>
                </div>
                <p id="agent-own-password-hint" className={cn('mt-1 text-caption', problems.length ? 'text-critical-700' : 'text-ink-400')}>
                  {problems.length ? problems.join(' · ') : 'At least 8 characters. You see it once on the next screen to share.'}
                </p>
              </div>
              {error ? <p role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{error}</p> : null}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
              <Button type="button" onClick={() => void submit()} disabled={busy || problems.length > 0}>
                {busy ? <Loader2 className="animate-spin" /> : <KeyRound />}
                {has ? 'Reset password' : 'Set password'}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
      <Dialog open={issued !== null} onOpenChange={(o) => !o && setIssued(null)}>
        {issued ? <AgentLoginDialog name={agent.name} login={issued} onDone={() => setIssued(null)} /> : null}
      </Dialog>
    </>
  )
}
