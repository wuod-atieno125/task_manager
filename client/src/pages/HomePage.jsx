import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import TodayDashboard from './TodayDashboard.jsx'
import { FiArrowRight, FiBell, FiCheckCircle, FiCheckSquare, FiDollarSign, FiList, FiRepeat, FiSun, FiTrendingUp, FiZap } from 'react-icons/fi'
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
              Keep your tasks, deadlines, and daily plan in one place. Get email and in-app reminders, then make steady progress at a pace that works for you.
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
              <div className="preview-topline"><span>MY WORKSPACE</span><span className="preview-live-dot">YOUR DAY, IN FOCUS</span></div>
              <div className="preview-heading">
                <span className="preview-icon"><FiCheckSquare aria-hidden="true" /></span>
                <div>
                  <strong>Today’s priorities</strong>
                  <span>Plan clearly. Move steadily.</span>
                </div>
                <span className="preview-count">2 / 5</span>
              </div>
              <div className="preview-progress-label"><span>Daily progress</span><strong>40%</strong></div>
              <div className="preview-progress"><span /></div>
              <div className="preview-task is-complete"><span className="preview-check">✓</span><span>Choose today’s priority</span><small>DONE</small></div>
              <div className="preview-task is-complete"><span className="preview-check">✓</span><span>Set a realistic schedule</span><small>DONE</small></div>
              <div className="preview-task"><span className="preview-check" /><span>Make progress on the big task</span><small className="preview-due">UP NEXT</small></div>
              <div className="preview-bottom"><span><i /> 2 priorities complete</span><span>One step at a time <FiArrowRight aria-hidden="true" /></span></div>
            </div>
            <div className="landing-float-card"><span className="landing-float-icon"><FiTrendingUp aria-hidden="true" /></span><span><strong>Making progress</strong><small>Every task counts</small></span><FiCheckCircle aria-hidden="true" /></div>
          </div>
        </section>

        <section className="features-section" id="features">
          <div className="features-intro">
            <p className="eyebrow">YOUR DAY, MADE CLEARER</p>
            <h2>From scattered to steady</h2>
            <p>Keep the details organized and your attention on the work that matters—one manageable step at a time.</p>
          </div>

          <div className="features-grid landing-features-grid">
            <article className="feature-card">
              <span className="feature-icon"><FiSun aria-hidden="true" /></span>
              <h3>Plan a realistic day</h3>
              <p>Shape a Today plan around available time, due dates, and the work that matters most.</p>
            </article>

            <article className="feature-card">
              <span className="feature-icon"><FiBell aria-hidden="true" /></span>
              <h3>Stay ahead of deadlines</h3>
              <p>Get reminders, review overdue work, and calmly reschedule what needs more time.</p>
            </article>

            <article className="feature-card">
              <span className="feature-icon"><FiZap aria-hidden="true" /></span>
              <h3>Capture tasks naturally</h3>
              <p>Write a quick note in everyday language and preview its due date and priority.</p>
            </article>

            <article className="feature-card">
              <span className="feature-icon"><FiRepeat aria-hidden="true" /></span>
              <h3>Make routines repeat</h3>
              <p>Set up daily, weekly, or monthly tasks so regular responsibilities stay on track.</p>
            </article>

            <article className="feature-card">
              <span className="feature-icon"><FiList aria-hidden="true" /></span>
              <h3>Start with a template</h3>
              <p>Use ready-made task sets for study, job applications, events, and recurring routines.</p>
            </article>

            <article className="feature-card">
              <span className="feature-icon"><FiDollarSign aria-hidden="true" /></span>
              <h3>Keep obligations visible</h3>
              <p>Attach amounts to tasks, review upcoming cash obligations, and mark payments complete.</p>
            </article>

          </div>
        </section>

        <section className="landing-how-section" id="how-it-works" aria-labelledby="landing-how-heading">
          <div className="features-intro">
            <p className="eyebrow">A PRACTICAL WORKFLOW</p>
            <h2 id="landing-how-heading">Everything in one connected place</h2>
          </div>
          <ol className="landing-how-steps">
            <li><span>1</span><strong>Capture</strong><p>Write a task in a few words, then confirm the details.</p></li>
            <li><span>2</span><strong>Plan</strong><p>Choose priorities that fit the time you have today.</p></li>
            <li><span>3</span><strong>Get reminded</strong><p>Choose email or in-app reminders, with quiet hours.</p></li>
            <li><span>4</span><strong>Keep momentum</strong><p>Track routines, focus sessions, and completed work.</p></li>
          </ol>
        </section>

        <section className="landing-bottom-cta">
          <div><p className="eyebrow">START SMALL. BUILD MOMENTUM.</p><h2>Give your next great idea a clear first step.</h2></div>
          <Link className="primary-button" to="/register">Get started <FiArrowRight aria-hidden="true" /></Link>
        </section>
      </main>

    </div>
  )
}

export default HomePage
