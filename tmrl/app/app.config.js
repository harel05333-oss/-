// app.json holds the settings. The demo build (EXPO_PUBLIC_DEMO=1) is one web
// file with no server, so its screens are bundled together instead of loaded
// on demand.
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_DEMO !== '1') return config;
  return {
    ...config,
    plugins: config.plugins.map((p) => (p === 'expo-router' ? ['expo-router', { asyncRoutes: false }] : p)),
  };
};
