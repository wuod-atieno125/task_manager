
import { apiRequest } from './api.js'

async function getTasks(filters = {}) {
  const query = new URLSearchParams()

  if (filters.search) {
    query.set('search', filters.search)
  }

  if (filters.status) {
    query.set('status', filters.status)
  }

  if (filters.priority) {
    query.set('priority', filters.priority)
  }
  if (filters.sort) query.set('sort', filters.sort)
  if (filters.dir) query.set('dir', filters.dir)
  if (filters.limit) query.set('limit', String(filters.limit))
  if (filters.cursor) query.set('cursor', filters.cursor)

  const queryString = query.toString()
  const endpoint = queryString
    ? `/tasks?${queryString}`
    : '/tasks'

  const response = await apiRequest(endpoint)

  return response.data
}
async function createTask(taskData) {
  const response = await apiRequest('/tasks', {
    method: 'POST',
    body: JSON.stringify(taskData),
  })

  return response.data
}
async function completeTask(taskId) {
  const response = await apiRequest(`/tasks/${taskId}/complete`, {
    method: 'PATCH',
  })

  return response.data
}
async function deleteTask(taskId) {
  await apiRequest(`/tasks/${taskId}`, {
    method: 'DELETE',
  })
}
async function updateTask(taskId, taskData) {
  const response = await apiRequest(`/tasks/${taskId}`, {
    method: 'PUT',
    body: JSON.stringify(taskData),
  })

  return response.data
}
async function reopenTask(taskId) {
  const response = await apiRequest(`/tasks/${taskId}/reopen`, { method: 'POST' })
  return response.data
}
async function restoreTask(taskId) {
  const response = await apiRequest(`/tasks/${taskId}/restore`, { method: 'POST' })
  return response.data
}

async function getTaskTrash() {
  const response = await apiRequest('/v1/tasks/trash')
  return response.data
}

async function permanentlyDeleteTask(taskId) {
  const response = await apiRequest(`/tasks/${taskId}/permanent`, { method: 'DELETE' })
  return response.data
}

async function emptyTaskTrash() {
  const response = await apiRequest('/tasks/trash', { method: 'DELETE' })
  return response.data
}

async function setTaskTags(taskId, tags) {
  const response = await apiRequest(`/v1/tasks/${taskId}/tags`, {
    method: 'PUT',
    body: JSON.stringify({ tags }),
  })
  return response.data
}
async function parseTaskCapture(text) {
  const response = await apiRequest('/v1/tasks/parse', {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
  return response.data
}

async function getTodayPlan(availableMinutes = 240) {
  const response = await apiRequest(`/v1/today?availableMinutes=${availableMinutes}`)
  return response.data
}

async function deferTodayTasks(taskIds) {
  const response = await apiRequest('/v1/today/defer', {
    method: 'POST',
    body: JSON.stringify({ taskIds }),
  })
  return response.data
}

async function getOverdueTasks() {
  const response = await apiRequest('/v1/tasks/overdue')
  return response.data
}

async function moveOverdueToTomorrow(taskIds) {
  const response = await apiRequest('/v1/tasks/overdue/move-to-tomorrow', {
    method: 'POST',
    body: JSON.stringify({ taskIds }),
  })
  return response.data
}

async function snoozeReminder(reminderId, minutes) {
  const response = await apiRequest(`/v1/reminders/${reminderId}/snooze`, {
    method: 'POST',
    body: JSON.stringify({ minutes }),
  })
  return response.data
}

async function markTaskPaid(taskId, paidAt) {
  const response = await apiRequest(`/v1/tasks/${taskId}/paid`, {
    method: 'PATCH',
    body: JSON.stringify(paidAt ? { paidAt } : {}),
  })
  return response.data
}

async function getCashDue(range = 'month') {
  const response = await apiRequest(`/v1/summary/cash-due?range=${range}`)
  return response.data
}

async function createRecurringTask(payload) {
  const response = await apiRequest('/v1/recurring', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return response.data
}

async function applyTaskTemplate(templateId, anchorDate) {
  const response = await apiRequest(`/v1/templates/${templateId}/apply`, {
    method: 'POST',
    body: JSON.stringify({ anchorDate }),
  })
  return response.data
}

async function rescheduleTask(taskId, dueDate) {
  const response = await apiRequest(`/v1/tasks/${taskId}/reschedule`, {
    method: 'POST',
    body: JSON.stringify({ dueDate }),
  })
  return response.data
}

async function dropTask(taskId) {
  const response = await apiRequest(`/v1/tasks/${taskId}/drop`, { method: 'POST' })
  return response.data
}

export {
  getTasks, createTask, completeTask, deleteTask, updateTask, reopenTask, restoreTask,
  getTaskTrash,
  permanentlyDeleteTask,
  emptyTaskTrash,
  parseTaskCapture, getTodayPlan, deferTodayTasks, getOverdueTasks, moveOverdueToTomorrow,
  snoozeReminder, markTaskPaid, getCashDue, createRecurringTask, applyTaskTemplate,
  rescheduleTask, dropTask, setTaskTags,
}
