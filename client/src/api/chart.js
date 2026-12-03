import api from "../lib/api";


export const getStationDashboardRealtime = async ({ PJID, STID, type }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/realtime`, { params: { type } });
  return response.data.data;
};

export const getStationDashboardLine = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/line`, {
    params: params
  });

  return response.data.data;
};

export const getStationDashboardBoxplot = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/boxplot`, { 
    params: params 
  });

  return response.data.data;
};

export const getStationDashboardHeatmap = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/heatmap`, { 
    params: params 
  });

  return response.data.data;
};

export const getStationDashboardWindRose = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/wind-rose`, { 
    params: params 
  });

  return response.data.data;
};

export const getStationDashboardWindVector = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/wind-vector`, { 
    params: params 
  });

  return response.data.data;
};

export const getStationDashboardTable = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/table`, { 
    params: params 
  });

  return response.data.data;
};

export const getStationDashboardDailyReport = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/daily-report`, {
    params: params,
  });

  return response.data.data;
};

export const getStationDashboardMonthlyReport = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/analytics/${PJID}/${STID}/monthly-report`, {
    params: params,
  });

  return response.data.data;
};

export const getEpaDashboardRealtime = async ({ STID }) => {
  const response = await api.get(`/epa/analytics/${STID}/realtime`);
  return response.data.data;
};

export const getEpaDashboardLine = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/line`, {
    params: params
  });

  return response.data.data;
};

export const getEpaDashboardBoxplot = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/boxplot`, {
    params: params
  });

  return response.data.data;
};

export const getEpaDashboardHeatmap = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/heatmap`, {
    params: params
  });

  return response.data.data;
};

export const getEpaDashboardWindRose = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/wind-rose`, {
    params: params
  });

  return response.data.data;
};

export const getEpaDashboardWindVector = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/wind-vector`, {
    params: params
  });

  return response.data.data;
};

export const getEpaDashboardDailyReport = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/daily-report`, {
    params: params,
  });

  return response.data.data;
};

export const getEpaDashboardTable = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/table`, {
    params: params
  });

  return response.data.data;
};

export const getEpaDashboardMonthlyReport = async ({ STID, ...params }) => {
  const response = await api.get(`/epa/analytics/${STID}/monthly-report`, {
    params: params,
  });
  
  return response.data.data;
};
