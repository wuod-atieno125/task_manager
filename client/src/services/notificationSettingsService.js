import { apiRequest } from './api.js'

export async function getNotificationSettings() {
  const response = await apiRequest('/v1/settings/notifications')
  return response.data
}

export async function updateNotificationSettings(settings) {
  const response = await apiRequest('/v1/settings/notifications', {
    method: 'PUT',
    body: JSON.stringify(settings),
  })
  return response.data
}
