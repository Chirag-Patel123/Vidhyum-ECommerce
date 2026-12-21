import apiClient from "@/shared/api/client";

export async function getFrappeIssuesApi(status = "Open") {
  const { data } = await apiClient.get("/frappe/issues/", {
    params: { status },
  });
  return data.issues || [];
}

export async function createFrappeIssueApi(payload) {
  const { data } = await apiClient.post("/frappe/issues/create/", payload);
  return data.issue;
}

export async function getFrappeTodosApi(status = "Open") {
  const { data } = await apiClient.get("/frappe/todos/", {
    params: { status },
  });
  return data.todos || [];
}

export async function createFrappeTodoApi(payload) {
  const { data } = await apiClient.post("/frappe/todos/create/", payload);
  return data.todo;
}

export async function sendFrappeEmailApi(payload) {
  const { data } = await apiClient.post("/frappe/send-email/", payload);
  return data;
}

export async function uploadFrappeFileApi(file, onProgress) {
  const formData = new FormData();
  formData.append("file", file);

  const { data } = await apiClient.post("/frappe/upload-file/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const percentCompleted = Math.round(
          (progressEvent.loaded * 100) / progressEvent.total
        );
        onProgress(percentCompleted);
      }
    },
  });
  return data;
}

export async function pullFrappeProfileApi() {
  const { data } = await apiClient.get("/frappe/profile/");
  return data;
}

export async function syncFrappeProfileApi(payload) {
  const { data } = await apiClient.patch("/frappe/profile/", payload);
  return data;
}

export async function getFrappeEventsApi() {
  const { data } = await apiClient.get("/frappe/events/");
  return data.events || [];
}

export async function createFrappeEventApi(payload) {
  const { data } = await apiClient.post("/frappe/events/create/", payload);
  return data.event;
}

export async function updateFrappeEventApi(eventName, payload) {
  const { data } = await apiClient.patch(
    `/frappe/events/${encodeURIComponent(eventName)}/`,
    payload
  );
  return data.event;
}

export async function deleteFrappeEventApi(eventName) {
  await apiClient.delete(`/frappe/events/${encodeURIComponent(eventName)}/`);
}

export async function syncGoogleCalendarApi() {
  const { data } = await apiClient.post("/frappe/calendar/sync-google/");
  return data;
}
