import apiClient from "@/shared/api/client";

export const workspacesApi = {
  async getInventory() {
    const { data } = await apiClient.get("/workspaces/inventory/");
    return data;
  },
  async getSkus() {
    const { data } = await apiClient.get("/workspaces/skus/");
    return data;
  },
  async createSku(payload) {
    const { data } = await apiClient.post("/workspaces/skus/create/", payload);
    return data;
  },
  async updateSku(itemCode, payload) {
    const { data } = await apiClient.patch(`/workspaces/skus/${encodeURIComponent(itemCode)}/`, payload);
    return data;
  },
  async deleteSku(itemCode) {
    await apiClient.delete(`/workspaces/skus/${encodeURIComponent(itemCode)}/`);
  },
  async getMaterials() {
    const { data } = await apiClient.get("/workspaces/materials/");
    return data;
  },
  async createSupplier(payload) {
    const { data } = await apiClient.post("/workspaces/materials/suppliers/create/", payload);
    return data;
  },
  async getOrders() {
    const { data } = await apiClient.get("/workspaces/orders/");
    return data;
  },
  async createOrderRequest(payload) {
    const { data } = await apiClient.post("/workspaces/orders/request/", payload);
    return data;
  },
  async updateOrderRequestStatus(issueName, status) {
    const { data } = await apiClient.patch(
      `/workspaces/orders/request/${encodeURIComponent(issueName)}/status/`,
      { status }
    );
    return data;
  },
};
