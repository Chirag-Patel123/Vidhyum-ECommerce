import apiClient from "@/shared/api/client";

export async function getDashboardStatsApi() {
  const { data } = await apiClient.get("/dashboard/stats/");
  return data;
}
