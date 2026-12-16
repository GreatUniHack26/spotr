const fs = require('node:fs');
const path = require('node:path');
const { IOSConfig, withInfoPlist, withXcodeProject } = require('expo/config-plugins');
const withAppleTargets = require('@bacons/apple-targets/app.plugin');
const { withXcodeProjectBeta } = require('@bacons/apple-targets/build/with-bacons-xcode');

module.exports = config => {
  const enabled = process.env.SPOTR_IOS_ENABLE_LIVE_ACTIVITY === '1';
  if (enabled) {
    const profile = process.env.SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID;
    if (profile) {
      config = withXcodeProjectBeta(config, mod => {
        const bundleId = `${mod.ios.bundleIdentifier}.LiveActivity`;
        const target = mod.modResults.rootObject.props.targets.find(
          candidate => candidate.getDefaultBuildSetting('PRODUCT_BUNDLE_IDENTIFIER') === bundleId,
        );
        if (!target) throw new Error(`Missing Live Activity target for ${bundleId}.`);
        const release = target.getDefaultConfiguration().props.buildSettings;
        Object.assign(release, {
          CODE_SIGN_STYLE: 'Manual',
          DEVELOPMENT_TEAM: process.env.SPOTR_IOS_MANUAL_TEAM_ID,
          CODE_SIGN_IDENTITY: 'Apple Distribution',
          PROVISIONING_PROFILE_SPECIFIER: profile,
        });
        return mod;
      });
    }
    config = withAppleTargets(config);
    config = withInfoPlist(config, mod => {
      mod.modResults.NSSupportsLiveActivities = true;
      return mod;
    });
  }
  return withXcodeProject(config, mod => {
    const project = mod.modResults;
    const projectName = mod.modRequest.projectName;
    const appTarget = IOSConfig.XcodeUtils.getApplicationNativeTarget({ project, projectName });
    for (const name of ['StartWorkoutIntent.swift', 'SpotrSiriIntents.swift']) {
      fs.copyFileSync(path.join(__dirname, name), path.join(mod.modRequest.platformProjectRoot, projectName, name));
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath: `${projectName}/${name}`,
        groupName: projectName,
        project,
        targetUuid: appTarget.uuid,
      });
    }
    if (enabled) {
      const list = project.pbxXCConfigurationList()[appTarget.target.buildConfigurationList];
      for (const { value } of list.buildConfigurations) {
        const settings = project.pbxXCBuildConfigurationSection()[value].buildSettings;
        const conditions = settings.SWIFT_ACTIVE_COMPILATION_CONDITIONS ?? '$(inherited)';
        settings.SWIFT_ACTIVE_COMPILATION_CONDITIONS = `"${conditions.replace(/^"|"$/g, '')} SPOTR_WIDGET_ENABLED"`;
      }
    }
    return mod;
  });
};
