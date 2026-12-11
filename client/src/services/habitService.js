import { apiRequest } from './api.js'

export async function getHabits() {
  const response = await apiRequest('/v1/habits')
  return response.data
}

export async function createHabit(name) {
  const response = await apiRequest('/v1/habits', {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
  return response.data
}

export async function archiveHabit(habitId) {
  await apiRequest(`/v1/habits/${habitId}`, { method: 'DELETE' })
}

export async function logHabit(habitId, date) {
  await apiRequest(`/v1/habits/${habitId}/logs/${date}`, { method: 'PUT' })
}

export async function unlogHabit(habitId, date) {
  await apiRequest(`/v1/habits/${habitId}/logs/${date}`, { method: 'DELETE' })
}

export async function importHabits(habits) {
  const response = await apiRequest('/v1/habits/import', {
    method: 'POST',
    body: JSON.stringify({ habits }),
  })
  return response.data
}

export async function createHabitTask(habitId) {
  const response = await apiRequest(`/v1/habits/${habitId}/daily-task`, { method: 'POST' })
  return response.data
}
