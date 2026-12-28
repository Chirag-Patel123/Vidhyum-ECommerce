import apiClient from "@/shared/api/client";

export const ordersApi = {
  async listOrders(params = {}) {
    const { data } = await apiClient.get("/orders/", { params });
    return data;
  },
  async getOrder(id) {
    const { data } = await apiClient.get(`/orders/${id}/`);
    return data;
  },
  async updateStatus(id, status, note = "") {
    const { data } = await apiClient.patch(`/orders/${id}/status/`, { status, note });
    return data;
  },
  async getInvoice(id) {
    const { data } = await apiClient.get(`/orders/${id}/invoice/`);
    return data;
  },
  async getFinanceSummary() {
    const { data } = await apiClient.get("/orders/finance/summary/");
    return data;
  },
  async getSalesAnalytics(days = 8) {
    const { data } = await apiClient.get("/orders/sales/analytics/", { params: { days } });
    return data;
  },
  async getBusinessDashboard(days = "90", granularity = "month") {
    const { data } = await apiClient.get("/orders/business-dashboard/", { params: { days, granularity } });
    return data;
  },
  async verifyPayment(paymentId, decision, note = "") {
    const { data } = await apiClient.post(`/orders/payments/${paymentId}/verify/`, { decision, note });
    return data;
  },
  async getLogisticsStatus() {
    const { data } = await apiClient.get("/orders/logistics/status/");
    return data;
  },
  async saveShipment(orderId, payload) {
    const { data } = await apiClient.post(`/orders/${orderId}/shipment/`, payload);
    return data;
  },
  async assignAwb(orderId, courierId = null) {
    const { data } = await apiClient.post(`/orders/${orderId}/tracking/assign-awb/`, courierId ? { courierId } : {});
    return data;
  },
  async syncTracking(orderId) {
    const { data } = await apiClient.post(`/orders/${orderId}/tracking/sync/`);
    return data;
  },
};
