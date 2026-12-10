
import { useEffect } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import HomePage from './pages/HomePage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import TasksPage from './pages/TasksPage.jsx'
import AccountPage from './pages/AccountPage.jsx'
import CalendarPage from './pages/CalendarPage.jsx'
import RemindersPage from './pages/RemindersPage.jsx'
import ReminderSettingsPage from './pages/ReminderSettingsPage.jsx'
import OverdueRecoveryPage from './pages/OverdueRecoveryPage.jsx'
import TodayPage from './pages/TodayPage.jsx'
import HabitsPage from './pages/HabitsPage.jsx'
import AboutPage from './pages/AboutPage.jsx'
import SiteFooter from './components/SiteFooter.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import SessionTimeout from './components/SessionTimeout.jsx'
import watermark from './Images/Logo.jpeg'
import './App.css'

function App() {
  const location = useLocation()

  useEffect(() => {
    const titles = {
      '/': 'Jipange360',
      '/register': 'Create account',
      '/login': 'Sign in',
      '/tasks': 'Tasks',
      '/calendar': 'Calendar',
      '/reminders': 'Reminders',
      '/habits': 'Habit tracker',
      '/about': 'About',
      '/account': 'Account',
      '/dashboard': 'Dashboard',
      '/today': 'Today',
      '/overdue': 'Overdue recovery',
      '/reminder-list': 'Task reminders',
    }
    document.title = `${titles[location.pathname] || 'Page not found'} | Jipange360`
  }, [location.pathname])

  return (
    <AuthProvider>
      <ErrorBoundary>
      <div className={`site-layout${location.pathname === '/register' ? ' site-layout-register' : ''}`}>
        <img
          className="app-watermark"
          src={watermark}
          alt=""
          aria-hidden="true"
        />
        <SessionTimeout />
        <div className="site-content">
          <Routes>
            <Route
              path="/"
              element={<HomePage />}
            />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/habits" element={<HabitsPage />} />

            <Route element={<ProtectedRoute />}>
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/reminders" element={<ReminderSettingsPage />} />
              <Route path="/reminder-list" element={<RemindersPage />} />
              <Route path="/overdue" element={<OverdueRecoveryPage />} />
              <Route path="/today" element={<TodayPage />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="/dashboard" element={<HomePage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </div>
        <SiteFooter />
      </div>
      </ErrorBoundary>
    </AuthProvider>
  )
}

export default App
