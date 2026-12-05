module.exports = ({ config }) => ({
  ...config,
  ios: {
    ...config.ios,
    bundleIdentifier: process.env.SPOTR_IOS_BUNDLE_ID || config.ios.bundleIdentifier,
    buildNumber: process.env.SPOTR_IOS_BUILD_NUMBER || config.ios.buildNumber,
  },
});
