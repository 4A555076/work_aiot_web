import api from "../lib/api";


export const getProjectsList = async () => {
  const response = await api.get(`/projects`);
  return response.data.data;
};

export const getStationList = async ({ PJID, ...params }) => {
  const response = await api.get(`/projects/${PJID}/stations`, {
    params: params, 
  });

  return response.data.data;
};

export const getNearbyStationsData = async (params) => {
  const response = await api.get(`/stations/nearby`, {
    params: params, 
  });

  return response.data.data;
};


export const getAuthorizedStationsData = async (params) => {
  const response = await api.get(`/user/stations`, {
    params: params, 
  });
  
  return response.data.data;
};

export const getStationModelData = async ({ PJID, STID }) => {
  const response = await api.get(`/projects/${PJID}/stations/${STID}/models`);
  return response.data.data;
};

export const getStationData = async ({ PJID, STID, ...params }) => {
  const response = await api.get(`/projects/${PJID}/stations/${STID}/data`, {
    params: params
  });

  return response.data.data;
};

export const getStationDetailInfoData = async ({ PJID, STID }) => {
  const response = await api.get(`/projects/${PJID}/stations/${STID}`);
  return response.data.data;
};

export const getMissingHourData = async ({ PJID }) => {
  const response = await api.get(`/projects/${PJID}/missing-hours`);
  return response.data.data;
};

export const getThresholdOverData = async ({ PJID }) => {
  const response = await api.get(`/projects/${PJID}/alarms`);
  return response.data.data;
};



export const getDisconnectedData = async (params) => {
  const response = await api.post(`/projects/disconnections`, params);
  return response.data.data;
};

export const getDecommissionedData = async (params) => {
  const response = await api.post(`/stations/uninstalled`, params);
  return response.data.data;
};

export const addDecommissionedStation = async (params) => {
  const response = await api.post(`/add/stations/uninstalled`, params);
  return response.data.data;
};

export const editDecommissionedStation = async (params) => {
  const response = await api.put(`/edit/stations/uninstalled`, params);
  return response.data.data;
};

export const deleteDecommissionedStation = async (params) => {
  const response = await api.delete(`/delete/stations/uninstalled`, { data: params });
  return response.data.data;
};

export const getInspectionData = async (params) => {
  const response = await api.post(`/stations/inspections`, params);
  return response.data.data;
};

export const getInspectionImage = async (url) => {
  const response = await api.get(url, { responseType: "blob" });
  return response.data;
};

export const addInspectionData = async (params) => {
  const response = await api.post(`/add/stations/inspections`, params);
  return response.data;
};

export const getStationHealthData = async (params) => {
  const response = await api.post(`/stations/health-reports`, params);
  return response.data.data;
};

export const getDisconnectionDetailsData = async (params) => {
  const response = await api.post(`/stations/disconnections/detail`, params);
  return response.data.data;
};
export const getProjectHealthData = async (params) => {
  const response = await api.post(`/stations/health-reports/detail`, params);
  return response.data.data;
};

export const getStationDisconnectedData = async (params) => {
  const response = await api.post(`/stations/disconnections/status`, params);
  return response.data.data;
};
