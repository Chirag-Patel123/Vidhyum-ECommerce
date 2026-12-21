import apiClient from "@/shared/api/client";

export const sessionsApi = {
  async getMySessions() {
    const { data } = await apiClient.get("/auth/sessions/");
    return data;
  },
  async getUserSessions(userId) {
    const { data } = await apiClient.get(`/users/${userId}/sessions/`);
    return data;
  },
  async revokeUserSessions(userId) {
    const { data } = await apiClient.post(`/users/${userId}/revoke-sessions/`);
    return data;
  },
};
