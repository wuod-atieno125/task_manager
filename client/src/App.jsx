
import { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import HomePage from './pages/HomePage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx'
import ResetPasswordPage from './pages/ResetPasswordPage.jsx'
import TasksPage from './pages/TasksPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import CalendarPage from './pages/CalendarPage.jsx'
import RemindersPage from './pages/RemindersPage.jsx'
import OverdueRecoveryPage from './pages/OverdueRecoveryPage.jsx'
import TaskHistoryPage from './pages/TaskHistoryPage.jsx'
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
      '/forgot-password': 'Forgot password',
      '/reset-password': 'Reset password',
      '/tasks': 'Tasks',
      '/calendar': 'Calendar',
      '/settings': 'Settings',
      '/habits': 'Habit tracker',
      '/about': 'About',
      '/dashboard': 'Dashboard',
      '/today': 'Today',
      '/overdue': 'Overdue recovery',
      '/history': 'Task history',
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
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/habits" element={<HabitsPage />} />

            <Route element={<ProtectedRoute />}>
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/reminders" element={<Navigate to="/settings#reminder-settings" replace />} />
              <Route path="/reminder-list" element={<RemindersPage />} />
              <Route path="/overdue" element={<OverdueRecoveryPage />} />
              <Route path="/history" element={<TaskHistoryPage />} />
              <Route path="/today" element={<TodayPage />} />
              <Route path="/account" element={<Navigate to="/settings#profile-settings" replace />} />
              <Route path="/settings" element={<SettingsPage />} />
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
