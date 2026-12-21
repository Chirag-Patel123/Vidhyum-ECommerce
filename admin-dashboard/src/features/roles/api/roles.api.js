import apiClient from '@/shared/api/client';

export const rolesApi = {
  async listPermissions() {
    const { data } = await apiClient.get('/permissions/');
    return data;
  },

  async list() {
    const { data } = await apiClient.get('/roles/');
    return data;
  },

  async getById(roleId) {
    const { data } = await apiClient.get(`/roles/${roleId}/`);
    return data;
  },

  async create(payload) {
    const { data } = await apiClient.post('/roles/', payload);
    return data;
  },

  async update(roleId, payload) {
    const { data } = await apiClient.patch(`/roles/${roleId}/`, payload);
    return data;
  },

  async remove(roleId) {
    await apiClient.delete(`/roles/${roleId}/`);
  },
};

export default rolesApi;
