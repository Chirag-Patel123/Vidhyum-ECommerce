import apiClient from "@/shared/api/client";

export const cmsApi = {
  async listBanners(placement = "") {
    const params = placement ? { placement } : undefined;
    const { data } = await apiClient.get("/cms/banners/", { params });
    return Array.isArray(data) ? data : data?.banners || [];
  },
  async saveBanner({ id, ...payload }) {
    const { data } = id
      ? await apiClient.patch(`/cms/banners/${id}/`, payload)
      : await apiClient.post("/cms/banners/", payload);
    return data;
  },
  async deleteBanner(id) {
    await apiClient.delete(`/cms/banners/${id}/`);
  },
  async duplicateBanner(id) {
    const { data } = await apiClient.post(`/cms/banners/${id}/duplicate/`);
    return data;
  },
  async uploadMedia(file) {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post("/cms/upload-media/", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
  async getSiteSettings() {
    const { data } = await apiClient.get("/cms/site-settings/");
    return data;
  },
  async saveSiteSettings(payload) {
    const { data } = await apiClient.patch("/cms/site-settings/", payload);
    return data;
  },
};
