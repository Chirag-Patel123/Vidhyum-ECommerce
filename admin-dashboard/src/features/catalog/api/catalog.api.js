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
  async saveCategory({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/catalog/categories/${id}/`, payload)
      : await apiClient.post("/catalog/categories/", payload);
    return data;
  },
  async deleteCategory(id) {
    await apiClient.delete(`/catalog/categories/${id}/`);
  },
  async getBrands() {
    const { data } = await apiClient.get("/catalog/brands/");
    return data;
  },
  async saveBrand({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/catalog/brands/${id}/`, payload)
      : await apiClient.post("/catalog/brands/", payload);
    return data;
  },
  async deleteBrand(id) {
    await apiClient.delete(`/catalog/brands/${id}/`);
  },
  async getAttributes() {
    const { data } = await apiClient.get("/catalog/attributes/");
    return data;
  },
  async createVariants(productId, rows) {
    const { data } = await apiClient.post(`/catalog/products/${productId}/variants/`, { rows });
    return data;
  },
  async saveAttribute({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/catalog/attributes/${id}/`, payload)
      : await apiClient.post("/catalog/attributes/", payload);
    return data;
  },
  async getFamilies() {
    const { data } = await apiClient.get("/catalog/families/");
    return data;
  },
  async createFamily(name) {
    const { data } = await apiClient.post("/catalog/families/", { name });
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
  async uploadImage(file) {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post("/catalog/upload-image/", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
};