import apiClient from "@/shared/api/client";

export async function loginApi(payload) {
  const { data } = await apiClient.post("/auth/login/", payload);
  return data;
}

export async function registerApi(payload) {
  const { data } = await apiClient.post("/auth/register/", payload);
  return data;
}

export async function refreshApi(refresh) {
  const { data } = await apiClient.post("/auth/refresh/", { refresh });
  return data;
}

export async function logoutApi(refresh) {
  const { data } = await apiClient.post("/auth/logout/", { refresh });
  return data;
}

export async function getMeApi() {
  const { data } = await apiClient.get("/auth/me/");
  return data;
}

export async function updateMeApi(payload) {
  const { data } = await apiClient.patch("/auth/me/", payload);
  return data;
}

export async function changePasswordApi(payload) {
  const { data } = await apiClient.post("/auth/change-password/", payload);
  return data;
}

export async function sendOtpApi(payload) {
  const { data } = await apiClient.post("/auth/otp/send/", payload);
  return data;
}

export async function verifyOtpApi(payload) {
  const { data } = await apiClient.post("/auth/otp/verify/", payload);
  return data;
}

export async function registerWithOtpApi(payload) {
  const { data } = await apiClient.post("/auth/register-otp/", payload);
  return data;
}

export async function resetPasswordWithOtpApi(payload) {
  const { data } = await apiClient.post("/auth/forgot-password/reset/", payload);
  return data;
}

export async function assignStaffWithOtpApi(payload) {
  const { data } = await apiClient.post("/users/assign-staff-otp/", payload);
  return data;
}
