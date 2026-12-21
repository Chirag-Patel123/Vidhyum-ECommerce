import apiClient from "@/shared/api/client";

export const catalogApi = {
  async getSummary() {
    const { data } = await apiClient.get("/catalog/summary/");
    return data;
  },
  async getCategories() {
    const { data } = await apiClient.get("/catalog/categories/");
    return data;
  },
  async getBrands() {
    const { data } = await apiClient.get("/catalog/brands/");
    return data;
  },
  async listProducts(params = {}) {
    const { data } = await apiClient.get("/catalog/products/", { params });
    return data;
  },
  async createProduct(payload) {
    const { data } = await apiClient.post("/catalog/products/", payload);
    return data;
  },
  async updateProduct(id, payload) {
    const { data } = await apiClient.patch(`/catalog/products/${id}/`, payload);
    return data;
  },
  async deleteProduct(id) {
    await apiClient.delete(`/catalog/products/${id}/`);
  },
  async toggleActive(id) {
    const { data } = await apiClient.post(`/catalog/products/${id}/toggle-active/`);
    return data;
  },
  async syncFrappe() {
    const { data } = await apiClient.post("/catalog/products/sync-frappe/");
    return data;
  },
};
