import { useState } from 'react'
import { displayDate, displayDateTime } from '../../../utils/displayDate'
import useDashboardData from './useDashboardData'
import { GrowthChart, PaymentsChart, QrChart, WeeklyChart } from './DashboardCharts'
import { Icon } from '../../DashboardShell'
import motivationGarden from '../../../assets/motivation-garden.gif'
import motivationStill from '../../../assets/motivation-garden-still.png'
import timelineMailbox from '../../../assets/timeline-mailbox.svg'
import './dashboard.css'

function CardData({ state, children }) {
  if (state?.data) return children(state.data)
  return state?.error ? (
    <p className="pulse-empty">Data unavailable.</p>
  ) : (
    <div className="pulse-card-placeholder" aria-busy="true" aria-label="Fetching dashboard data" />
  )
}

function Timeline({ events, partial, userId }) {
  const key = 'fitpulse-timeline-read:' + userId
  const today = displayDate(new Date())
  const [saved, setSaved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key))
    } catch {
      return null
    }
  })
  const read = saved?.day === today && Array.isArray(saved.ids) ? saved.ids : []
  function markRead(id) {
    const next = { day: today, ids: [...new Set([...read, id])].slice(-200) }
    setSaved(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* Keep read state for this visit. */
    }
  }
  if (!events.length)
    return (
      <p className="pulse-empty">
        {partial ? 'No events from the available sources.' : 'No activity recorded today.'}
      </p>
    )
  return (
    <ol className="pulse-events">
      {events.map((event) => (
        <li key={event.id}>
          <button
            type="button"
            className={'pulse-event ' + event.kind}
            aria-pressed={read.includes(event.id)}
            onClick={() => markRead(event.id)}
          >
            <i aria-hidden="true" />
            <span>
              {event.text}
              <time dateTime={event.at}>{displayDateTime(event.at)}</time>
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

function Motivation({ state }) {
  const [paused, setPaused] = useState(false)
  return (
    <section className="pulse-card pulse-motivation" data-paused={paused}>
      <picture className="pulse-motivation-background" aria-hidden="true">
        <source media="(prefers-reduced-motion: reduce)" srcSet={motivationStill} />
        <img src={paused ? motivationStill : motivationGarden} alt="" />
      </picture>
      <div className="pulse-motivation-heading">
        <h2>Motivation of the Day</h2>
        <button
          className="pulse-motion-toggle"
          type="button"
          aria-label={paused ? 'Play motivation animation' : 'Pause motivation animation'}
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          <Icon name={paused ? 'play' : 'pause'} size={16} />
        </button>
      </div>
      <CardData state={state}>
        {(quote) => (
          <div className="pulse-quote">
            <blockquote>
              <div className="pulse-quote-marquee" key={quote.text}>
                <div className="pulse-quote-track">
                  <span>“{quote.text}”</span>
                  <span aria-hidden="true">“{quote.text}”</span>
                </div>
              </div>
              <footer>
                <a href={quote.source} target="_blank" rel="noreferrer">
                  {quote.author}
                </a>
              </footer>
            </blockquote>
          </div>
        )}
      </CardData>
    </section>
  )
}

export default function AdminDashboard({
  token,
  userId,
  revision,
  eventId,
  onCreateMember,
  onReports
}) {
  const { cards, retry } = useDashboardData(token, revision, eventId)
  const errors = [
    ...new Set(
      Object.values(cards)
        .map((card) => card.error)
        .filter(Boolean)
    )
  ]
  const warnings = cards.timeline?.data?.warnings || []
  // One recovery action refreshes the cards in parallel while successful cards stay on screen.
  return (
    <div className="pulse-dashboard">
      {(errors.length > 0 || warnings.length > 0) && (
        <div className="dashboard-feedback is-error" role="alert">
          <span>
            {errors.join(' ') || 'Timeline sources unavailable: ' + warnings.join(', ') + '.'}
          </span>
          <button type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      <div className="pulse-layout">
        <section className="pulse-card pulse-timeline">
          <h2>Today’s Timeline</h2>
          <div className="pulse-timeline-scroll">
            <CardData state={cards.timeline}>
              {(data) => (
                <Timeline events={data.events} partial={warnings.length > 0} userId={userId} />
              )}
            </CardData>
          </div>
          <img className="pulse-mailbox" src={timelineMailbox} alt="" width="240" height="200" />
          <div className="pulse-actions">
            {onCreateMember && (
              <button className="btn" type="button" onClick={onCreateMember}>
                <Icon name="user-plus" size={18} />
                Add Member
              </button>
            )}
            <button className="btn" type="button" onClick={onReports}>
              <Icon name="chart" size={18} />
              Explore Reports
            </button>
          </div>
        </section>
        <div className="pulse-top">
          <Motivation state={cards.motivation} />
          <section className="pulse-card pulse-qr">
            <h2>QR Attendance</h2>
            <small>This month</small>
            <CardData state={cards.qr}>{(data) => <QrChart data={data} />}</CardData>
          </section>
        </div>
        <section className="pulse-card pulse-growth-card">
          <h2>Membership Growth</h2>
          <small>Last six months</small>
          <CardData state={cards.growth}>{(data) => <GrowthChart data={data} />}</CardData>
        </section>
        <div className="pulse-card pulse-bottom">
          <section>
            <h2>Weekly Attendance</h2>
            <small>This week</small>
            <CardData state={cards.weekly}>{(data) => <WeeklyChart data={data} />}</CardData>
          </section>
          <section>
            <h2>Payments</h2>
            <small>This month</small>
            <CardData state={cards.payments}>{(data) => <PaymentsChart data={data} />}</CardData>
          </section>
        </div>
      </div>
    </div>
  )
}
