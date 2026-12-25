import apiClient from "@/shared/api/client";

export const inventoryApi = {
  async listStockLevels() {
    const { data } = await apiClient.get("/inventory/stock-levels/");
    return data;
  },
  async adjustStock(id, payload) {
    const { data } = await apiClient.post(`/inventory/stock-levels/${id}/adjust/`, payload);
    return data;
  },
  async listWarehouses() {
    const { data } = await apiClient.get("/inventory/warehouses/");
    return data;
  },
  async saveWarehouse({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/inventory/warehouses/${id}/`, payload)
      : await apiClient.post("/inventory/warehouses/", payload);
    return data;
  },
  async listMovements() {
    const { data } = await apiClient.get("/inventory/movements/");
    return data;
  },
};

export default inventoryApi;