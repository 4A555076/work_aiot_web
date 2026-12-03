const CHEMICAL_MAP = {
  SO2: 'SO₂',
  NH3: 'NH₃',
  PM10: 'PM₁₀',
  'PM2.5': 'PM₂.₅',
  H2S: 'H₂S',
  NO2: 'NO₂',
  O3: 'O₃',
  'ug/m3': 'μg/m³',
};

const SPEED_MAP = {
  WS_01: { name: '< 0.3 m/s', min: 0, max: 0.3 },
  WS_02: { name: '0.3-0.5 m/s', min: 0.3, max: 0.5 },
  WS_03: { name: '0.5-1 m/s', min: 0.5, max: 1 },
  WS_04: { name: '1-1.5 m/s', min: 1, max: 1.5 },
  WS_05: { name: '1.5-2 m/s', min: 1.5, max: 2 },
  WS_06: { name: '2-3 m/s', min: 2, max: 3 },
  WS_07: { name: '3-5 m/s', min: 3, max: 5 },
  WS_08: { name: '5-7 m/s', min: 5, max: 7 },
  WS_09: { name: '7-9 m/s', min: 7, max: 9 },
  WS_10: { name: '≥ 9 m/s', min: 9, max: Infinity },
};

const EPA_MODELS = [
  { value: 'SO2', name: '二氧化硫', label: '二氧化硫 SO₂ (ppm)', unit: 'ppm' },
  { value: 'NO', name: '一氧化氮', label: '一氧化氮 NO (ppm)', unit: 'ppm' },
  { value: 'NO2', name: '二氧化氮', label: '二氧化氮 NO₂ (ppm)', unit: 'ppm' },
  { value: 'NOx', name: '氮氧化物', label: '氮氧化物 NOₓ (ppm)', unit: 'ppm' },
  { value: 'CO', name: '一氧化碳', label: '一氧化碳 CO (ppm)', unit: 'ppm' },
  { value: 'O3', name: '臭氧', label: '臭氧 O₃ (ppm)', unit: 'ppm' },
  { value: 'CO2', name: '二氧化碳', label: '二氧化碳 CO₂ (ppm)', unit: 'ppm' },
  { value: 'CH4', name: '甲烷', label: '甲烷 CH₄ (ppm)', unit: 'ppm' },
  { value: 'NMHC', name: '非甲烷碳氫化合物', label: '非甲烷碳氫化合物 NMHC (ppm)', unit: 'ppm' },
  { value: 'THC', name: '總碳氫化合物', label: '總碳氫化合物 THC (ppm)', unit: 'ppm' },
  { value: 'PM10', name: '懸浮微粒', label: '懸浮微粒 PM₁₀ (μg/m³)', unit: 'μg/m³' },
  { value: 'PM25', name: '細懸浮微粒', label: '細懸浮微粒 PM₂.₅ (μg/m³)', unit: 'μg/m³' },
  { value: 'WS', name: '風速', label: '風速 WS (m/s)', unit: 'm/s' },
  { value: 'WD', name: '風向', label: '風向 WD (degrees)', unit: 'degrees' },
  { value: 'AMB_TEMP', name: '環境溫度', label: '環境溫度 TMP (°C)', unit: '°C' },
  { value: 'SHELT_TEMP', name: '測站溫度', label: '測站溫度 TMP (°C)', unit: '°C' },
  { value: 'RH', name: '相對濕度', label: '相對濕度 RH (%)', unit: '%' },
  { value: 'PRESSURE', name: '大氣壓力', label: '大氣壓力 PRES (hPa)', unit: 'hPa' },
  { value: 'UVB', name: '紫外線', label: '紫外線 UVB (UVI)', unit: 'UVI' },
  { value: 'RAINFALL', name: '雨量', label: '雨量 RF (mm)', unit: 'mm' },
  { value: 'RAIN_INT', name: '降雨強度', label: '降雨強度 RAIN_INT (mm/hr)', unit: 'mm/hr' },
  { value: 'PH_RAIN', name: '酸雨', label: '酸雨 pH', unit: '' },
  { value: 'RAIN_COND', name: '雨水導電度', label: '雨水導電度 RAIN_COND (μS/cm)', unit: 'μS/cm' },
  { value: 'WST10Vct', name: '10 分鐘平均風速', label: '10 分鐘平均風速 (m/s)', unit: 'm/s' },
  { value: 'WDT10Vct', name: '10 分鐘平均風向', label: '10 分鐘平均風向 (degrees)', unit: 'degrees' },
  { value: 'O3h8', name: '臭氧 8 小時平均', label: '臭氧 8 小時平均 (ppm)', unit: 'ppm' },
  { value: 'PM25h24', name: 'PM2.5 24 小時移動平均', label: 'PM2.5 24 小時移動平均 (μg/m³)', unit: 'μg/m³' },
  { value: 'PM10h24', name: 'PM10 24 小時移動平均', label: 'PM10 24 小時移動平均 (μg/m³)', unit: 'μg/m³' },
  { value: 'PSI', name: 'PSI', label: '空氣污染指標 PSI', unit: '' },
  { value: 'AQI', name: 'AQI', label: '空氣品質指標 AQI', unit: '' },
];

const TIMETYPE_MINUTES_MAP = {
  T01: 1,
  T05: 5,
  T60: 60,
};

module.exports = {
  TIMETYPE_MINUTES_MAP,
  EPA_MODELS,
  CHEMICAL_MAP,
  SPEED_MAP
};
