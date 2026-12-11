import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import TodayDashboard from './TodayDashboard.jsx'
import { FiArrowRight, FiCheckCircle, FiCheckSquare, FiTrendingUp } from 'react-icons/fi'
import appLogo from '../Images/logo.jpeg'

function HomePage() {
  const { user, loading } = useAuth()

  if (loading) return <main className="home-loading" role="status">Loading your workspace…</main>
  if (user) return <TodayDashboard user={user} />

  return (
    <div className="app landing-page">
      <header className="app-header landing-header">
        <Link className="brand" to="/" aria-label="Jipange360 home">
          <img className="app-brand-logo" src={appLogo} alt="" />
          <span>Jipange360</span>
        </Link>

        <nav className="landing-nav" aria-label="Main navigation">
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <Link className="landing-signin" to="/login">Sign in</Link>
          <Link className="landing-nav-cta" to="/register">Get started</Link>
        </nav>
      </header>

      <main className="main-content home-content">
        <section className="welcome-section">
          <div className="welcome-copy">
            <p className="eyebrow">FOR STUDENTS AND YOUNG PROFESSIONALS</p>
            <h1>Plan your day.<br /><span>Manage everything.</span><br />Move forward.</h1>
              <p className="welcome-description">
              Jipange360 helps you avoid missing what matters: reminders by email and in-app, a Today plan that fits your hours, and a calm way back when deadlines slip.
            </p>
            <div className="welcome-actions">
              <Link className="primary-button" to="/register">Start planning <FiArrowRight aria-hidden="true" /></Link>
              <a className="landing-text-link" href="#how-it-works">See how it works</a>
            </div>
            <div className="landing-benefits"><span><FiCheckCircle aria-hidden="true" /> A focused plan for today</span><span><FiCheckCircle aria-hidden="true" /> Progress you can see</span></div>
          </div>

          <div className="landing-visual">
            <div className="landing-visual-orb landing-visual-orb-one" />
            <div className="landing-visual-orb landing-visual-orb-two" />
            <div className="hero-preview" role="group" aria-label="Example task dashboard">
              <div className="preview-topline"><span>TODAY · 4H AVAILABLE</span><span className="preview-live-dot">YOUR PLAN</span></div>
              <div className="preview-heading">
                <span className="preview-icon"><FiCheckSquare aria-hidden="true" /></span>
                <div>
                  <strong>Start with these tasks</strong>
                  <span>In priority order</span>
                </div>
                <span className="preview-count">4h</span>
              </div>
              <div className="preview-task"><span className="preview-check" /><span><strong>Submit CAT 2 assignment</strong><small>Due 5:00 PM · High</small></span><small className="preview-due">WHY FIRST?</small></div>
              <div className="preview-task"><span className="preview-check" /><span><strong>Pay KPLC bill</strong><small>KSh 2,400 · Reminder at 4:00 PM</small></span><small className="preview-due">IN-APP</small></div>
              <div className="preview-task"><span className="preview-check" /><span><strong>Revise Chapter 4</strong><small>Tomorrow · 120 min</small></span></div>
              <div className="preview-bottom"><span><i /> A plan that fits your day</span><span>Keep moving <FiArrowRight aria-hidden="true" /></span></div>
            </div>
            <div className="landing-float-card"><span className="landing-float-icon"><FiTrendingUp aria-hidden="true" /></span><span><strong>Making progress</strong><small>Every task counts</small></span><FiCheckCircle aria-hidden="true" /></div>
          </div>
        </section>

        <section className="features-section" id="features">
          <div className="features-intro">
            <h2>Everything in one connected place</h2>
          </div>

          <div className="features-grid landing-features-grid">
            <article className="feature-card">
              <h3>Reminders that find you</h3>
              <p>Email and in-app reminders arrive when the browser is closed, with quiet hours and snooze.</p>
            </article>

            <article className="feature-card">
              <h3>A plan that fits your day</h3>
              <p>Tell us how much time you have. We suggest the tasks that matter most and explain each choice.</p>
            </article>

            <article className="feature-card">
              <h3>Recover without guilt</h3>
              <p>Missed something? Choose Do today, Reschedule, or Drop. Nothing is lost without your decision.</p>
            </article>
          </div>
        </section>

        <section className="landing-how-section" id="how-it-works" aria-labelledby="landing-how-heading">
          <div className="features-intro">
            <h2 id="landing-how-heading">How it works</h2>
          </div>
          <ol className="landing-how-steps">
            <li><span>1</span><strong>Capture</strong><p>Type a phrase like pay KPLC Friday 5pm high.</p></li>
            <li><span>2</span><strong>Plan</strong><p>Get a realistic list for the time you have.</p></li>
            <li><span>3</span><strong>Get reminded</strong><p>Choose email, in-app, or both.</p></li>
            <li><span>4</span><strong>Review</strong><p>A weekly summary shows what moved forward.</p></li>
          </ol>
        </section>

        <section className="landing-reminder-band">
          <div>
            <h2>Reminders that respect your choices</h2>
            <p>Choose email or in-app reminders, set quiet hours, and snooze when you need more time.</p>
          </div>
          <div className="landing-message-preview"><small>Jipange360</small><span>Your reminder preferences stay in your control.</span></div>
        </section>
      </main>

    </div>
  )
}

export default HomePage
