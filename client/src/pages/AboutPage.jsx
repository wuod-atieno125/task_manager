import { Link } from 'react-router-dom'
import {
  FiArrowLeft, FiArrowRight, FiBell, FiCalendar, FiCheckSquare,
  FiClock, FiCompass, FiFlag, FiLayers, FiShield, FiTarget,
} from 'react-icons/fi'

const steps = [
  { number: '01', title: 'Capture the task', description: 'Write down the next action, set its priority, and add a due date when it helps.', icon: FiCheckSquare },
  { number: '02', title: 'Shape your day', description: 'Use your dashboard and calendar to balance what is due now with what comes next.', icon: FiCalendar },
  { number: '03', title: 'Build momentum', description: 'Choose one task, settle into a focus session, and let small wins add up.', icon: FiTarget },
]

const features = [
  { title: 'Tasks & priorities', description: 'Record work, set clear priorities, assign deadlines, and track completion.', icon: FiCheckSquare, to: '/tasks', action: 'Open tasks' },
  { title: 'Calendar planning', description: 'Review scheduled work by month and inspect the agenda for any selected day.', icon: FiCalendar, to: '/calendar', action: 'Open calendar' },
  { title: 'Reminders', description: 'Review overdue items, today’s deadlines, and upcoming commitments in one view.', icon: FiBell, to: '/reminder-list', action: 'View reminders' },
  { title: 'Focus tools', description: 'Structure work and rest intervals with the focus timer and daily intention.', icon: FiClock, to: '/#focus-title', action: 'Start focusing' },
  { title: 'Dashboard & progress', description: 'Monitor task totals, completion trends, and upcoming priorities.', icon: FiLayers, to: '/dashboard', action: 'Open dashboard' },
  { title: 'Account & security', description: 'Maintain your profile details and manage password and account access.', icon: FiShield, to: '/settings', action: 'Manage settings' },
]

function AboutPage() {
  return (
    <main className="about-page">
      <div className="about-shell">
        <Link className="about-back-link" to="/"><FiArrowLeft aria-hidden="true" /> Back to workspace</Link>

        <header className="about-hero">
          <div className="about-hero-copy">
            <span className="about-kicker"><FiCompass aria-hidden="true" /> YOUR WORKSPACE GUIDE</span>
            <h1>Make room for what matters.</h1>
            <p>Bring your priorities into focus, make a plan that fits the day, and turn steady effort into visible progress.</p>
            <Link className="about-hero-cta" to="/tasks">Add your first task <FiArrowRight aria-hidden="true" /></Link>
          </div>
          <div className="about-hero-art" aria-hidden="true"><span><FiFlag /></span><i /><b /><em /></div>
        </header>

        <section className="about-section" aria-labelledby="about-start-heading">
          <div className="about-section-heading"><div><p className="about-eyebrow">A PRACTICAL WORKFLOW</p><h2 id="about-start-heading">Build a plan in three steps</h2></div><p>Keep priorities visible and revise the plan as deadlines or responsibilities change.</p></div>
          <div className="about-steps">
            {steps.map(({ number, title, description, icon: Icon }) => (
              <article className="about-step-card" key={number}>
                <div className="about-step-top"><span>{number}</span><Icon aria-hidden="true" /></div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="about-section" aria-labelledby="about-features-heading">
          <div className="about-section-heading"><div><p className="about-eyebrow">WORKSPACE CAPABILITIES</p><h2 id="about-features-heading">Tools for planning and execution</h2></div><p>Choose a workspace tool to manage tasks, review progress, or update your account.</p></div>
          <div className="about-feature-grid">
            {features.map(({ title, description, icon: Icon, to, action }) => (
              <article className="about-feature-card" key={title}>
                <span className="about-feature-icon"><Icon aria-hidden="true" /></span>
                <div><h3>{title}</h3><p>{description}</p><Link to={to}>{action}<FiArrowRight aria-hidden="true" /></Link></div>
              </article>
            ))}
          </div>
        </section>

        <aside className="about-tip" aria-label="Planning tip"><span><FiFlag aria-hidden="true" /></span><div><strong>Prioritize with intention</strong><p>Identify the task with the greatest near-term impact, then reserve focused time to complete its next actionable step.</p></div></aside>
      </div>
    </main>
  )
}

export default AboutPage
