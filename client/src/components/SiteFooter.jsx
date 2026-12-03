import { Link } from 'react-router-dom'
import appLogo from '../Images/logo.jpeg'

function SiteFooter() {
  return (
    <footer className="app-footer">
      <div className="footer-inner">
        <div className="footer-main">
          <div className="footer-brand-block">
            <Link className="footer-brand" to="/" aria-label="Daily Task Manager home">
              <img className="app-brand-logo" src={appLogo} alt="" />
              <span>Daily Task Manager</span>
            </Link>
            <p>Plan with clarity, manage priorities, and maintain consistent progress throughout your day.</p>
          </div>
          <div className="footer-connect">
            <h2>Support</h2>
            <nav className="footer-connect-groups" aria-label="Support">
              <Link className="footer-contact-link" to="/about">About Daily Task Manager</Link>
            </nav>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Daily Task Manager. Keep making progress.</span>
          <nav aria-label="Footer navigation">
            <Link to="/">Home</Link>
            <Link to="/login">Login</Link>
            <Link to="/register">Register</Link>
          </nav>
        </div>
      </div>
    </footer>
  )
}

export default SiteFooter
