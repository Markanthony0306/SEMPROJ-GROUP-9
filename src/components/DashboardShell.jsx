import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTheme } from './brand/useTheme'
import DoodleBackground from './DoodleBackground'
import ProfileAvatar from './ProfileAvatar'
import Dialog from './Dialog'
import dayBanner from '../assets/db-day-v.jpg'
import nightBanner from '../assets/db-night-v.jpg'
import '../styles/dashboard-features.css'
import './DashboardShell.css'
import MobileLayout from './mobile/MobileLayout'
import useIsMobile from './mobile/useIsMobile'
import { useGorilla } from './gorilla/GorillaAssistant'
import { useAuth } from '../auth/AuthContext'
import { IconTooltips } from './HoverTooltip'
import { DashboardDataContext } from './DashboardDataContext'

const bannerStyles = {
  '--dashboard-day-image': `url("${dayBanner}")`,
  '--dashboard-night-image': `url("${nightBanner}")`
}

const ADMIN_NAVIGATION = [
  // Keep the desktop and compact navigation on the same section keys.
  ['Dashboard', 'home'],
  ['Members', 'users'],
  ['Equipment', 'dumbbell'],
  ['Attendance', 'qr'],
  ['Payments', 'wallet'],
  ['Notifications', 'bell'],
  ['Reports', 'file'],
  ['Settings', 'sliders']
]
const MEMBER_NAVIGATION = [
  ['Membership', 'card'],
  ['My QR', 'qr'],
  ['Attendance', 'file'],
  ['Payments', 'wallet'],
  ['Notifications', 'bell'],
  ['Settings', 'sliders']
]
const PATHS = {
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  camera: (
    <>
      <path d="M3 6h4l2-3h6l2 3h4v14H3z" />
      <circle cx="12" cy="13" r="3" />
    </>
  ),
  edit: (
    <>
      <path d="m16 3 5 5-12 12-6 1 1-6L16 3Z" />
      <path d="m14 5 5 5" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
    </>
  ),
  'delete-data': (
    <>
      <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15" />
      <path d="m10 11 4 5m0-5-4 5" strokeWidth="1.7" />
    </>
  ),
  'clear-data': (
    <>
      <path d="M10 20H3V3h18v8M3 6h18M8 10h9M8 13h5M8 16h3" strokeWidth="1.5" />
      <path d="M3 3h18v3H3z" fill="currentColor" stroke="none" />
      <path d="M5.5 10h.1m-.1 3h.1m-.1 3h.1" />
      <path
        d="M23.5 18a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Z M16 15l2 2 2-2 1 1-2 2 2 2-1 1-2-2-2 2-1-1 2-2-2-2Z"
        fill="currentColor"
        fillRule="evenodd"
        stroke="none"
      />
    </>
  ),
  inspection: <path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6" />,
  repair: <path d="M14 7a5 5 0 0 0-6-4l3 3-3 3-3-3a5 5 0 0 0 6 6l8 8a2 2 0 0 0 3-3l-8-8z" />,
  renew: <path d="M20 7v5h-5M4 17v-5h5m11 0a8 8 0 0 0-14-5m-2 5a8 8 0 0 0 14 5" />,
  file: (
    <>
      <path d="M4 3h11l5 5v13H4zM14 3v6h6M8 13h8M8 17h5" />
    </>
  ),
  home: <path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />,
  users: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 8M22 21c0-3-2-5-4-5.5" />
    </>
  ),
  card: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="3" />
      <path d="M2 10h20M6 15h4" />
    </>
  ),
  dumbbell: <path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12" />,
  qr: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM20 14v7h-3" />
    </>
  ),
  wallet: (
    <>
      <rect x="2" y="6" width="20" height="14" rx="3" />
      <path d="M2 10h20" />
      <circle cx="17" cy="15" r="1.4" />
    </>
  ),
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0" />,
  chart: <path d="M3 3v18h18M7 15l4-4 3 3 6-7" />,
  sliders: (
    <>
      <path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  out: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
    </>
  ),
  moon: <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  'user-plus': <><circle cx="9" cy="8" r="4" /><path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v8M15 12h8" /></>,
  pause: <><path d="M8 5v14M16 5v14" strokeWidth="3" /></>,
  play: <path d="m8 4 12 8-12 8Z" />,
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
  search: <path d="m21 21-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" />,
  x: <path d="M6 6l12 12M18 6 6 18" />
}

