const { IOSConfig, withXcodeProject } = require('expo/config-plugins');
const withWorkoutNative = require('./native/withWorkoutNative');

module.exports = ({ config }) => {
  const profile = process.env.SPOTR_IOS_PROFILE_UUID;
  const app = withWorkoutNative({
    ...config,
    ios: {
      ...config.ios,
      bundleIdentifier: process.env.SPOTR_IOS_BUNDLE_ID || config.ios.bundleIdentifier,
      buildNumber: process.env.SPOTR_IOS_BUILD_NUMBER || config.ios.buildNumber,
    },
  });
  if (!profile) return app;
  return withXcodeProject(app, mod => {
    const project = mod.modResults;
    const { target } = IOSConfig.XcodeUtils.getApplicationNativeTarget({ project, projectName: mod.modRequest.projectName });
    const release = IOSConfig.XcodeUtils.getBuildConfigurationForListIdAndName(project, {
      configurationListId: target.buildConfigurationList,
      buildConfiguration: 'Release',
    });
    Object.assign(release[1].buildSettings, {
      CODE_SIGN_STYLE: 'Manual',
      DEVELOPMENT_TEAM: process.env.SPOTR_IOS_MANUAL_TEAM_ID,
      CODE_SIGN_IDENTITY: '"Apple Distribution"',
      PROVISIONING_PROFILE_SPECIFIER: profile,
    });
    return mod;
  });
};
