import React from 'react'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    console.error('Application render error', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="main-content" role="alert">
          <section className="welcome-section">
            <h1>Something went wrong</h1>
            <p className="welcome-description">Refresh the page to try again.</p>
            <button className="primary-button" type="button" onClick={() => window.location.reload()}>
              Refresh page
            </button>
          </section>
        </main>
      )
    }
    return this.props.children
  }
}

export default ErrorBoundary
