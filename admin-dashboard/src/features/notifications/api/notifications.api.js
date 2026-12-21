import apiClient from "@/shared/api/client";

export async function getNotificationsApi() {
  const response = await apiClient.get("/notifications/");
  return response.data;
}

export async function markNotificationReadApi(id) {
  const response = await apiClient.post(`/notifications/${id}/read/`);
  return response.data;
}

export async function markAllNotificationsReadApi() {
  const response = await apiClient.post("/notifications/mark-all-read/");
  return response.data;
}
