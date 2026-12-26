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
  async listInwards() {
    const { data } = await apiClient.get("/inventory/inwards/");
    return data;
  },
  async saveInward({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/inventory/inwards/${id}/`, payload)
      : await apiClient.post("/inventory/inwards/", payload);
    return data;
  },
  async confirmInward(id) {
    await apiClient.post(`/inventory/inwards/${id}/confirm/`);
  },
  async deleteInward(id) {
    await apiClient.delete(`/inventory/inwards/${id}/`);
  },
  async listOutwards() {
    const { data } = await apiClient.get("/inventory/outwards/");
    return data;
  },
  async saveOutward({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/inventory/outwards/${id}/`, payload)
      : await apiClient.post("/inventory/outwards/", payload);
    return data;
  },
  async confirmOutward(id) {
    await apiClient.post(`/inventory/outwards/${id}/confirm/`);
  },
  async deleteOutward(id) {
    await apiClient.delete(`/inventory/outwards/${id}/`);
  },
  async listReservations(status = "") {
    const params = status ? { status } : undefined;
    const { data } = await apiClient.get("/inventory/reservations/", { params });
    return data;
  },
  async listProducts() {
    const { data } = await apiClient.get("/catalog/products/");
    return data.products || data;
  },
  async listMovements() {
    const { data } = await apiClient.get("/inventory/movements/");
    return data;
  },
};

export default inventoryApi;