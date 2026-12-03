import { Link } from 'react-router-dom'

function NotFoundPage() {
  return (
    <main className="main-content" role="main">
      <section className="welcome-section">
        <p className="eyebrow">404</p>
        <h1>Page not found</h1>
        <p className="welcome-description">The page you requested does not exist.</p>
        <Link className="primary-button" to="/">Go to home</Link>
      </section>
    </main>
  )
}

export default NotFoundPage
