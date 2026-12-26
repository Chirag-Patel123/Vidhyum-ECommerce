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
  async listTransfers() {
    const { data } = await apiClient.get("/inventory/transfers/");
    return data;
  },
  async saveTransfer({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/inventory/transfers/${id}/`, payload)
      : await apiClient.post("/inventory/transfers/", payload);
    return data;
  },
  async deleteTransfer(id) {
    await apiClient.delete(`/inventory/transfers/${id}/`);
  },
  async approveTransfer(id) {
    const { data } = await apiClient.post(`/inventory/transfers/${id}/approve/`);
    return data;
  },
  async dispatchTransfer(id, quantities) {
    const { data } = await apiClient.post(`/inventory/transfers/${id}/dispatch/`, { quantities });
    return data;
  },
  async receiveTransfer(id, receipts) {
    const { data } = await apiClient.post(`/inventory/transfers/${id}/receive/`, { receipts });
    return data;
  },
  async resolveTransfer(id, resolution_note) {
    const { data } = await apiClient.post(`/inventory/transfers/${id}/resolve/`, { resolution_note });
    return data;
  },
  async cancelTransfer(id) {
    const { data } = await apiClient.post(`/inventory/transfers/${id}/cancel/`);
    return data;
  },
  async listAdjustments() {
    const { data } = await apiClient.get("/inventory/adjustments/");
    return data;
  },
  async saveAdjustment({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/inventory/adjustments/${id}/`, payload)
      : await apiClient.post("/inventory/adjustments/", payload);
    return data;
  },
  async deleteAdjustment(id) {
    await apiClient.delete(`/inventory/adjustments/${id}/`);
  },
  async submitAdjustment(id) {
    const { data } = await apiClient.post(`/inventory/adjustments/${id}/submit/`);
    return data;
  },
  async approveAdjustment(id) {
    const { data } = await apiClient.post(`/inventory/adjustments/${id}/approve/`);
    return data;
  },
  async rejectAdjustment(id, rejection_note) {
    const { data } = await apiClient.post(`/inventory/adjustments/${id}/reject/`, { rejection_note });
    return data;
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
  async listMovements(params) {
    const { data } = await apiClient.get("/inventory/movements/", { params });
    return data;
  },
};

export default inventoryApi;