export function Icon({ name, size = 20, strokeWidth = 2 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}
function Brand() {
  return (
    <>
      <svg
        width="46"
        height="24"
        viewBox="0 0 88 28"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 7v14M4 14h14l5-9 8 18 7-13 4 4h36M84 7v14M84 14h-6" />
      </svg>
      Fit<span>Pulse</span>
    </>
  )
}

export default function DashboardShell({
  role,
  user,
  onSignOut,
  activeSection,
  onSectionChange,
  onMemberAlert,
  notificationCount = 0,
  loading = false,
  dataReady = true,
  children,
  content,
  dialogs,
  mobileViews = {},
  mobileQr,
  onCreateMember,
  className = '',
  profileLoading = false,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [modal, setModal] = useState('')
  const [transitionedSection, setTransitionedSection] = useState(null)
  const activeTransition = useRef(null)
  const { dark, toggle } = useTheme()
  const { signOutPending, signOutError, clearSignOutError } = useAuth()
  const themeLabel = dark ? 'Use light theme' : 'Use dark theme'
  const isMobile = useIsMobile()
  const registerNavigation = useGorilla()?.registerNavigation
  const isAdmin = role === 'admin'
  const navigation = isAdmin ? ADMIN_NAVIGATION : MEMBER_NAVIGATION
  const mainRef = useRef(null)
  const sidebarRef = useRef(null)
  const menuButtonRef = useRef(null)
  useEffect(() => {
    if (!sidebarOpen || isMobile) return
    sidebarRef.current?.querySelector('[aria-current="page"]')?.focus()
    function closeNavigation(event) {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
      setSidebarOpen(false)
      menuButtonRef.current?.focus()
    }
    document.addEventListener('keydown', closeNavigation)
    return () => document.removeEventListener('keydown', closeNavigation)
  }, [sidebarOpen, isMobile])
  useEffect(() => {
    function focusSearch(event) {
      if (event.key !== '/' || event.defaultPrevented || event.ctrlKey || event.metaKey ||
          event.altKey || event.repeat || document.querySelector('dialog[open]') ||
          event.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return
      const candidates = mainRef.current?.querySelectorAll('input[aria-keyshortcuts="/"]:enabled')
      const search = Array.from(candidates || [])
        .find((input) => input.getClientRects().length)
      if (!search) return
      event.preventDefault()
      search.focus()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])
  useEffect(() => () => {
    activeTransition.current?.skipTransition()
    activeTransition.current = null
  }, [])
  useEffect(() => {
    if (transitionedSection !== null && activeSection !== transitionedSection) {
      setTransitionedSection(null)
    }
  }, [activeSection, transitionedSection])
  useEffect(() => registerNavigation?.(({ section, memberId }) => {
    if (!navigation.some(([label]) => label === section)) return
    setSidebarOpen(false)
    onSectionChange(section)
    if (isAdmin && section === 'Members' && typeof memberId === 'string')
      onMemberAlert?.(memberId)
  }), [isAdmin, navigation, onMemberAlert, onSectionChange, registerNavigation])
  useEffect(() => {
    // A tab without a desktop counterpart falls back to its existing desktop screen.
    if (!isMobile && Object.hasOwn({ More: true, Activities: true }, activeSection)) {
      onSectionChange(activeSection === 'Activities' ? 'Attendance' : 'Settings')
    }
  }, [activeSection, isMobile, onSectionChange])
  const select = (section) => {
    function change() {
      setSidebarOpen(false)
      onSectionChange(section)
    }
    if (section === activeSection && !activeTransition.current) {
      change()
      return
    }
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      activeTransition.current?.skipTransition()
      activeTransition.current = null
      setTransitionedSection(null)
      change()
      return
    }
    activeTransition.current?.skipTransition()
    const transition = document.startViewTransition(() => {
      if (activeTransition.current !== transition) return
      flushSync(() => {
        setTransitionedSection(section)
        change()
      })
    })
    activeTransition.current = transition
    const clearTransition = () => {
      if (activeTransition.current === transition) activeTransition.current = null
    }
    transition.finished.then(clearTransition, clearTransition)
  }
  const confirmation = modal && (
    <Dialog
      title={modal === 'logout' ? 'Sign out?' : 'Profile Details'}
      busy={modal === 'logout' && signOutPending}
      onClose={() => setModal('')}
    >
      {modal === 'logout' ? (
        <>
          <p className="modal-copy">You’ll need to sign in again to use FitPulse.</p>
          {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
          <div className="ma">
            <button className="btn ghost cancel-button" type="button" disabled={signOutPending} onClick={() => setModal('')}>
              Cancel
            </button>
            <button className="btn" type="button" disabled={signOutPending} onClick={onSignOut}>
              <Icon name="out" size={16} />
              {signOutPending ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="center">
            <ProfileAvatar user={user} large />
            <b className="profile-name">{user?.name || 'FitPulse User'}</b>
            <span className={`pill ${isAdmin ? 'p-warn' : 'p-ok'}`}>
              {isAdmin ? 'Administrator' : 'Member'}
            </span>
          </div>
          <div className="info">
            <span>Email</span>
            {user?.email || 'Not available'}
            {!isAdmin && (
              <>
                <span>Member ID</span>
                {user?.memberCode || user?.id || 'Not available'}
                <span>Plan</span>
                {user?.plan || 'Not available'}
              </>
            )}
          </div>
          <div className="ma">
            <button className="btn ghost cancel-button" type="button" onClick={() => setModal('')}>
              Cancel
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => {
                setModal('')
                select('Settings')
              }}
            >
              <Icon name="sliders" size={16} />
              Settings
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
  const profile = (
    <button
      className="chip sidebar-profile"
      type="button"
      aria-label="Profile details"
      aria-haspopup="dialog"
      onClick={() => setModal('profile')}
      disabled={profileLoading}
    >
      <ProfileAvatar user={profileLoading ? null : user} />
      <span className="sidebar-profile-copy">
        <b>{profileLoading ? 'Loading profile…' : user?.name || 'FitPulse User'}</b>
        <small>{isAdmin ? 'Administrator' : 'FitPulse member'}</small>
      </span>
    </button>
  )
  const confirmSignOut = () => {
    clearSignOutError?.()
    setModal('logout')
  }
  if (isMobile) {
    return (
      <MobileLayout activeSection={activeSection} onSectionChange={select} mainRef={mainRef}
        onCreateMember={onCreateMember} role={role} className={className}
        profile={profile} Icon={Icon} dark={dark} toggle={toggle} onConfirmSignOut={confirmSignOut}
        loading={loading}
        content={<DashboardDataContext.Provider value={{ ready: dataReady, loading }}>
          {mobileViews[activeSection] ?? content}
        </DashboardDataContext.Provider>}
        dialogs={<>{dialogs}{confirmation}</>} qr={mobileQr}
      >
        <IconTooltips />
        {children}
      </MobileLayout>
    )
  }
  return (
    <div className={`app ${className}`} style={bannerStyles}>
      <IconTooltips />
      <DoodleBackground />
      <aside ref={sidebarRef} className={`clay${sidebarOpen ? ' open' : ''}`} id="fitpulse-sidebar">
        <div className="logo brand">
          <Brand />
        </div>
        <nav id="nav" aria-label="Main navigation">
          {navigation.map(([label, icon]) => (
            <button
              className={`nav${activeSection === label ? ' on' : ''}`}
              type="button"
              aria-current={activeSection === label ? 'page' : undefined}
              key={label}
              onClick={() => select(label)}
            >
              <Icon name={icon} />
              <span>{label}</span>
              {label === 'Notifications' && notificationCount > 0 && (
                <span
                  className="nav-notification-count"
                  aria-label={`${notificationCount} notifications`}
                >
                  {notificationCount > 99 ? '99+' : notificationCount}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-account">
            {profile}
            <button className="ib" type="button" onClick={toggle} aria-label={themeLabel}>
              <Icon name={dark ? 'sun' : 'moon'} />
            </button>
          </div>
          <button className="nav" type="button" onClick={confirmSignOut}>
            <Icon name="out" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
      <div className={`ov${sidebarOpen ? ' show' : ''}`} onClick={() => setSidebarOpen(false)} />
      <main ref={mainRef}>
        <div className="dashboard-page-title">
          <button
            className="ib"
            id="menuBtn"
            ref={menuButtonRef}
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
            aria-controls="fitpulse-sidebar"
            aria-expanded={sidebarOpen}
          >
            <Icon name="menu" />
          </button>
          <h1 className="dashboard-accessible-title">{activeSection}</h1>
        </div>
        <div className="dashboard-stage fitpulse-transition-view">
          <section
            id="view"
            key={activeSection}
            aria-busy={loading}
            className={`grid dashboard-content is-ready${loading || activeSection === transitionedSection ? ' skip-entrance' : ''}`}
          >
            {children}
            <DashboardDataContext.Provider value={{ ready: dataReady, loading }}>
              {content}
            </DashboardDataContext.Provider>
            {dialogs}
          </section>
        </div>
      </main>
      {confirmation}
    </div>
  )
}
