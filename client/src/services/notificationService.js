import { apiRequest } from './api.js'

export async function getNotifications(unread = false) {
  const response = await apiRequest(`/v1/notifications${unread ? '?unread=true' : ''}`)
  return response.data
}

export async function markNotificationRead(id) {
  await apiRequest(`/v1/notifications/${id}/read`, { method: 'POST' })
}

export async function markAllNotificationsRead() {
  await apiRequest('/v1/notifications/read-all', { method: 'POST' })
}
