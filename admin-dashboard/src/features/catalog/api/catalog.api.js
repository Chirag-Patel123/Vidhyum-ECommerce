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
  async createCategory(name) {
    const { data } = await apiClient.post("/catalog/categories/", { name });
    return data;
  },
  async getBrands() {
    const { data } = await apiClient.get("/catalog/brands/");
    return data;
  },
  async createBrand(name) {
    const { data } = await apiClient.post("/catalog/brands/", { name });
    return data;
  },
  async getAttributes() {
    const { data } = await apiClient.get("/catalog/attributes/");
    return data;
  },
  async createAttribute(name) {
    const { data } = await apiClient.post("/catalog/attributes/", { name });
    return data;
  },
  async createAttributeValue(attribute, value) {
    const { data } = await apiClient.post("/catalog/attribute-values/", { attribute, value });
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
  async syncFrappe() {
    const { data } = await apiClient.post("/catalog/products/sync-frappe/");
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