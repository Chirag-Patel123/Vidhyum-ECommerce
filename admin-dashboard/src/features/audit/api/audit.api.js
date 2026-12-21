import apiClient from '@/shared/api/client';
import { cleanParams } from '@/shared/rbac/rbacHelpers';

export const auditApi = {
  async list(params = {}) {
    const { data } = await apiClient.get('/audit-logs/', { params: cleanParams(params) });
    return data;
  },
};

export default auditApi;
