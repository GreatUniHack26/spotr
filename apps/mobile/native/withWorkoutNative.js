const fs = require('node:fs');
const path = require('node:path');
const { IOSConfig, withInfoPlist, withXcodeProject } = require('expo/config-plugins');
const withAppleTargets = require('@bacons/apple-targets/app.plugin');

module.exports = config => {
  const enabled = process.env.SPOTR_IOS_ENABLE_LIVE_ACTIVITY === '1';
  if (enabled) {
    config = withAppleTargets(config);
    config = withInfoPlist(config, mod => {
      mod.modResults.NSSupportsLiveActivities = true;
      return mod;
    });
  }
  return withXcodeProject(config, mod => {
    const project = mod.modResults;
    const projectName = mod.modRequest.projectName;
    const name = 'StartWorkoutIntent.swift';
    const appTarget = IOSConfig.XcodeUtils.getApplicationNativeTarget({ project, projectName });
    fs.copyFileSync(path.join(__dirname, name), path.join(mod.modRequest.platformProjectRoot, projectName, name));
    IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
      filepath: `${projectName}/${name}`,
      groupName: projectName,
      project,
      targetUuid: appTarget.uuid,
    });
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
