import apiClient from "@/shared/api/client";

const get = async (url) => (await apiClient.get(url)).data;
const post = async (url, body) => (await apiClient.post(url, body)).data;

export const stockRequestsApi = {
  transfers: () => get("/inventory/transfers/"),
  createTransfer: (body) => post("/inventory/transfers/", body),
  transferAction: (id, action, body) => post(`/inventory/transfers/${id}/${action}/`, body),
  adjustments: () => get("/inventory/adjustments/"),
  createAdjustment: (body) => post("/inventory/adjustments/", body),
  adjustmentAction: (id, action) => post(`/inventory/adjustments/${id}/${action}/`, {}),
};