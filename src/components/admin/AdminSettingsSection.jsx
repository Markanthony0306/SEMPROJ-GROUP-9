import ProfilePhoto from '../ProfilePhoto'
import ProfileEmailChange from '../ProfileEmailChange'
import PasswordChangeForm from '../PasswordChangeForm'
import { PulsyPreference } from '../pulsy/PulsyAssistant'
import { useContext, useId, useState } from 'react'
import { DashboardSheetContext } from '../Dialog'
import { DashboardDataContext } from '../DashboardDataContext'

export default function AdminSettingsSection({ currentUser, setCurrentUser, profile, pending, loading, settings, data }) {
  // The mobile settings screen can opt in to automatic reminder delivery.
  const mobile = useContext(DashboardSheetContext)
  const { ready } = useContext(DashboardDataContext)
  const [tab, setTab] = useState('profile')
  const tabsId = useId()
  const tabs = [['profile', 'Profile'], ['preferences', 'Gym preferences']]
  const changeTabWithKeyboard = (event, index) => {
    const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setTab(tabs[next][0])
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus()
  }
  return (
    <section className="settings-page" aria-label="Settings">
      <div className="settings-mobile-heading">
        <h2>Settings</h2>
        <p>Manage your profile, security, and gym preferences.</p>
      </div>
      <div className="settings-tabs" role="tablist" aria-label="Settings sections">
        {tabs.map(([value, label], index) => (
          <button key={value} id={`${tabsId}-${value}`} type="button" role="tab"
            aria-selected={tab === value} aria-controls={`${tabsId}-${value}-panel`}
            tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)}
            onKeyDown={event => changeTabWithKeyboard(event, index)}>{label}</button>
        ))}
      </div>
      <div id={`${tabsId}-profile-panel`} role="tabpanel" aria-labelledby={`${tabsId}-profile`}
        hidden={tab !== 'profile'} className="settings-columns">
        <article className="card clay settings-profile-card">
          <div className="settings-card-heading">
            <h2>Profile settings</h2>
            <p>Keep your FitPulse account details up to date.</p>
          </div>
          <ProfilePhoto user={currentUser} onSaved={setCurrentUser} />
          <form onSubmit={profile} className="mf">
            <label className="field">
              Full name
              <input
                className="clay-in"
                name="name"
                defaultValue={currentUser?.name}
                autoComplete="name"
                required
              />
            </label>
            <label className="field">
              Email address
              <input className="clay-in" type="email" value={currentUser?.email || ''} readOnly
                aria-describedby={`${tabsId}-email-note`} />
            </label>
            <p id={`${tabsId}-email-note`} className="form-help">Use Change email below to update your sign-in email securely.</p>
            <div className="settings-form-actions">
              <button className="btn ghost" type="reset" disabled={pending || loading}>Cancel</button>
              <button className="btn" type="submit" disabled={pending || loading}>
                {pending ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
          <div className="settings-email-change">
            <ProfileEmailChange email={currentUser?.email} showCurrentEmail={false} />
          </div>
        </article>
        <article className="card clay">
          <div className="settings-card-heading">
            <h2>Update password</h2>
            <p>Enter your current password to make a change.</p>
          </div>
          <PasswordChangeForm />
        </article>
      </div>
      <div id={`${tabsId}-preferences-panel`} role="tabpanel" aria-labelledby={`${tabsId}-preferences`}
        hidden={tab !== 'preferences'} className="settings-columns">
        <article className="card clay">
          <div className="settings-card-heading">
            <h2>Gym preferences</h2>
            <p>Set the gym name and membership reminder window.</p>
          </div>
          {ready ? <form onSubmit={settings} className="mf">
            <label className="field">
              Gym name
              <input className="clay-in" name="gym" defaultValue={data.settings.gym} />
            </label>
            <label className="field">
              Expiry reminder
              <select className="clay-in" name="remind" defaultValue={data.settings.remind}>
                <option value="3">3 days</option>
                <option value="5">5 days</option>
                <option value="7">7 days</option>
              </select>
            </label>
            {mobile && (
              <label className="set">
                Send automatic email reminders
                <input key={String(data.settings.emailOn)} type="checkbox" name="emailOn"
                  defaultChecked={Boolean(data.settings.emailOn)} />
              </label>
            )}
            <button className="btn" disabled={pending || loading}>
              {pending ? 'Saving...' : 'Save preferences'}
            </button>
          </form> : <p className="form-help" aria-busy={loading}>
            {loading ? '—' : 'Preferences unavailable. Retry above.'}
          </p>}
        </article>
        <PulsyPreference />
      </div>
    </section>
  )
}
