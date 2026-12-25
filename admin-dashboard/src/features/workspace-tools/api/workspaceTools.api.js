import apiClient from "@/shared/api/client";

export async function getIssuesApi(status = "Open") {
  const { data } = await apiClient.get("/workspace/issues/", {
    params: { status },
  });
  return data.issues || [];
}

export async function createIssueApi(payload) {
  const { data } = await apiClient.post("/workspace/issues/create/", payload);
  return data.issue;
}

export async function getTodosApi(status = "Open") {
  const { data } = await apiClient.get("/workspace/todos/", {
    params: { status },
  });
  return data.todos || [];
}

export async function createTodoApi(payload) {
  const { data } = await apiClient.post("/workspace/todos/create/", payload);
  return data.todo;
}

export async function sendEmailApi(payload) {
  const { data } = await apiClient.post("/workspace/send-email/", payload);
  return data;
}

export async function uploadFileApi(file, onProgress) {
  const formData = new FormData();
  formData.append("file", file);

  const { data } = await apiClient.post("/workspace/upload-file/", formData, {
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

export async function pullProfileApi() {
  const { data } = await apiClient.get("/workspace/profile/");
  return data;
}

export async function syncProfileApi(payload) {
  const { data } = await apiClient.patch("/workspace/profile/", payload);
  return data;
}

export async function getEventsApi() {
  const { data } = await apiClient.get("/workspace/events/");
  return data.events || [];
}

export async function createEventApi(payload) {
  const { data } = await apiClient.post("/workspace/events/create/", payload);
  return data.event;
}

export async function updateEventApi(eventName, payload) {
  const { data } = await apiClient.patch(
    `/workspace/events/${encodeURIComponent(eventName)}/`,
    payload
  );
  return data.event;
}

export async function deleteEventApi(eventName) {
  await apiClient.delete(`/workspace/events/${encodeURIComponent(eventName)}/`);
}

export async function syncGoogleCalendarApi() {
  const { data } = await apiClient.post("/workspace/calendar/sync-google/");
  return data;
}
